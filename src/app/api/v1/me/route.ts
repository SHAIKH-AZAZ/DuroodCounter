import {
  AuthError,
  authProblem,
  requireUser,
  requireVerified,
} from "@/domain/auth/session";
import { guardBrowserMutation } from "@/domain/counting/security";
import { counterSnapshot } from "@/domain/counting/service";
import { Locale, Prisma, UserStatus } from "@/generated/prisma/client";
import { randomToken, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const updateInput = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    city: z.string().trim().max(100).nullable().optional(),
    language: z.nativeEnum(Locale).optional(),
    leaderboardVisible: z.boolean().optional(),
    countryVisible: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Submit at least one setting.");

const deleteInput = z
  .object({
    confirmation: z.literal("DELETE"),
    reason: z.string().trim().min(3).max(500).default("User requested deletion"),
  })
  .strict();

async function self(userId: string) {
  return db().user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      country: true,
      language: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
      createdAt: true,
      profile: true,
      badges: {
        where: { revokedAt: null },
        orderBy: { awardedAt: "desc" },
        include: { badge: true },
      },
      devices: {
        where: { status: "ACTIVE" },
        select: {
          id: true,
          serialNumber: true,
          linkedAt: true,
          partner: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const session = await requireUser(request);
    const [user, counts] = await Promise.all([
      self(session.id),
      session.verified ? counterSnapshot(session.id) : Promise.resolve(null),
    ]);
    if (!user) return problem(404, "Not found", "The account was not found.", id);
    return json(
      {
        user,
        session: {
          id: session.sessionId,
          mfa: session.mfa,
          verified: session.verified,
        },
        counts: counts?.personal ?? null,
      },
      { headers: { "x-request-id": id, "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}

export async function PATCH(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const session = requireVerified(await requireUser(request));
    const input = updateInput.parse(await readJson(request));
    await db().$transaction(async (tx) => {
      if (input.language) {
        await tx.user.update({
          where: { id: session.id },
          data: { language: input.language },
        });
      }
      await tx.userProfile.upsert({
        where: { userId: session.id },
        create: {
          userId: session.id,
          displayName: input.displayName ?? "Member",
          phone: input.phone,
          city: input.city,
          leaderboardVisible: input.leaderboardVisible,
          countryVisible: input.countryVisible,
        },
        update: {
          displayName: input.displayName,
          phone: input.phone,
          city: input.city,
          leaderboardVisible: input.leaderboardVisible,
          countryVisible: input.countryVisible,
        },
      });
    });
    return json({ user: await self(session.id) }, {
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    return inputProblem(error, id);
  }
}

export async function DELETE(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const session = await requireUser(request);
    const { reason } = deleteInput.parse(await readJson(request));
    const now = new Date();
    await db().$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM "User" WHERE id = ${session.id} FOR UPDATE
      `);
      if (!rows[0]) throw new Error("Account no longer exists.");
      const anonymized = `deleted:${randomToken()}`;
      await Promise.all([
        tx.refreshSession.updateMany({
          where: { userId: session.id, revokedAt: null },
          data: { revokedAt: now },
        }),
        tx.oAuthIdentity.deleteMany({ where: { userId: session.id } }),
        tx.verificationToken.deleteMany({ where: { userId: session.id } }),
        tx.favorite.deleteMany({ where: { userId: session.id } }),
        tx.userGoal.deleteMany({ where: { userId: session.id } }),
        tx.userBadge.deleteMany({ where: { userId: session.id } }),
        tx.userProfile.deleteMany({ where: { userId: session.id } }),
        tx.recitationBatch.updateMany({
          where: { userId: session.id },
          data: { userId: null },
        }),
        tx.counterSession.updateMany({
          where: { userId: session.id },
          data: { userId: null, actorKey: anonymized, closedAt: now },
        }),
        tx.partnerDevice.updateMany({
          where: { userId: session.id },
          data: { userId: null, status: "UNLINKED", linkedAt: null },
        }),
      ]);
      await tx.user.update({
        where: { id: session.id },
        data: {
          email: `${session.id}@deleted.invalid`,
          passwordHash: null,
          name: "Deleted user",
          country: "XX",
          status: UserStatus.DELETED,
          emailVerifiedAt: null,
          totpSecretEncrypted: null,
          deletedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: session.id,
          action: "account.delete",
          targetType: "User",
          targetId: session.id,
          reason,
          requestId: id,
          ipHash: request.headers.get("x-forwarded-for")
            ? sha256(request.headers.get("x-forwarded-for")!.split(",")[0]!.trim())
            : null,
          after: { status: "DELETED", anonymized: true },
        },
      });
    });
    return new Response(null, {
      status: 204,
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    return inputProblem(error, id);
  }
}
