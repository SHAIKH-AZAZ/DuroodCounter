import { sha256 } from "@/lib/crypto";
import { redis } from "@/lib/redis";

import { CountError } from "./errors";

const FIXED_WINDOW = `
for i = 1, #KEYS do
  local current = tonumber(redis.call("GET", KEYS[i]) or "0")
  local limit = tonumber(ARGV[i + 1])
  if current + tonumber(ARGV[1]) > limit then return 0 end
end
for i = 1, #KEYS do
  local value = redis.call("INCRBY", KEYS[i], ARGV[1])
  if value == tonumber(ARGV[1]) then redis.call("PEXPIRE", KEYS[i], 60000) end
end
return 1
`;

export async function enforceCountRateLimit({
  actorKey,
  sessionId,
  ip,
  amount,
  unitsPerMinute,
}: {
  actorKey: string;
  sessionId: string;
  ip: string;
  amount: number;
  unitsPerMinute: number;
}) {
  const client = redis();
  if (!client) {
    if (process.env.NODE_ENV === "production") {
      throw new CountError(
        503,
        "Service unavailable",
        "Counting rate limits are temporarily unavailable.",
      );
    }
    return;
  }

  try {
    if (client.status === "wait") await client.connect();
    const minute = Math.floor(Date.now() / 60_000);
    const allowance = unitsPerMinute + 20;
    const allowed = await client.eval(
      FIXED_WINDOW,
      3,
      `rate:actor:${sha256(actorKey)}:${minute}`,
      `rate:session:${sessionId}:${minute}`,
      `rate:ip:${sha256(ip)}:${minute}`,
      amount,
      allowance,
      allowance,
      allowance * 3,
    );
    if (Number(allowed) !== 1) {
      throw new CountError(
        429,
        "Too many requests",
        "The recitation limit was reached. Please slow down.",
        { retryAfter: 60 },
      );
    }
  } catch (error) {
    if (error instanceof CountError) throw error;
    if (process.env.NODE_ENV === "production") {
      throw new CountError(
        503,
        "Service unavailable",
        "Counting rate limits are temporarily unavailable.",
      );
    }
  }
}
