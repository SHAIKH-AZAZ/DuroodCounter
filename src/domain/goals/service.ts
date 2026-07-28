import { GoalStatus, PeriodType, SeasonStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { periodWindow } from "@/lib/periods";

import { counterSnapshot } from "../counting/service";

type GoalPeriod = "DAY" | "WEEK" | "MONTH" | "SEASON" | "LIFETIME";

function totalFor(
  personal: NonNullable<Awaited<ReturnType<typeof counterSnapshot>>["personal"]>,
  period: GoalPeriod,
) {
  if (period === "DAY") return personal.today;
  if (period === "WEEK") return personal.week;
  if (period === "MONTH") return personal.month;
  return personal.lifetime;
}

async function bounds(period: GoalPeriod, now: Date) {
  if (period === "DAY" || period === "WEEK" || period === "MONTH") {
    return periodWindow(period.toLowerCase() as "day" | "week" | "month", now);
  }
  if (period === "SEASON") {
    const season = await db().competitionSeason.findFirst({
      where: {
        status: SeasonStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      orderBy: { startsAt: "desc" },
    });
    if (!season) throw new Error("No active season is available.");
    return { start: season.startsAt, end: season.endsAt };
  }
  return {
    start: now,
    end: new Date(Date.UTC(now.getUTCFullYear() + 100, 0, 1)),
  };
}

export async function listGoals(userId: string) {
  const [goals, snapshot] = await Promise.all([
    db().userGoal.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    counterSnapshot(userId),
  ]);
  const personal = snapshot.personal!;
  return goals.map((goal) => {
    const current = totalFor(personal, goal.period);
    const progress = current > goal.baseline ? current - goal.baseline : 0n;
    return { ...goal, progress, completed: progress >= goal.target };
  });
}

export async function createGoal(
  userId: string,
  input: { target: bigint; period: GoalPeriod },
) {
  const now = new Date();
  const [window, snapshot] = await Promise.all([
    bounds(input.period, now),
    counterSnapshot(userId),
  ]);
  return db().userGoal.create({
    data: {
      userId,
      target: input.target,
      baseline: totalFor(snapshot.personal!, input.period),
      period: PeriodType[input.period],
      startsAt: window.start,
      endsAt: window.end,
      status: GoalStatus.ACTIVE,
    },
  });
}
