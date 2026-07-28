import { randomUUID } from "node:crypto";

import { JobStatus, Prisma, SeasonStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { istDate, periodWindow } from "@/lib/periods";
import { redis } from "@/lib/redis";
import { decryptAuthOutboxPayload } from "@/domain/auth/outbox-token";

import { sendAuthEmail, type AuthEmailType } from "./email";

type ScoreRow = { userId: string; total: bigint };

function nonnegative(total: bigint) {
  return total < 0n ? 0n : total;
}

function isAuthEmailJob(type: string): type is AuthEmailType {
  return (
    type === "auth.email-verification" ||
    type === "auth.password-reset"
  );
}

async function replaceSortedSet(key: string, rows: ScoreRow[]) {
  const client = redis();
  if (!client) throw new Error("REDIS_URL is required for reconciliation.");
  if (client.status === "wait") await client.connect();
  if (!rows.length) {
    await client.del(key);
    return;
  }
  const temporary = `${key}:rebuild:${randomUUID()}`;
  for (let offset = 0; offset < rows.length; offset += 1_000) {
    const values = rows
      .slice(offset, offset + 1_000)
      .flatMap(({ userId, total }) => [total.toString(), userId]);
    await client.zadd(temporary, ...values);
  }
  await client.rename(temporary, key);
}

export async function reconcileRedis() {
  const prisma = db();
  const now = new Date();
  const dayWindow = periodWindow("day", now);
  const weekWindow = periodWindow("week", now);
  const monthWindow = periodWindow("month", now);
  const ranges = {
    day: {
      start: istDate(dayWindow.start),
      end: istDate(dayWindow.end),
    },
    week: {
      start: istDate(weekWindow.start),
      end: istDate(weekWindow.end),
    },
    month: {
      start: istDate(monthWindow.start),
      end: istDate(monthWindow.end),
    },
  };
  const activeSeason = await prisma.competitionSeason.findFirst({
    where: {
      status: SeasonStatus.ACTIVE,
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    orderBy: { startsAt: "desc" },
  });
  const [
    globalToday,
    globalLifetime,
    globalAdjustment,
    userAdjustments,
    day,
    week,
    month,
    lifetime,
    season,
  ] = await Promise.all([
      prisma.globalDailyShard.aggregate({
        _sum: { total: true },
        where: { day: ranges.day.start },
      }),
      prisma.globalLifetimeShard.aggregate({ _sum: { total: true } }),
      prisma.counterAdjustment.aggregate({
        _sum: { amount: true },
        where: { subjectUserId: null },
      }),
      prisma.counterAdjustment.groupBy({
        by: ["subjectUserId"],
        where: { subjectUserId: { not: null } },
        _sum: { amount: true },
      }),
      prisma.userDailyCount.groupBy({
        by: ["userId"],
        where: { day: { gte: ranges.day.start, lt: ranges.day.end } },
        _sum: { total: true },
      }),
      prisma.userDailyCount.groupBy({
        by: ["userId"],
        where: { day: { gte: ranges.week.start, lt: ranges.week.end } },
        _sum: { total: true },
      }),
      prisma.userDailyCount.groupBy({
        by: ["userId"],
        where: { day: { gte: ranges.month.start, lt: ranges.month.end } },
        _sum: { total: true },
      }),
      prisma.userLifetimeCount.findMany({
        select: { userId: true, total: true },
      }),
      activeSeason
        ? prisma.seasonUserCount.findMany({
            where: { seasonId: activeSeason.id },
            select: { userId: true, total: true },
          })
        : Promise.resolve([]),
  ]);
  const adjustedGlobalLifetime = nonnegative(
    (globalLifetime._sum.total ?? 0n) +
      (globalAdjustment._sum.amount ?? 0n),
  );
  const lifetimeByUser = new Map(
    lifetime.map(({ userId, total }) => [userId, total]),
  );
  for (const adjustment of userAdjustments) {
    if (!adjustment.subjectUserId) continue;
    lifetimeByUser.set(
      adjustment.subjectUserId,
      nonnegative(
        (lifetimeByUser.get(adjustment.subjectUserId) ?? 0n) +
          (adjustment._sum.amount ?? 0n),
      ),
    );
  }
  const adjustedLifetime = [...lifetimeByUser]
    .map(([userId, total]) => ({ userId, total }))
    .filter(({ total }) => total > 0n);
  const client = redis();
  if (!client) throw new Error("REDIS_URL is required for reconciliation.");
  if (client.status === "wait") await client.connect();
  await client
    .multi()
    .set(
      "counter:global:today",
      (globalToday._sum.total ?? 0n).toString(),
      "EX",
      172800,
    )
    .set(
      "counter:global:lifetime",
      adjustedGlobalLifetime.toString(),
    )
    .set("counter:global:as-of", now.toISOString())
    .exec();

  const scoreRows = (
    rows: Array<{ userId: string; _sum: { total: bigint | null } }>,
  ) =>
    rows.map(({ userId, _sum }) => ({
      userId,
      total: _sum.total ?? 0n,
    }));
  await Promise.all([
    replaceSortedSet(
      `leaderboard:day:${ranges.day.start.toISOString().slice(0, 10)}`,
      scoreRows(day),
    ),
    replaceSortedSet(
      `leaderboard:week:${ranges.week.start.toISOString().slice(0, 10)}`,
      scoreRows(week),
    ),
    replaceSortedSet(
      `leaderboard:month:${ranges.month.start.toISOString().slice(0, 10)}`,
      scoreRows(month),
    ),
    replaceSortedSet("leaderboard:lifetime", adjustedLifetime),
    ...(activeSeason
      ? [replaceSortedSet(`leaderboard:season:${activeSeason.id}`, season)]
      : []),
  ]);
}

async function claimJobs() {
  return db().$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM "JobOutbox"
      WHERE (
          (status IN ('PENDING', 'FAILED') AND "availableAt" <= NOW())
          OR (
            status = 'PROCESSING'
            AND ("lockedAt" IS NULL OR "lockedAt" < NOW() - INTERVAL '5 minutes')
          )
        )
        AND attempts < 5
      ORDER BY "availableAt" ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    `);
    const ids = rows.map(({ id }) => id);
    if (!ids.length) return [];
    await tx.jobOutbox.updateMany({
      where: { id: { in: ids } },
      data: {
        status: JobStatus.PROCESSING,
        attempts: { increment: 1 },
        lockedAt: new Date(),
      },
    });
    return tx.jobOutbox.findMany({ where: { id: { in: ids } } });
  });
}

async function processJob(
  type: string,
  payload: Prisma.JsonValue,
  uniqueKey: string,
) {
  if (type === "RECONCILE_REDIS") return reconcileRedis();
  if (type === "CLOSE_SEASONS") {
    await db().competitionSeason.updateMany({
      where: { status: SeasonStatus.ACTIVE, endsAt: { lte: new Date() } },
      data: { status: SeasonStatus.CLOSED },
    });
    return;
  }
  if (isAuthEmailJob(type)) {
    return sendAuthEmail(
      type,
      decryptAuthOutboxPayload(payload, uniqueKey),
      uniqueKey,
    );
  }
  throw new Error(`Unsupported outbox job: ${type}`);
}

export async function runWorker() {
  await db().competitionSeason.updateMany({
    where: { status: SeasonStatus.ACTIVE, endsAt: { lte: new Date() } },
    data: { status: SeasonStatus.CLOSED },
  });
  const jobs = await claimJobs();
  let completed = 0;
  let failed = 0;
  for (const job of jobs) {
    try {
      await processJob(job.type, job.payload, job.uniqueKey);
      await db().jobOutbox.update({
        where: { id: job.id },
        data: {
          status: JobStatus.COMPLETE,
          processedAt: new Date(),
          lockedAt: null,
          lastError: null,
          ...(isAuthEmailJob(job.type) ? { payload: {} } : {}),
        },
      });
      completed++;
    } catch (error) {
      failed++;
      const backoffMinutes = Math.min(60, 2 ** job.attempts);
      const terminal = job.attempts >= 5;
      await db().jobOutbox.update({
        where: { id: job.id },
        data: {
          status: JobStatus.FAILED,
          lockedAt: null,
          availableAt: new Date(Date.now() + backoffMinutes * 60_000),
          lastError:
            error instanceof Error ? error.message.slice(0, 1000) : "Unknown error",
          ...(terminal && isAuthEmailJob(job.type) ? { payload: {} } : {}),
        },
      });
    }
  }
  await reconcileRedis();
  return { claimed: jobs.length, completed, failed };
}
