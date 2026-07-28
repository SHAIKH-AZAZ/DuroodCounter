import {
  createRemoteJWKSet,
  jwtVerify,
} from "jose";
import { z } from "zod";

import { randomToken, safeEqual, sha256 } from "@/lib/crypto";

import { googleLogin } from "./service";
import {
  clearOAuthCookie,
  parseCookies,
  setOAuthCookie,
  setSessionCookies,
} from "./security";
import { safeReturnPath } from "./return-path";
import { AuthError } from "./types";

const STATE_COOKIE = "google_oauth_state";
const VERIFIER_COOKIE = "google_oauth_verifier";
const NONCE_COOKIE = "google_oauth_nonce";
const RETURN_COOKIE = "google_oauth_return";
const OAUTH_COOKIES = [
  STATE_COOKIE,
  VERIFIER_COOKIE,
  NONCE_COOKIE,
  RETURN_COOKIE,
] as const;

const tokenResponseSchema = z.object({
  id_token: z.string().min(1),
});

let remoteKeys: ReturnType<typeof createRemoteJWKSet> | undefined;

function config(request: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const appUrl = process.env.AUTH_APP_URL ?? new URL(request.url).origin;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ??
    new URL("/api/v1/auth/google/callback", appUrl).toString();
  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required for Google authentication.",
    );
  }
  return { clientId, clientSecret, appUrl, redirectUri };
}

export async function startGoogle(request: Request) {
  const { clientId, redirectUri } = config(request);
  const state = randomToken(32);
  const verifier = randomToken(32);
  const nonce = randomToken(32);
  const challenge = sha256(verifier);
  const returnTo = safeReturnPath(new URL(request.url).searchParams.get("returnTo"));

  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    nonce,
    prompt: "select_account",
  }).toString();

  const response = new Response(null, {
    status: 302,
    headers: { location: authorize.toString() },
  });
  setOAuthCookie(response, STATE_COOKIE, state);
  setOAuthCookie(response, VERIFIER_COOKIE, verifier);
  setOAuthCookie(response, NONCE_COOKIE, nonce);
  setOAuthCookie(response, RETURN_COOKIE, returnTo);
  return response;
}

export async function finishGoogle(request: Request) {
  const { clientId, clientSecret, appUrl, redirectUri } = config(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const providerError = url.searchParams.get("error");
  const cookies = parseCookies(request);
  const expectedState = cookies.get(STATE_COOKIE);
  const verifier = cookies.get(VERIFIER_COOKIE);
  const nonce = cookies.get(NONCE_COOKIE);

  if (providerError) {
    throw new AuthError(
      400,
      "Google authentication failed",
      "Google did not authorize this sign-in.",
    );
  }
  if (
    !code ||
    !state ||
    !expectedState ||
    !safeEqual(state, expectedState) ||
    !verifier ||
    !nonce
  ) {
    throw new AuthError(
      400,
      "Invalid OAuth callback",
      "The Google authentication state is invalid or expired.",
    );
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResponse.ok) {
    throw new AuthError(
      401,
      "Google authentication failed",
      "Google could not validate the authorization code.",
    );
  }

  const tokens = tokenResponseSchema.parse(await tokenResponse.json());
  remoteKeys ??= createRemoteJWKSet(
    new URL("https://www.googleapis.com/oauth2/v3/certs"),
  );
  const { payload } = await jwtVerify(tokens.id_token, remoteKeys, {
    algorithms: ["RS256"],
    audience: clientId,
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    requiredClaims: ["sub", "email", "email_verified", "nonce"],
  });
  if (
    payload.nonce !== nonce ||
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    payload.email_verified !== true
  ) {
    throw new AuthError(
      401,
      "Google authentication failed",
      "Google returned an invalid identity.",
    );
  }

  const session = await googleLogin(
    {
      subject: payload.sub,
      email: payload.email.toLowerCase(),
      name:
        typeof payload.name === "string" && payload.name.trim()
          ? payload.name.trim().slice(0, 100)
          : payload.email.split("@")[0],
    },
    request,
  );
  const destination = new URL(
    safeReturnPath(cookies.get(RETURN_COOKIE)),
    appUrl,
  );
  const response = new Response(null, {
    status: 302,
    headers: { location: destination.toString() },
  });
  setSessionCookies(response, session.tokens);
  for (const name of OAUTH_COOKIES) clearOAuthCookie(response, name);
  return response;
}
