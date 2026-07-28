import { Prisma, SeasonStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { istDate, periodWindow } from "@/lib/periods";

export type LeaderboardPeriod =
  | "day"
  | "week"
  | "month"
  | "season"
  | "lifetime";

type Row = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  country: string | null;
  score: bigint;
  rank: bigint;
};

function cursorValue(cursor: string | null) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString()) as {
      score: string;
      userId: string;
    };
    if (!/^\d+$/.test(parsed.score) || !parsed.userId) return null;
    return { score: BigInt(parsed.score), userId: parsed.userId };
  } catch {
    return null;
  }
}

function encodeCursor(row: Row) {
  return Buffer.from(
    JSON.stringify({ score: row.score.toString(), userId: row.userId }),
  ).toString("base64url");
}

function pageFilter(cursor: ReturnType<typeof cursorValue>) {
  return cursor
    ? Prisma.sql`WHERE ("score" < ${cursor.score} OR ("score" = ${cursor.score} AND "userId" > ${cursor.userId}))`
    : Prisma.empty;
}

const publicProfile = Prisma.sql`
  JOIN "UserProfile" p ON p."userId" = s."userId"
  JOIN "User" u ON u.id = s."userId"
  WHERE p."leaderboardVisible" = true AND u.status = 'ACTIVE'
`;

async function dailyScores(
  period: "day" | "week" | "month",
  cursor: ReturnType<typeof cursorValue>,
) {
  const window = periodWindow(period);
  const start = istDate(window.start);
  const end = istDate(window.end);
  return db().$queryRaw<Row[]>(Prisma.sql`
    WITH s AS (
      SELECT c."userId", SUM(c.total)::bigint AS score
      FROM "UserDailyCount" c
      WHERE c.day >= ${start} AND c.day < ${end}
      GROUP BY c."userId"
    ), visible AS (
      SELECT s."userId", p."displayName", p."avatarUrl",
             CASE WHEN p."countryVisible" THEN u.country ELSE NULL END AS country,
             s.score
      FROM s ${publicProfile}
    ), ranked AS (
      SELECT *, RANK() OVER (ORDER BY score DESC) AS rank FROM visible
    )
    SELECT * FROM ranked
    ${pageFilter(cursor)}
    ORDER BY score DESC, "userId" ASC
    LIMIT 51
  `);
}

async function seasonScores(cursor: ReturnType<typeof cursorValue>) {
  const now = new Date();
  const season = await db().competitionSeason.findFirst({
    where: {
      status: SeasonStatus.ACTIVE,
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    orderBy: { startsAt: "desc" },
    select: { id: true },
  });
  if (!season) return [];
  return db().$queryRaw<Row[]>(Prisma.sql`
    WITH s AS (
      SELECT c."userId", c.total::bigint AS score
      FROM "SeasonUserCount" c
      WHERE c."seasonId" = ${season.id}
    ), visible AS (
      SELECT s."userId", p."displayName", p."avatarUrl",
             CASE WHEN p."countryVisible" THEN u.country ELSE NULL END AS country,
             s.score
      FROM s ${publicProfile}
    ), ranked AS (
      SELECT *, RANK() OVER (ORDER BY score DESC) AS rank FROM visible
    )
    SELECT * FROM ranked
    ${pageFilter(cursor)}
    ORDER BY score DESC, "userId" ASC
    LIMIT 51
  `);
}

async function lifetimeScores(cursor: ReturnType<typeof cursorValue>) {
  return db().$queryRaw<Row[]>(Prisma.sql`
    WITH adjustments AS (
      SELECT "subjectUserId" AS "userId", COALESCE(SUM(amount), 0)::bigint AS amount
      FROM "CounterAdjustment"
      WHERE "subjectUserId" IS NOT NULL
      GROUP BY "subjectUserId"
    ), s AS (
      SELECT COALESCE(c."userId", a."userId") AS "userId",
             GREATEST(0, COALESCE(c.total, 0) + COALESCE(a.amount, 0))::bigint AS score
      FROM "UserLifetimeCount" c
      FULL OUTER JOIN adjustments a ON a."userId" = c."userId"
    ), visible AS (
      SELECT s."userId", p."displayName", p."avatarUrl",
             CASE WHEN p."countryVisible" THEN u.country ELSE NULL END AS country,
             s.score
      FROM s ${publicProfile}
    ), ranked AS (
      SELECT *, RANK() OVER (ORDER BY score DESC) AS rank FROM visible
    )
    SELECT * FROM ranked
    ${pageFilter(cursor)}
    ORDER BY score DESC, "userId" ASC
    LIMIT 51
  `);
}

export async function leaderboard(
  period: LeaderboardPeriod,
  rawCursor: string | null,
) {
  const cursor = cursorValue(rawCursor);
  const rows =
    period === "season"
      ? await seasonScores(cursor)
      : period === "lifetime"
        ? await lifetimeScores(cursor)
        : await dailyScores(period, cursor);
  const hasMore = rows.length > 50;
  const items = rows.slice(0, 50);
  return {
    period,
    items: items.map((row) => ({
      userId: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      country: row.country,
      score: row.score,
      rank: row.rank,
    })),
    nextCursor: hasMore ? encodeCursor(items.at(-1)!) : null,
  };
}
