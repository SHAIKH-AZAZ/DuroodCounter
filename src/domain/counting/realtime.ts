import { redis } from "@/lib/redis";

import { counterSnapshot } from "./service";

const PRESENCE_KEY = "presence:actors";

async function connectedRedis() {
  const client = redis();
  if (client?.status === "wait") await client.connect();
  return client;
}

export async function touchPresence(actorKey: string) {
  const client = await connectedRedis();
  if (!client) return 0;
  const now = Date.now();
  const pipeline = client
    .multi()
    .zadd(PRESENCE_KEY, now, actorKey)
    .zremrangebyscore(PRESENCE_KEY, 0, now - 60_000)
    .zcard(PRESENCE_KEY);
  const values = await pipeline.exec();
  return Number(values?.at(-1)?.[1] ?? 0);
}

export async function presenceCount() {
  const client = await connectedRedis();
  if (!client) return 0;
  const now = Date.now();
  await client.zremrangebyscore(PRESENCE_KEY, 0, now - 60_000);
  return client.zcard(PRESENCE_KEY);
}

export async function realtimeCounterSnapshot() {
  const client = await connectedRedis();
  if (client) {
    const [today, lifetime, asOf] = await client.mget(
      "counter:global:today",
      "counter:global:lifetime",
      "counter:global:as-of",
    );
    if (today && lifetime && asOf) {
      return { today, lifetime, asOf };
    }
  }
  const { global } = await counterSnapshot();
  return {
    today: global.today.toString(),
    lifetime: global.lifetime.toString(),
    asOf: global.asOf,
  };
}

export async function pollingSnapshot() {
  const [{ global }, presence] = await Promise.all([
    counterSnapshot(),
    presenceCount().catch(() => 0),
  ]);
  return { counter: global, presence: String(presence) };
}
