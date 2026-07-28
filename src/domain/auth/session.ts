import { db } from "@/lib/db";

import { InvalidAccessTokenError, verifyAccessToken } from "./jwt";
import {
  ACCESS_COOKIE,
  parseCookies,
} from "./security";
import {
  AuthError,
  authProblem,
  type AuthUser,
  type Role,
} from "./types";

export { AuthError, authProblem, type AuthUser, type Role };

function accessToken(request: Request) {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = /^Bearer ([^\s]+)$/i.exec(authorization);
    if (!match) {
      throw new AuthError(
        401,
        "Unauthorized",
        "The Authorization header is invalid.",
      );
    }
    return match[1];
  }
  return parseCookies(request).get(ACCESS_COOKIE);
}

export async function optionalUser(request: Request): Promise<AuthUser | null> {
  const token = accessToken(request);
  if (!token) return null;

  let claims;
  try {
    claims = await verifyAccessToken(token);
  } catch (error) {
    if (!(error instanceof InvalidAccessTokenError)) throw error;
    throw new AuthError(401, "Unauthorized", "The access token is invalid.");
  }

  const session = await db().refreshSession.findUnique({
    where: { id: claims.sid },
    select: {
      id: true,
      familyId: true,
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          role: true,
          status: true,
          deletedAt: true,
          emailVerifiedAt: true,
        },
      },
    },
  });

  if (
    !session ||
    session.user.id !== claims.sub ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.user.status !== "ACTIVE" ||
    session.user.deletedAt
  ) {
    throw new AuthError(401, "Unauthorized", "The session is no longer active.");
  }

  return {
    id: session.user.id,
    sessionId: session.id,
    role: session.user.role,
    verified: Boolean(session.user.emailVerifiedAt),
    mfa: claims.mfa && session.familyId.startsWith("mfa:"),
  };
}

export async function requireUser(
  request: Request,
  allowedRoles?: readonly Role[],
) {
  const user = await optionalUser(request);
  if (!user) {
    throw new AuthError(401, "Unauthorized", "Authentication is required.");
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new AuthError(
      403,
      "Forbidden",
      "Your account cannot perform this action.",
    );
  }
  if (
    allowedRoles &&
    (user.role === "ADMIN" || user.role === "SUPER_ADMIN") &&
    !user.mfa
  ) {
    throw new AuthError(
      403,
      "Step-up required",
      "A TOTP-verified administrator session is required.",
    );
  }
  return user;
}

export function requireVerified(user: AuthUser) {
  if (!user.verified) {
    throw new AuthError(
      403,
      "Email verification required",
      "Verify your email before using member features.",
    );
  }
  return user;
}
