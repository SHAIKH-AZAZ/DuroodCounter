import { createHash } from "node:crypto";

import {
  ContentStatus,
  PeriodType,
  Prisma,
  SeasonStatus,
} from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { istDate, periodWindow } from "@/lib/periods";
import { redis } from "@/lib/redis";

import { CountError } from "./errors";
import { enforceCountRateLimit } from "./rate-limit";
import type { RecitationInput } from "./validation";

export type CountActor =
  | { actorKey: string; userId: string; anonymousId?: never; source: "WEB" }
  | {
      actorKey: string;
      anonymousId: string;
      userId?: never;
      source: "GUEST";
    };

type Transaction = Prisma.TransactionClient;

function nonnegative(total: bigint) {
  return total < 0n ? 0n : total;
}

function shardFor(actorKey: string) {
  return createHash("sha256").update(actorKey).digest()[0]! % 64;
}

function periodDates(now: Date) {
  const day = periodWindow("day", now);
  const week = periodWindow("week", now);
  const month = periodWindow("month", now);
  return {
    day: { start: istDate(day.start), end: istDate(day.end) },
    week: { start: istDate(week.start), end: istDate(week.end) },
    month: { start: istDate(month.start), end: istDate(month.end) },
  };
}

async function aggregatePersonal(
  tx: Transaction,
  userId: string,
  now: Date,
) {
  const windows = periodDates(now);
  const [today, week, month, lifetime, adjustment] = await Promise.all([
    tx.userDailyCount.aggregate({
      _sum: { total: true },
      where: { userId, day: { gte: windows.day.start, lt: windows.day.end } },
    }),
    tx.userDailyCount.aggregate({
      _sum: { total: true },
      where: { userId, day: { gte: windows.week.start, lt: windows.week.end } },
    }),
    tx.userDailyCount.aggregate({
      _sum: { total: true },
      where: { userId, day: { gte: windows.month.start, lt: windows.month.end } },
    }),
    tx.userLifetimeCount.findUnique({ where: { userId } }),
    tx.counterAdjustment.aggregate({
      _sum: { amount: true },
      where: { subjectUserId: userId },
    }),
  ]);

  return {
    today: today._sum.total ?? 0n,
    week: week._sum.total ?? 0n,
    month: month._sum.total ?? 0n,
    lifetime: nonnegative(
      (lifetime?.total ?? 0n) + (adjustment._sum.amount ?? 0n),
    ),
  };
}

async function aggregateGlobal(tx: Transaction, now: Date) {
  const day = istDate(now);
  const [today, lifetime, adjustment, goal] = await Promise.all([
    tx.globalDailyShard.aggregate({
      _sum: { total: true },
      where: { day },
    }),
    tx.globalLifetimeShard.aggregate({ _sum: { total: true } }),
    tx.counterAdjustment.aggregate({
      _sum: { amount: true },
      where: { subjectUserId: null },
    }),
    tx.globalGoal.findFirst({
      where: { active: true, startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { startsAt: "desc" },
    }),
  ]);
  const adjustedLifetime = nonnegative(
    (lifetime._sum.total ?? 0n) + (adjustment._sum.amount ?? 0n),
  );

  return {
    today: today._sum.total ?? 0n,
    lifetime: adjustedLifetime,
    asOf: now.toISOString(),
    goal: goal
      ? {
          id: goal.id,
          title: goal.title,
          target: goal.target,
          baseline: goal.baseline,
          current:
            adjustedLifetime > goal.baseline
              ? adjustedLifetime - goal.baseline
              : 0n,
          version: goal.version,
          endsAt: goal.endsAt.toISOString(),
        }
      : null,
  };
}

async function awardBadges(
  tx: Transaction,
  userId: string,
  now: Date,
  seasonId: string | null,
  periodEligible: boolean,
) {
  const personal = await aggregatePersonal(tx, userId, now);
  const season = seasonId
    ? await tx.seasonUserCount.findUnique({
        where: { seasonId_userId: { seasonId, userId } },
      })
    : null;

  const thresholds: Array<{ period: (typeof PeriodType)[keyof typeof PeriodType]; total: bigint }> = [
    { period: PeriodType.LIFETIME, total: personal.lifetime },
  ];
  if (periodEligible) {
    thresholds.push(
      { period: PeriodType.DAY, total: personal.today },
      { period: PeriodType.WEEK, total: personal.week },
      { period: PeriodType.MONTH, total: personal.month },
      { period: PeriodType.SEASON, total: season?.total ?? 0n },
    );
  }

  const badges = await tx.badge.findMany({
    where: {
      active: true,
      OR: thresholds.map(({ period, total }) => ({
        period,
        threshold: { lte: total },
      })),
    },
    select: { id: true },
  });
  if (!badges.length) return [];

  const awarded = await tx.userBadge.createManyAndReturn({
    data: badges.map(({ id }) => ({ userId, badgeId: id })),
    skipDuplicates: true,
    select: { badgeId: true },
  });
  return awarded.map(({ badgeId }) => badgeId);
}

export async function applyMemberAggregates(
  tx: Transaction,
  {
    userId,
    amount,
    now,
    day,
    shard,
    seasonId,
    source,
    periodEligible,
  }: {
    userId: string;
    amount: number;
    now: Date;
    day: Date;
    shard: number;
    seasonId: string | null;
    source: "WEB" | "DEVICE";
    periodEligible: boolean;
  },
) {
  await tx.userLifetimeCount.upsert({
    where: { userId },
    create: { userId, total: amount },
    update: { total: { increment: amount } },
  });
  await tx.globalLifetimeShard.upsert({
    where: { shard },
    create: {
      shard,
      total: amount,
      memberTotal: source === "WEB" ? amount : 0,
      deviceTotal: source === "DEVICE" ? amount : 0,
    },
    update: {
      total: { increment: amount },
      ...(source === "WEB"
        ? { memberTotal: { increment: amount } }
        : { deviceTotal: { increment: amount } }),
    },
  });

  if (periodEligible) {
    await tx.userDailyCount.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, total: amount },
      update: { total: { increment: amount } },
    });
    await tx.globalDailyShard.upsert({
      where: { day_shard: { day, shard } },
      create: {
        day,
        shard,
        total: amount,
        memberTotal: source === "WEB" ? amount : 0,
        deviceTotal: source === "DEVICE" ? amount : 0,
      },
      update: {
        total: { increment: amount },
        ...(source === "WEB"
          ? { memberTotal: { increment: amount } }
          : { deviceTotal: { increment: amount } }),
      },
    });
    if (seasonId) {
      await tx.seasonUserCount.upsert({
        where: { seasonId_userId: { seasonId, userId } },
        create: { seasonId, userId, total: amount },
        update: { total: { increment: amount } },
      });
    }
  }

  return awardBadges(tx, userId, now, seasonId, periodEligible);
}

async function applyGuestAggregates(
  tx: Transaction,
  amount: number,
  day: Date,
  shard: number,
) {
  await Promise.all([
    tx.globalLifetimeShard.upsert({
      where: { shard },
      create: { shard, total: amount, guestTotal: amount },
      update: {
        total: { increment: amount },
        guestTotal: { increment: amount },
      },
    }),
    tx.globalDailyShard.upsert({
      where: { day_shard: { day, shard } },
      create: { day, shard, total: amount, guestTotal: amount },
      update: {
        total: { increment: amount },
        guestTotal: { increment: amount },
      },
    }),
  ]);
}

export async function createCounterSession(actor: CountActor) {
  return db().counterSession.create({
    data: {
      actorKey: actor.actorKey,
      userId: actor.userId,
      anonymousId: actor.anonymousId,
      source: actor.source,
    },
    select: { id: true, nextSequence: true, startedAt: true },
  });
}

function clientIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown"
  );
}

export async function submitRecitations(
  request: Request,
  input: RecitationInput,
  actor: CountActor,
) {
  const prisma = db();
  const durood = await prisma.durood.findFirst({
    where: { id: input.duroodId, status: ContentStatus.PUBLISHED },
    select: {
      id: true,
      guestLimitPerMinute: true,
      memberLimitPerMinute: true,
    },
  });
  if (!durood) {
    throw new CountError(404, "Not found", "The published Durood was not found.");
  }

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        actorKey: string;
        userId: string | null;
        anonymousId: string | null;
        source: "WEB" | "GUEST" | "DEVICE";
        nextSequence: number;
        closedAt: Date | null;
      }>
    >(Prisma.sql`
      SELECT "id", "actorKey", "userId", "anonymousId", "source",
             "nextSequence", "closedAt"
      FROM "CounterSession"
      WHERE "id" = ${input.counterSessionId}
      FOR UPDATE
    `);
    const session = locked[0];
    if (!session) {
      throw new CountError(404, "Not found", "The counter session was not found.");
    }
    if (
      session.closedAt ||
      session.actorKey !== actor.actorKey ||
      session.userId !== (actor.userId ?? null) ||
      session.anonymousId !== (actor.anonymousId ?? null) ||
      session.source !== actor.source
    ) {
      throw new CountError(403, "Forbidden", "This counter session is not available.");
    }

    if (input.sequence > session.nextSequence) {
      throw new CountError(
        409,
        "Sequence gap",
        "Send the missing sequence before continuing.",
        { nextSequence: session.nextSequence },
      );
    }

    if (input.sequence < session.nextSequence) {
      const existing = await tx.recitationBatch.findUnique({
        where: {
          counterSessionId_sequence: {
            counterSessionId: session.id,
            sequence: input.sequence,
          },
        },
      });
      if (!existing) {
        throw new CountError(409, "Sequence conflict", "The sequence cannot be replayed.");
      }
      const now = new Date();
      return {
        accepted: existing.amount,
        duplicate: true,
        nextSequence: session.nextSequence,
        personal: actor.userId
          ? await aggregatePersonal(tx, actor.userId, now)
          : null,
        global: await aggregateGlobal(tx, now),
        awardedBadgeIds: [] as string[],
        projection: null,
      };
    }

    await enforceCountRateLimit({
      actorKey: actor.actorKey,
      sessionId: session.id,
      ip: clientIp(request),
      amount: input.amount,
      unitsPerMinute:
        actor.source === "GUEST"
          ? durood.guestLimitPerMinute
          : durood.memberLimitPerMinute,
    });

    const now = new Date();
    const day = istDate(now);
    const shard = shardFor(actor.actorKey);
    const season = await tx.competitionSeason.findFirst({
      where: {
        status: SeasonStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      orderBy: { startsAt: "desc" },
      select: { id: true },
    });

    await tx.recitationBatch.create({
      data: {
        counterSessionId: session.id,
        sequence: input.sequence,
        amount: input.amount,
        duroodId: durood.id,
        userId: actor.userId,
        source: actor.source,
        occurredAt: now,
        periodDay: day,
        seasonId: season?.id,
        shard,
      },
    });
    await tx.counterSession.update({
      where: { id: session.id },
      data: {
        nextSequence: { increment: 1 },
        total: { increment: input.amount },
        lastCountAt: now,
      },
    });

    const awardedBadgeIds = actor.userId
      ? await applyMemberAggregates(tx, {
          userId: actor.userId,
          amount: input.amount,
          now,
          day,
          shard,
          seasonId: season?.id ?? null,
          source: "WEB",
          periodEligible: true,
        })
      : (await applyGuestAggregates(tx, input.amount, day, shard), []);

    return {
      accepted: input.amount,
      duplicate: false,
      nextSequence: input.sequence + 1,
      personal: actor.userId
        ? await aggregatePersonal(tx, actor.userId, now)
        : null,
      global: await aggregateGlobal(tx, now),
      awardedBadgeIds,
      projection: {
        amount: input.amount,
        userId: actor.userId ?? null,
        day: day.toISOString().slice(0, 10),
        seasonId: season?.id ?? null,
        now,
        periodEligible: true,
      },
    };
  });

  if (result.projection) void updateRedisProjection(result).catch(() => undefined);
  return {
    accepted: String(result.accepted),
    duplicate: result.duplicate,
    nextSequence: result.nextSequence,
    personal: result.personal,
    global: result.global,
    awardedBadgeIds: result.awardedBadgeIds,
  };
}

export async function updateRedisProjection(result: {
  global: { today: bigint; lifetime: bigint; asOf: string };
  projection: {
    amount: number;
    userId: string | null;
    day: string;
    seasonId: string | null;
    now: Date;
    periodEligible: boolean;
  } | null;
}) {
  const client = redis();
  if (!client || !result.projection) return;
  if (client.status === "wait") await client.connect();
  const { amount, userId, day, seasonId, now, periodEligible } =
    result.projection;
  const windows = periodDates(now);
  const pipeline = client
    .multi()
    .set("counter:global:today", result.global.today.toString(), "EX", 172800)
    .set("counter:global:lifetime", result.global.lifetime.toString())
    .set("counter:global:as-of", result.global.asOf)
    .publish(
      "realtime:snapshot",
      JSON.stringify({
        type: "counter.snapshot",
        today: result.global.today.toString(),
        lifetime: result.global.lifetime.toString(),
        asOf: result.global.asOf,
      }),
    );
  if (userId) {
    pipeline.zincrby("leaderboard:lifetime", amount, userId);
    if (periodEligible) {
      pipeline
        .zincrby(`leaderboard:day:${day}`, amount, userId)
        .zincrby(
          `leaderboard:week:${windows.week.start.toISOString().slice(0, 10)}`,
          amount,
          userId,
        )
        .zincrby(
          `leaderboard:month:${windows.month.start.toISOString().slice(0, 10)}`,
          amount,
          userId,
        );
      if (seasonId) {
        pipeline.zincrby(`leaderboard:season:${seasonId}`, amount, userId);
      }
    }
  }
  await pipeline.exec();
}

export async function counterSnapshot(userId?: string | null) {
  const prisma = db();
  const now = new Date();
  const [global, personal] = await prisma.$transaction(async (tx) =>
    Promise.all([
      aggregateGlobal(tx, now),
      userId ? aggregatePersonal(tx, userId, now) : null,
    ]),
  );
  return { global, personal };
}

export async function publicStatistics() {
  const prisma = db();
  const now = new Date();
  const day = istDate(now);
  const [global, members, contributorsToday, publishedDuroods] =
    await Promise.all([
      prisma.$transaction((tx) => aggregateGlobal(tx, now)),
      prisma.user.count({
        where: { status: "ACTIVE", emailVerifiedAt: { not: null } },
      }),
      prisma.recitationBatch.groupBy({
        by: ["userId"],
        where: { periodDay: day, userId: { not: null } },
      }),
      prisma.durood.count({ where: { status: ContentStatus.PUBLISHED } }),
    ]);
  return {
    global,
    verifiedMembers: String(members),
    contributorsToday: String(contributorsToday.length),
    publishedDuroods: String(publishedDuroods),
  };
}
