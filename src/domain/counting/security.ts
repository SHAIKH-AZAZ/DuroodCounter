import { hmac, randomToken, safeEqual } from "@/lib/crypto";
import {
  ACCESS_COOKIE,
  enforceCookieMutation,
  parseCookies,
  REFRESH_COOKIE,
} from "@/domain/auth/security";

import { CountError } from "./errors";

export const ANONYMOUS_COOKIE = "durood_anonymous";
export const CSRF_COOKIE = "durood_csrf";

function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return decodeURIComponent(part.slice(separator + 1).trim());
  }
  return null;
}

function anonymousSecret() {
  const secret = process.env.COOKIE_SIGNING_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV !== "production") return "durood-local-anonymous-cookie";
  throw new CountError(
    503,
    "Service unavailable",
    "Anonymous counting is not configured.",
  );
}

function cookie(name: string, value: string, httpOnly: boolean) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "Max-Age=2592000",
    "SameSite=Lax",
    httpOnly ? "HttpOnly" : "",
    process.env.NODE_ENV === "production" ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function anonymousActor(request: Request) {
  const current = cookieValue(request, ANONYMOUS_COOKIE);
  if (current) {
    const separator = current.lastIndexOf(".");
    if (separator > 0) {
      const id = current.slice(0, separator);
      const signature = current.slice(separator + 1);
      if (safeEqual(hmac(id, anonymousSecret()), signature)) {
        return { id, setCookie: null };
      }
    }
  }

  const id = randomToken();
  return {
    id,
    setCookie: cookie(
      ANONYMOUS_COOKIE,
      `${id}.${hmac(id, anonymousSecret())}`,
      true,
    ),
  };
}

export function csrfToken(request: Request) {
  const current = cookieValue(request, CSRF_COOKIE);
  if (current && current.length >= 32) return { token: current, setCookie: null };
  const token = randomToken();
  return { token, setCookie: cookie(CSRF_COOKIE, token, false) };
}

function expectedOrigin(request: Request) {
  if (process.env.APP_URL) return new URL(process.env.APP_URL).origin;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    return `${request.headers.get("x-forwarded-proto") ?? "https"}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

export function guardBrowserMutation(
  request: Request,
  { csrf = true }: { csrf?: boolean } = {},
) {
  enforceCookieMutation(request);
  const cookies = parseCookies(request);
  if (
    request.headers.get("authorization")?.startsWith("Bearer ") ||
    cookies.has(ACCESS_COOKIE) ||
    cookies.has(REFRESH_COOKIE)
  ) {
    return;
  }

  const origin = request.headers.get("origin");
  if (!origin || origin !== expectedOrigin(request)) {
    throw new CountError(403, "Forbidden", "The request origin is not allowed.");
  }

  if (!csrf) return;
  const submitted = request.headers.get("x-csrf-token");
  const stored = cookieValue(request, CSRF_COOKIE);
  if (!submitted || !stored || !safeEqual(submitted, stored)) {
    throw new CountError(403, "Forbidden", "A valid CSRF token is required.");
  }
}

export function readAnonymousId(request: Request) {
  const current = cookieValue(request, ANONYMOUS_COOKIE);
  if (!current) return null;
  const separator = current.lastIndexOf(".");
  if (separator < 1) return null;
  const id = current.slice(0, separator);
  return safeEqual(
    hmac(id, anonymousSecret()),
    current.slice(separator + 1),
  )
    ? id
    : null;
}
