import { randomToken, safeEqual } from "@/lib/crypto";

import { AuthError } from "./types";

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";
export const CSRF_COOKIE = "csrf_token";

const THIRTY_DAYS = 30 * 24 * 60 * 60;
const OAUTH_COOKIE_SECONDS = 10 * 60;

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
};

export function parseCookies(request: Request) {
  const cookies = new Map<string, string>();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    try {
      cookies.set(
        part.slice(0, separator).trim(),
        decodeURIComponent(part.slice(separator + 1).trim()),
      );
    } catch {
      // Ignore malformed cookies instead of failing unrelated authentication.
    }
  }
  return cookies;
}

const isSecure = process.env.NODE_ENV !== "development";

function cookie(
  name: string,
  value: string,
  maxAge: number,
  httpOnly = true,
) {
  return `${name}=${encodeURIComponent(
    value,
  )}; Path=/; Max-Age=${maxAge}${isSecure ? "; Secure" : ""}; SameSite=Lax${
    httpOnly ? "; HttpOnly" : ""
  }`;
}

export function setSessionCookies(response: Response, tokens: SessionTokens) {
  response.headers.append(
    "set-cookie",
    cookie(ACCESS_COOKIE, tokens.accessToken, 10 * 60),
  );
  response.headers.append(
    "set-cookie",
    cookie(REFRESH_COOKIE, tokens.refreshToken, THIRTY_DAYS),
  );
  response.headers.append(
    "set-cookie",
    cookie(CSRF_COOKIE, tokens.csrfToken, THIRTY_DAYS, false),
  );
}

export function clearSessionCookies(response: Response) {
  for (const [name, httpOnly] of [
    [ACCESS_COOKIE, true],
    [REFRESH_COOKIE, true],
    [CSRF_COOKIE, false],
  ] as const) {
    response.headers.append("set-cookie", cookie(name, "", 0, httpOnly));
  }
}

export function setOAuthCookie(
  response: Response,
  name: string,
  value: string,
) {
  response.headers.append(
    "set-cookie",
    cookie(name, value, OAUTH_COOKIE_SECONDS),
  );
}

export function clearOAuthCookie(response: Response, name: string) {
  response.headers.append("set-cookie", cookie(name, "", 0));
}

export function newCsrfToken() {
  return randomToken(32);
}

function trustedOrigins(request: Request) {
  const configured = [
    process.env.AUTH_APP_URL,
    ...(process.env.AUTH_TRUSTED_ORIGINS ?? "").split(","),
  ]
    .filter(Boolean)
    .map((value) => new URL(value!.trim()).origin);
  return new Set([new URL(request.url).origin, ...configured]);
}

export function enforceBrowserOrigin(request: Request) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;

  const origin = request.headers.get("origin");
  const isBrowser = Boolean(origin || request.headers.get("sec-fetch-site"));
  if (
    isBrowser &&
    (!origin || !trustedOrigins(request).has(origin))
  ) {
    throw new AuthError(403, "Forbidden", "The request origin is not allowed.");
  }
}

export function enforceCookieMutation(request: Request) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;

  const cookies = parseCookies(request);
  if (!cookies.has(ACCESS_COOKIE) && !cookies.has(REFRESH_COOKIE)) return;

  const origin = request.headers.get("origin");
  if (!origin || !trustedOrigins(request).has(origin)) {
    throw new AuthError(403, "Forbidden", "The request origin is not allowed.");
  }

  const cookieToken = cookies.get(CSRF_COOKIE);
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    throw new AuthError(403, "Forbidden", "The CSRF token is invalid.");
  }
}
