import { NextResponse, type NextRequest } from "next/server";

import {
  enforceBrowserOrigin,
  enforceCookieMutation,
} from "@/domain/auth/csrf";
import { AuthError } from "@/domain/auth/types";
import { problem, requestId } from "@/lib/http";

const TOKEN_AUTH_ROUTES = new Set([
  "/api/v1/auth/register",
  "/api/v1/auth/login",
  "/api/v1/auth/verify-email",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
]);

export function proxy(request: NextRequest) {
  try {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      if (TOKEN_AUTH_ROUTES.has(request.nextUrl.pathname)) {
        enforceBrowserOrigin(request);
      } else {
        enforceCookieMutation(request);
      }
      return NextResponse.next();
    }

    const locale = request.nextUrl.pathname.split("/")[1] || "en";
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(
      "x-app-locale",
      ["en", "ur", "ar", "hi"].includes(locale) ? locale : "en",
    );
    return NextResponse.next({ request: { headers: requestHeaders } });
  } catch (error) {
    const id = requestId(request);
    return error instanceof AuthError
      ? problem(error.status, error.title, error.detail, id)
      : problem(500, "Internal server error", "Security validation failed.", id);
  }
}

export const config = {
  matcher: ["/", "/api/:path*", "/:locale(en|ur|ar|hi)/:path*"],
};
