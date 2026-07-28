import "server-only";

import Redis from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: Redis };

export function redis() {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  if (!globalForRedis.redis) {
    globalForRedis.redis = new Redis(url, {
      keyPrefix: process.env.REDIS_KEY_PREFIX ?? "durood:",
      maxRetriesPerRequest: 1,
    });
  }

  return globalForRedis.redis;
}
