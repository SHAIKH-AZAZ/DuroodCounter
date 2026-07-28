export const PUBLIC_SNAPSHOT_QUERY_KEY = [
  "public-counter-snapshot",
] as const;

type JsonObject = Record<string, unknown>;
type CountValue = string | number;

export type GoalSnapshot = {
  id?: string;
  title?: string;
  current?: CountValue;
  total?: CountValue;
  target?: CountValue;
  baseline?: CountValue;
  endsAt?: string;
};

export type PublicSnapshot = {
  today?: CountValue;
  lifetime?: CountValue;
  presence?: CountValue;
  asOf?: string;
  goal?: GoalSnapshot | null;
};

function object(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function count(value: unknown): CountValue | undefined {
  return typeof value === "string" || typeof value === "number"
    ? value
    : undefined;
}

function goal(value: unknown): GoalSnapshot | null {
  const source = object(value);
  if (!source) return null;
  return {
    id: typeof source.id === "string" ? source.id : undefined,
    title: typeof source.title === "string" ? source.title : undefined,
    current: count(source.current),
    total: count(source.total),
    target: count(source.target),
    baseline: count(source.baseline),
    endsAt: typeof source.endsAt === "string" ? source.endsAt : undefined,
  };
}

export function normalizePublicSnapshot(value: unknown): PublicSnapshot {
  const root = object(value) ?? {};
  const counter =
    object(root.counter) ?? object(root.global) ?? root;
  return {
    today: count(counter.today),
    lifetime: count(counter.lifetime),
    presence: count(root.presence) ?? count(counter.presence),
    asOf:
      typeof counter.asOf === "string"
        ? counter.asOf
        : typeof root.asOf === "string"
          ? root.asOf
          : undefined,
    goal: "goal" in counter || "goal" in root
      ? goal(counter.goal ?? root.goal)
      : undefined,
  };
}

export function mergeRealtimeMessage(
  current: PublicSnapshot | undefined,
  value: unknown,
): PublicSnapshot {
  const message = object(value);
  if (!message || typeof message.type !== "string") return current ?? {};

  if (message.type === "counter.snapshot") {
    return {
      ...current,
      today: count(message.today) ?? current?.today,
      lifetime: count(message.lifetime) ?? current?.lifetime,
      asOf: typeof message.asOf === "string" ? message.asOf : current?.asOf,
    };
  }

  if (message.type === "presence.snapshot") {
    return {
      ...current,
      presence:
        count(message.active) ?? count(message.presence) ?? current?.presence,
      asOf: typeof message.asOf === "string" ? message.asOf : current?.asOf,
    };
  }

  if (message.type === "goal.snapshot") {
    return {
      ...current,
      goal: goal(message.goal),
      asOf: typeof message.asOf === "string" ? message.asOf : current?.asOf,
    };
  }

  return current ?? {};
}

function bigint(value: CountValue | undefined) {
  try {
    return value === undefined ? undefined : BigInt(value);
  } catch {
    return undefined;
  }
}

export function goalProgress(snapshot: PublicSnapshot) {
  const target = bigint(snapshot.goal?.target);
  const baseline = bigint(snapshot.goal?.baseline);
  const lifetime = bigint(snapshot.lifetime);
  const supplied = bigint(
    snapshot.goal?.current ?? snapshot.goal?.total,
  );
  const current =
    supplied ??
    (baseline !== undefined && lifetime !== undefined
      ? lifetime - baseline
      : undefined);
  const safeCurrent =
    current === undefined ? undefined : current < 0n ? 0n : current;
  const safeTarget =
    target === undefined || target <= 0n ? undefined : target;
  const tenths =
    safeCurrent !== undefined && safeTarget !== undefined
      ? (safeCurrent * 1_000n) / safeTarget
      : undefined;

  return {
    current: safeCurrent?.toString(),
    target: safeTarget?.toString(),
    percent:
      tenths === undefined
        ? undefined
        : Math.min(100, Math.max(0, Number(tenths) / 10)),
  };
}

export function reconnectDelay(attempt: number) {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt));
}

export async function fetchPublicSnapshot() {
  const response = await fetch("/api/v1/realtime", {
    cache: "no-store",
    credentials: "same-origin",
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error("Snapshot unavailable");
  return normalizePublicSnapshot(await response.json());
}
