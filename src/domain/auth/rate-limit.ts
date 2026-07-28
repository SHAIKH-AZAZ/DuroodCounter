import { sha256 } from "@/lib/crypto";

import { AuthError } from "./types";

export type AuthRateLimitAction =
  | "register"
  | "login"
  | "forgot-password"
  | "reset-password";

export type AuthRateLimitClient = {
  status: string;
  connect(): Promise<unknown>;
  eval(
    script: string,
    numberOfKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown>;
};

const FIXED_WINDOW = `
local ip = redis.call("INCR", KEYS[1])
local email = redis.call("INCR", KEYS[2])
if ip == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[3]) end
if email == 1 then redis.call("PEXPIRE", KEYS[2], ARGV[3]) end
if ip > tonumber(ARGV[1]) or email > tonumber(ARGV[2]) then return 0 end
return 1
`;

const POLICIES: Record<
  AuthRateLimitAction,
  { ip: number; email: number; windowMs: number }
> = {
  register: { ip: 10, email: 3, windowMs: 60 * 60_000 },
  login: { ip: 30, email: 10, windowMs: 15 * 60_000 },
  "forgot-password": { ip: 10, email: 5, windowMs: 60 * 60_000 },
  "reset-password": { ip: 10, email: 5, windowMs: 60 * 60_000 },
};

export function normalizeAuthEmail(email: string) {
  return email.trim().toLowerCase();
}

function requestIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function enforceAuthRateLimit(
  action: AuthRateLimitAction,
  request: Request,
  email: string,
  options: {
    client?: AuthRateLimitClient | null;
    production?: boolean;
    now?: number;
  } = {},
) {
  const production =
    options.production ?? process.env.NODE_ENV === "production";
  const client =
    "client" in options
      ? options.client
      : ((await import("@/lib/redis")).redis() as AuthRateLimitClient | null);

  if (!client) {
    if (production) {
      throw new AuthError(
        503,
        "Service unavailable",
        "Authentication rate limits are temporarily unavailable.",
      );
    }
    return;
  }

  try {
    if (client.status === "wait") await client.connect();
    const policy = POLICIES[action];
    const window = Math.floor((options.now ?? Date.now()) / policy.windowMs);
    const allowed = await client.eval(
      FIXED_WINDOW,
      2,
      `auth-rate:${action}:ip:${sha256(requestIp(request))}:${window}`,
      `auth-rate:${action}:email:${sha256(normalizeAuthEmail(email))}:${window}`,
      policy.ip,
      policy.email,
      policy.windowMs,
    );
    if (Number(allowed) !== 1) {
      throw new AuthError(
        429,
        "Too many requests",
        "Too many authentication attempts. Please try again later.",
      );
    }
  } catch (error) {
    if (error instanceof AuthError) throw error;
    if (production) {
      throw new AuthError(
        503,
        "Service unavailable",
        "Authentication rate limits are temporarily unavailable.",
      );
    }
  }
}
