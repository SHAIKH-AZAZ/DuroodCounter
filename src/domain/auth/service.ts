import { randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { randomToken, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db";

import { signAccessToken } from "./jwt";
import { encryptAuthOutboxToken } from "./outbox-token";
import {
  enforceAuthRateLimit,
  normalizeAuthEmail,
} from "./rate-limit";
import {
  decryptTotpSecret,
  hashPassword,
  newCsrfToken,
  type SessionTokens,
  verifyPassword,
  verifyTotp,
} from "./security";
import { AuthError, type Role } from "./types";

const REFRESH_TOKEN_MS = 30 * 24 * 60 * 60 * 1_000;
const VERIFICATION_TOKEN_MS = 24 * 60 * 60 * 1_000;
const RESET_TOKEN_MS = 60 * 60 * 1_000;

const publicUserSelect = {
  id: true,
  email: true,
  passwordHash: true,
  name: true,
  role: true,
  status: true,
  deletedAt: true,
  emailVerifiedAt: true,
  totpSecretEncrypted: true,
} as const;

type PublicUserRecord = Prisma.UserGetPayload<{
  select: typeof publicUserSelect;
}>;

export type SessionResult = {
  user: ReturnType<typeof userJson>;
  tokens: SessionTokens;
};

function userJson(user: PublicUserRecord) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}

function isAdministrator(role: Role) {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

function requestMetadata(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    userAgent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
    ipHash: ip ? sha256(ip) : null,
  };
}

async function createSession(
  tx: Prisma.TransactionClient,
  user: PublicUserRecord,
  request: Request,
  mfa: boolean,
  familyId = `${mfa ? "mfa" : "standard"}:${randomUUID()}`,
): Promise<SessionResult> {
  const id = randomUUID();
  const refreshToken = randomToken(32);
  const csrfToken = newCsrfToken();
  const accessToken = await signAccessToken({
    sub: user.id,
    sid: id,
    role: user.role,
    verified: Boolean(user.emailVerifiedAt),
    mfa,
  });

  await tx.refreshSession.create({
    data: {
      id,
      userId: user.id,
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
      ...requestMetadata(request),
    },
  });

  return {
    user: userJson(user),
    tokens: { accessToken, refreshToken, csrfToken },
  };
}

export async function googleLogin(
  profile: { subject: string; email: string; name: string },
  request: Request,
) {
  return db().$transaction(async (tx) => {
    const identity = await tx.oAuthIdentity.findUnique({
      where: {
        provider_providerAccountId: {
          provider: "google",
          providerAccountId: profile.subject,
        },
      },
      select: { user: { select: publicUserSelect } },
    });

    let user: PublicUserRecord | null | undefined = identity?.user;
    if (!user) {
      user = await tx.user.findUnique({
        where: { email: profile.email },
        select: publicUserSelect,
      });
      if (user) {
        await tx.oAuthIdentity.create({
          data: {
            userId: user.id,
            provider: "google",
            providerAccountId: profile.subject,
            email: profile.email,
          },
        });
        if (!user.emailVerifiedAt) {
          user = await tx.user.update({
            where: { id: user.id },
            data: { emailVerifiedAt: new Date() },
            select: publicUserSelect,
          });
        }
      } else {
        user = await tx.user.create({
          data: {
            email: profile.email,
            name: profile.name,
            country: "UN",
            language: "EN",
            emailVerifiedAt: new Date(),
            profile: { create: { displayName: profile.name } },
            oauthIdentities: {
              create: {
                provider: "google",
                providerAccountId: profile.subject,
                email: profile.email,
              },
            },
          },
          select: publicUserSelect,
        });
      }
    }

    if (user.status !== "ACTIVE" || user.deletedAt) {
      throw new AuthError(
        403,
        "Account unavailable",
        "This account is not active.",
      );
    }
    if (isAdministrator(user.role)) {
      throw new AuthError(
        401,
        "Step-up required",
        "Administrators must sign in with password and TOTP.",
      );
    }
    return createSession(tx, user, request, false);
  });
}

export async function register(
  input: {
    name: string;
    email: string;
    password: string;
    country: string;
    language: "EN" | "UR" | "AR" | "HI";
    phone?: string;
    city?: string;
  },
  request: Request,
) {
  const email = normalizeAuthEmail(input.email);
  await enforceAuthRateLimit("register", request, email);
  const passwordHash = await hashPassword(input.password);

  try {
    return await db().$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email } });
      if (existing) {
        throw new AuthError(
          409,
          "Account exists",
          "An account already uses this email address.",
        );
      }

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          name: input.name,
          country: input.country,
          language: input.language,
          profile: {
            create: {
              displayName: input.name,
              phone: input.phone,
              city: input.city,
            },
          },
        },
        select: publicUserSelect,
      });

      const verificationToken = randomToken(32);
      const tokenHash = sha256(verificationToken);
      const uniqueKey = `auth:email-verification:${tokenHash}`;
      await tx.verificationToken.create({
        data: {
          userId: user.id,
          email,
          purpose: "EMAIL_VERIFICATION",
          tokenHash,
          expiresAt: new Date(Date.now() + VERIFICATION_TOKEN_MS),
        },
      });
      await tx.jobOutbox.create({
        data: {
          type: "auth.email-verification",
          uniqueKey,
          payload: {
            userId: user.id,
            email,
            name: user.name,
            encryptedToken: encryptAuthOutboxToken(
              verificationToken,
              uniqueKey,
            ),
          },
        },
      });

      return createSession(tx, user, request, false);
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AuthError(
        409,
        "Account exists",
        "An account already uses this email address.",
      );
    }
    throw error;
  }
}

export async function login(
  input: { email: string; password: string; totp?: string },
  request: Request,
) {
  const email = normalizeAuthEmail(input.email);
  await enforceAuthRateLimit("login", request, email);
  const user = await db().user.findUnique({
    where: { email },
    select: publicUserSelect,
  });

  if (!user?.passwordHash) {
    await hashPassword(input.password);
    throw new AuthError(401, "Invalid credentials", "Email or password is invalid.");
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw new AuthError(401, "Invalid credentials", "Email or password is invalid.");
  }
  if (user.status !== "ACTIVE" || user.deletedAt) {
    throw new AuthError(403, "Account unavailable", "This account is not active.");
  }

  let mfa = false;
  if (isAdministrator(user.role)) {
    if (
      !user.totpSecretEncrypted ||
      !input.totp ||
      !verifyTotp(decryptTotpSecret(user.totpSecretEncrypted), input.totp)
    ) {
      throw new AuthError(
        401,
        "Step-up required",
        "A valid TOTP code is required for administrator access.",
      );
    }
    mfa = true;
  }

  return db().$transaction((tx) => createSession(tx, user, request, mfa));
}

type RefreshResult =
  | { outcome: "ok"; session: SessionResult }
  | { outcome: "invalid" | "expired" | "reused" | "step-up" };

export async function refresh(rawToken: string, request: Request) {
  const tokenHash = sha256(rawToken);
  const result: RefreshResult = await db().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id"
      FROM "RefreshSession"
      WHERE "tokenHash" = ${tokenHash}
      FOR UPDATE
    `;
    const current = await tx.refreshSession.findUnique({
      where: { tokenHash },
      include: { user: { select: publicUserSelect } },
    });

    if (!current || current.user.status !== "ACTIVE" || current.user.deletedAt) {
      return { outcome: "invalid" };
    }
    if (current.revokedAt) {
      const now = new Date();
      await tx.refreshSession.updateMany({
        where: { familyId: current.familyId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.refreshSession.update({
        where: { id: current.id },
        data: { reuseDetectedAt: now },
      });
      return { outcome: "reused" };
    }
    if (current.expiresAt <= new Date()) {
      await tx.refreshSession.update({
        where: { id: current.id },
        data: { revokedAt: new Date() },
      });
      return { outcome: "expired" };
    }

    const mfa = current.familyId.startsWith("mfa:");
    if (isAdministrator(current.user.role) && !mfa) {
      await tx.refreshSession.updateMany({
        where: { familyId: current.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { outcome: "step-up" };
    }

    const replacement = await createSession(
      tx,
      current.user,
      request,
      mfa,
      current.familyId,
    );
    const replacementRecord = await tx.refreshSession.findUniqueOrThrow({
      where: { tokenHash: sha256(replacement.tokens.refreshToken) },
      select: { id: true },
    });
    await tx.refreshSession.update({
      where: { id: current.id },
      data: {
        revokedAt: new Date(),
        replacedById: replacementRecord.id,
        lastUsedAt: new Date(),
      },
    });
    return { outcome: "ok", session: replacement };
  });

  if (result.outcome === "ok") return result.session;
  if (result.outcome === "reused") {
    throw new AuthError(
      401,
      "Refresh token reuse detected",
      "This session family has been revoked.",
    );
  }
  if (result.outcome === "step-up") {
    throw new AuthError(
      401,
      "Step-up required",
      "Sign in again with TOTP to continue as an administrator.",
    );
  }
  throw new AuthError(401, "Unauthorized", "The refresh token is invalid.");
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  await db().refreshSession.updateMany({
    where: { tokenHash: sha256(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function verifyEmail(rawToken: string) {
  const tokenHash = sha256(rawToken);
  const verified = await db().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id"
      FROM "VerificationToken"
      WHERE "tokenHash" = ${tokenHash}
      FOR UPDATE
    `;
    const token = await tx.verificationToken.findUnique({
      where: { tokenHash },
    });
    if (
      !token ||
      token.purpose !== "EMAIL_VERIFICATION" ||
      token.consumedAt ||
      token.expiresAt <= new Date() ||
      !token.userId
    ) {
      return false;
    }

    const now = new Date();
    await tx.user.update({
      where: { id: token.userId },
      data: { emailVerifiedAt: now },
    });
    await tx.verificationToken.update({
      where: { id: token.id },
      data: { consumedAt: now },
    });
    return true;
  });

  if (!verified) {
    throw new AuthError(
      400,
      "Invalid verification token",
      "The verification link is invalid or expired.",
    );
  }
}

export async function forgotPassword(emailValue: string, request: Request) {
  const email = normalizeAuthEmail(emailValue);
  await enforceAuthRateLimit("forgot-password", request, email);
  const user = await db().user.findFirst({
    where: { email, status: "ACTIVE", deletedAt: null },
    select: { id: true, email: true, name: true },
  });
  if (!user) return;

  const token = randomToken(32);
  const tokenHash = sha256(token);
  const uniqueKey = `auth:password-reset:${tokenHash}`;
  await db().$transaction(async (tx) => {
    await tx.verificationToken.updateMany({
      where: {
        userId: user.id,
        purpose: "PASSWORD_RESET",
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });
    await tx.verificationToken.create({
      data: {
        userId: user.id,
        email: user.email,
        purpose: "PASSWORD_RESET",
        tokenHash,
        expiresAt: new Date(Date.now() + RESET_TOKEN_MS),
      },
    });
    await tx.jobOutbox.create({
      data: {
        type: "auth.password-reset",
        uniqueKey,
        payload: {
          userId: user.id,
          email: user.email,
          name: user.name,
          encryptedToken: encryptAuthOutboxToken(token, uniqueKey),
        },
      },
    });
  });
}

type ResetTokenState = {
  purpose: string;
  consumedAt: Date | null;
  expiresAt: Date;
  userId: string | null;
};

function usableResetToken<T extends ResetTokenState>(
  token: T | null,
): token is T & { userId: string } {
  return Boolean(
    token &&
      token.purpose === "PASSWORD_RESET" &&
      !token.consumedAt &&
      token.expiresAt > new Date() &&
      token.userId,
  );
}

function invalidResetToken(): never {
  throw new AuthError(
    400,
    "Invalid reset token",
    "The password reset link is invalid or expired.",
  );
}

export async function resetPassword(
  rawToken: string,
  password: string,
  request: Request,
) {
  const tokenHash = sha256(rawToken);
  const candidate = await db().verificationToken.findUnique({
    where: { tokenHash },
    select: {
      email: true,
      purpose: true,
      consumedAt: true,
      expiresAt: true,
      userId: true,
    },
  });
  await enforceAuthRateLimit(
    "reset-password",
    request,
    candidate?.email ?? `invalid:${tokenHash}`,
  );
  if (!usableResetToken(candidate)) invalidResetToken();

  const passwordHash = await hashPassword(password);
  const reset = await db().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id"
      FROM "VerificationToken"
      WHERE "tokenHash" = ${tokenHash}
      FOR UPDATE
    `;
    const token = await tx.verificationToken.findUnique({
      where: { tokenHash },
    });
    if (!usableResetToken(token)) {
      return false;
    }

    const now = new Date();
    await tx.user.update({
      where: { id: token.userId },
      data: { passwordHash },
    });
    await tx.refreshSession.updateMany({
      where: { userId: token.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.verificationToken.updateMany({
      where: {
        userId: token.userId,
        purpose: "PASSWORD_RESET",
        consumedAt: null,
      },
      data: { consumedAt: now },
    });
    return true;
  });

  if (!reset) invalidResetToken();
}
