import { ZodError, z } from "zod";

import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";

import { finishGoogle, startGoogle } from "./google";
import { publicJwks } from "./jwt";
import {
  forgotPassword,
  login,
  logout,
  refresh,
  register,
  resetPassword,
  verifyEmail,
  type SessionResult,
} from "./service";
import {
  clearSessionCookies,
  enforceCookieMutation,
  parseCookies,
  REFRESH_COOKIE,
  setSessionCookies,
} from "./security";
import { AuthError, authProblem } from "./types";

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12).max(128);
const token = z.string().min(32).max(256);

const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email,
    password,
    country: z
      .string()
      .trim()
      .length(2)
      .transform((value) => value.toUpperCase()),
    language: z.enum(["EN", "UR", "AR", "HI"]),
    phone: z.string().trim().max(32).optional(),
    city: z.string().trim().max(100).optional(),
  })
  .strict();

const loginSchema = z
  .object({
    email,
    password: z.string().min(1).max(128),
    totp: z.string().regex(/^\d{6}$/).optional(),
  })
  .strict();

const tokenSchema = z.object({ token }).strict();
const forgotSchema = z.object({ email }).strict();
const resetSchema = z.object({ token, password }).strict();

async function authRoute(
  request: Request,
  handler: (id: string) => Promise<Response>,
) {
  const id = requestId(request);
  try {
    const response = await handler(id);
    response.headers.set("x-request-id", id);
    return response;
  } catch (error) {
    if (error instanceof ZodError) return inputProblem(error, id);
    const response = authProblem(error, id);
    if (response) return response;
    console.error(
      JSON.stringify({
        level: "error",
        requestId: id,
        event: "auth.request.failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return problem(
      500,
      "Internal server error",
      "The authentication request could not be completed.",
      id,
    );
  }
}

function sessionResponse(result: SessionResult, id: string, status = 200) {
  const response = json(
    { user: result.user, csrfToken: result.tokens.csrfToken },
    { status, headers: { "x-request-id": id } },
  );
  setSessionCookies(response, result.tokens);
  return response;
}

export function registerRoute(request: Request) {
  return authRoute(request, async (id) => {
    const input = registerSchema.parse(await readJson(request));
    return sessionResponse(await register(input, request), id, 201);
  });
}

export function loginRoute(request: Request) {
  return authRoute(request, async (id) => {
    const input = loginSchema.parse(await readJson(request));
    return sessionResponse(await login(input, request), id);
  });
}

export function refreshRoute(request: Request) {
  return authRoute(request, async (id) => {
    enforceCookieMutation(request);
    const rawToken = parseCookies(request).get(REFRESH_COOKIE);
    if (!rawToken) {
      throw new AuthError(
        401,
        "Unauthorized",
        "The refresh token is missing.",
      );
    }
    return sessionResponse(await refresh(rawToken, request), id);
  });
}

export function logoutRoute(request: Request) {
  return authRoute(request, async () => {
    enforceCookieMutation(request);
    await logout(parseCookies(request).get(REFRESH_COOKIE));
    const response = new Response(null, { status: 204 });
    clearSessionCookies(response);
    return response;
  });
}

export function verifyEmailRoute(request: Request) {
  return authRoute(request, async (id) => {
    const input = tokenSchema.parse(await readJson(request));
    await verifyEmail(input.token);
    return json({ verified: true }, { headers: { "x-request-id": id } });
  });
}

export function forgotPasswordRoute(request: Request) {
  return authRoute(request, async (id) => {
    const input = forgotSchema.parse(await readJson(request));
    await forgotPassword(input.email, request);
    return json({ accepted: true }, { headers: { "x-request-id": id } });
  });
}

export function resetPasswordRoute(request: Request) {
  return authRoute(request, async (id) => {
    const input = resetSchema.parse(await readJson(request));
    await resetPassword(input.token, input.password, request);
    return json({ reset: true }, { headers: { "x-request-id": id } });
  });
}

export function googleStartRoute(request: Request) {
  return authRoute(request, async () => startGoogle(request));
}

export function googleCallbackRoute(request: Request) {
  return authRoute(request, async () => finishGoogle(request));
}

export function jwksRoute(request: Request) {
  return authRoute(request, async (id) =>
    json(await publicJwks(), {
      headers: {
        "cache-control": "public, max-age=300, stale-while-revalidate=3600",
        "x-request-id": id,
      },
    }),
  );
}
