export const IST_OFFSET_MS = 330 * 60 * 1000;

export type NaturalPeriod = "day" | "week" | "month";

function shiftedParts(now: Date) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

function istInstant(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

export function istDate(now = new Date()) {
  const { year, month, day } = shiftedParts(now);
  return new Date(Date.UTC(year, month, day));
}

export function periodWindow(period: NaturalPeriod, now = new Date()) {
  const { year, month, day, weekday } = shiftedParts(now);

  if (period === "day") {
    return {
      start: istInstant(year, month, day),
      end: istInstant(year, month, day + 1),
    };
  }

  if (period === "week") {
    const daysSinceMonday = (weekday + 6) % 7;
    return {
      start: istInstant(year, month, day - daysSinceMonday),
      end: istInstant(year, month, day - daysSinceMonday + 7),
    };
  }

  return {
    start: istInstant(year, month, 1),
    end: istInstant(year, month + 1, 1),
  };
}
