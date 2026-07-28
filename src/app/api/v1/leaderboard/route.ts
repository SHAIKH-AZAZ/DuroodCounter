import {
  leaderboard,
  type LeaderboardPeriod,
} from "@/domain/leaderboards/service";
import { json, problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

const periods = new Set<LeaderboardPeriod>([
  "day",
  "week",
  "month",
  "season",
  "lifetime",
]);

export async function GET(request: Request) {
  const id = requestId(request);
  const url = new URL(request.url);
  const period = (url.searchParams.get("period") ?? "lifetime") as LeaderboardPeriod;
  if (!periods.has(period)) {
    return problem(400, "Invalid period", "Choose a supported ranking period.", id);
  }
  return json(await leaderboard(period, url.searchParams.get("cursor")), {
    headers: {
      "x-request-id": id,
      "cache-control": "public, s-maxage=5, stale-while-revalidate=15",
    },
  });
}
