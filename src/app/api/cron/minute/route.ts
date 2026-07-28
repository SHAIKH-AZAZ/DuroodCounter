import { randomToken, safeEqual } from "@/lib/crypto";
import { json, problem, requestId } from "@/lib/http";
import { redis } from "@/lib/redis";
import { runWorker } from "@/domain/admin/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const id = requestId(request);
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!secret || !supplied || !safeEqual(secret, supplied)) {
    return problem(401, "Unauthorized", "A valid cron secret is required.", id);
  }

  const client = redis();
  if (!client) {
    return problem(503, "Service unavailable", "Redis cron locking is unavailable.", id);
  }
  if (client.status === "wait") await client.connect();
  const token = randomToken();
  const acquired = await client.set("lock:cron:worker", token, "EX", 90, "NX");
  if (!acquired) {
    return json(
      { skipped: true, reason: "worker already running" },
      { headers: { "x-request-id": id, "cache-control": "no-store" } },
    );
  }

  try {
    return json(await runWorker(), {
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } finally {
    await client.eval(
      `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0`,
      1,
      "lock:cron:worker",
      token,
    );
  }
}
