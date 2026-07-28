import { publicStatistics } from "@/domain/counting/service";
import { json, requestId } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const id = requestId(request);
  return json(await publicStatistics(), {
    headers: {
      "x-request-id": id,
      "cache-control": "public, s-maxage=10, stale-while-revalidate=30",
    },
  });
}
