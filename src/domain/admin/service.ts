import {
  ContentStatus,
  type Locale,
  PartnerStatus,
  Prisma,
  type Role,
  SeasonStatus,
  UserStatus,
} from "@/generated/prisma/client";
import { randomToken, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db";

import type { AuthUser } from "../auth/session";
import { encryptTotpSecret } from "../auth/security";
import { CountError } from "../counting/errors";
import { encryptDeviceSecret } from "../devices/security";

const auditSecretFields = new Set([
  "passwordHash",
  "totpSecretEncrypted",
  "secretEncrypted",
  "tokenHash",
]);

function auditJson(value: unknown) {
  return JSON.parse(
    JSON.stringify(value, (key, item) =>
      auditSecretFields.has(key)
        ? "[REDACTED]"
        : typeof item === "bigint"
          ? item.toString()
          : item,
    ),
  ) as Prisma.InputJsonValue;
}

const adminUserMutationSelect = {
  id: true,
  email: true,
  name: true,
  country: true,
  language: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

function requestIpHash(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip");
  return ip ? sha256(ip) : null;
}

async function audit(
  tx: Prisma.TransactionClient,
  request: Request,
  actorId: string,
  requestId: string,
  data: {
    action: string;
    targetType: string;
    targetId: string;
    reason: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await tx.auditLog.create({
    data: {
      actorId,
      requestId,
      ipHash: requestIpHash(request),
      action: data.action,
      targetType: data.targetType,
      targetId: data.targetId,
      reason: data.reason,
      before: data.before === undefined ? undefined : auditJson(data.before),
      after: data.after === undefined ? undefined : auditJson(data.after),
    },
  });
}

export async function listAdminResource(resource: string) {
  if (resource === "users") {
    return db().user.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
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
      },
    });
  }
  if (resource === "duroods") {
    return db().durood.findMany({
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: { translations: true, media: true },
    });
  }
  if (resource === "seasons") {
    return db().competitionSeason.findMany({
      orderBy: { startsAt: "desc" },
      take: 100,
    });
  }
  if (resource === "goals") {
    return db().globalGoal.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }
  if (resource === "devices") {
    return Promise.all([
      db().devicePartner.findMany({
        include: {
          devices: {
            select: {
              id: true,
              serialNumber: true,
              status: true,
              userId: true,
              lastSequence: true,
              linkedAt: true,
              revokedAt: true,
            },
          },
          credentials: {
            select: {
              id: true,
              keyId: true,
              expiresAt: true,
              revokedAt: true,
              createdAt: true,
            },
          },
        },
      }),
      db().devicePairingCode.count({
        where: { consumedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]).then(([partners, activePairingCodes]) => ({
      partners,
      activePairingCodes,
    }));
  }
  if (resource === "adjustments") {
    return db().counterAdjustment.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        subjectUser: { select: { id: true, email: true, name: true } },
        createdBy: { select: { id: true, email: true, name: true } },
      },
    });
  }
  if (resource === "audit") {
    const logs = await db().auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { actor: { select: { id: true, email: true, name: true } } },
    });
    return logs.map((log) => ({
      ...log,
      before: log.before === null ? null : auditJson(log.before),
      after: log.after === null ? null : auditJson(log.after),
    }));
  }
  throw new CountError(404, "Not found", "The admin resource was not found.");
}

export async function createDurood(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input: {
    slug: string;
    arabicText: string;
    transliteration?: string;
    reason: string;
    translations: Array<{
      locale: Locale;
      title: string;
      meaning: string;
      description?: string;
    }>;
  },
) {
  return db().$transaction(async (tx) => {
    const item = await tx.durood.create({
      data: {
        slug: input.slug,
        arabicText: input.arabicText,
        transliteration: input.transliteration,
        status: ContentStatus.DRAFT,
        createdById: actor.id,
        translations: { create: input.translations },
      },
      include: { translations: true },
    });
    await audit(tx, request, actor.id, requestId, {
      action: "content.create",
      targetType: "Durood",
      targetId: item.id,
      reason: input.reason,
      after: item,
    });
    return item;
  });
}

export async function createSeason(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input: { name: string; startsAt: Date; endsAt: Date; reason: string },
) {
  if (input.endsAt <= input.startsAt) {
    throw new CountError(400, "Invalid period", "Season end must follow its start.");
  }
  return db().$transaction(async (tx) => {
    const season = await tx.competitionSeason.create({
      data: {
        name: input.name,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        status: SeasonStatus.DRAFT,
      },
    });
    await audit(tx, request, actor.id, requestId, {
      action: "season.create",
      targetType: "CompetitionSeason",
      targetId: season.id,
      reason: input.reason,
      after: season,
    });
    return season;
  });
}

export async function createGlobalGoal(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input: {
    title: string;
    target: bigint;
    startsAt: Date;
    endsAt: Date;
    reason: string;
  },
) {
  if (input.endsAt <= input.startsAt) {
    throw new CountError(400, "Invalid period", "Goal end must follow its start.");
  }
  return db().$transaction(async (tx) => {
    const [lifetime, adjustment] = await Promise.all([
      tx.globalLifetimeShard.aggregate({ _sum: { total: true } }),
      tx.counterAdjustment.aggregate({
        _sum: { amount: true },
        where: { subjectUserId: null },
      }),
    ]);
    const correctedLifetime =
      (lifetime._sum.total ?? 0n) + (adjustment._sum.amount ?? 0n);
    const goal = await tx.globalGoal.create({
      data: {
        title: input.title,
        target: input.target,
        baseline: correctedLifetime < 0n ? 0n : correctedLifetime,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        createdById: actor.id,
      },
    });
    await audit(tx, request, actor.id, requestId, {
      action: "goal.create",
      targetType: "GlobalGoal",
      targetId: goal.id,
      reason: input.reason,
      after: goal,
    });
    return goal;
  });
}

export async function createAdjustment(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input: {
    subjectUserId?: string;
    amount?: bigint;
    reversesId?: string;
    reason: string;
  },
) {
  return db().$transaction(async (tx) => {
    let amount = input.amount;
    let subjectUserId = input.subjectUserId;
    if (input.reversesId) {
      const original = await tx.counterAdjustment.findUnique({
        where: { id: input.reversesId },
        include: { reversedBy: true },
      });
      if (!original || original.reversedBy) {
        throw new CountError(
          409,
          "Adjustment unavailable",
          "The adjustment is missing or already reversed.",
        );
      }
      amount = -original.amount;
      subjectUserId = original.subjectUserId ?? undefined;
    }
    if (!amount || amount === 0n) {
      throw new CountError(400, "Invalid amount", "A non-zero amount is required.");
    }
    await tx.$queryRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(
        hashtext('counter-adjustment'),
        hashtext(${subjectUserId ?? "global"})
      )
    `);
    if (input.reversesId) {
      const original = await tx.counterAdjustment.findUnique({
        where: { id: input.reversesId },
        include: { reversedBy: true },
      });
      if (!original || original.reversedBy) {
        throw new CountError(
          409,
          "Adjustment unavailable",
          "The adjustment is missing or already reversed.",
        );
      }
      amount = -original.amount;
      subjectUserId = original.subjectUserId ?? undefined;
    }
    if (subjectUserId) {
      const subject = await tx.user.findUnique({
        where: { id: subjectUserId },
        select: { id: true },
      });
      if (!subject) throw new CountError(404, "Not found", "The user was not found.");
    }
    const [recordedTotal, correctionTotal] = subjectUserId
      ? await Promise.all([
          tx.userLifetimeCount.findUnique({
            where: { userId: subjectUserId },
            select: { total: true },
          }).then((record) => record?.total ?? 0n),
          tx.counterAdjustment.aggregate({
            _sum: { amount: true },
            where: { subjectUserId },
          }).then((result) => result._sum.amount ?? 0n),
        ])
      : await Promise.all([
          tx.globalLifetimeShard
            .aggregate({ _sum: { total: true } })
            .then((result) => result._sum.total ?? 0n),
          tx.counterAdjustment.aggregate({
            _sum: { amount: true },
            where: { subjectUserId: null },
          }).then((result) => result._sum.amount ?? 0n),
        ]);
    if (recordedTotal + correctionTotal + amount < 0n) {
      throw new CountError(
        409,
        "Invalid correction",
        "An adjustment cannot make a lifetime total negative.",
      );
    }
    const adjustment = await tx.counterAdjustment.create({
      data: {
        subjectUserId,
        amount,
        reason: input.reason,
        createdById: actor.id,
        reversesId: input.reversesId,
      },
    });
    await audit(tx, request, actor.id, requestId, {
      action: input.reversesId ? "adjustment.reverse" : "adjustment.create",
      targetType: "CounterAdjustment",
      targetId: adjustment.id,
      reason: input.reason,
      after: adjustment,
    });
    return adjustment;
  });
}

export async function createDeviceAdmin(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input:
    | {
        action: "partner";
        name: string;
        unitsPerMinute: number;
        unitsPerDay: number;
        reason: string;
      }
    | {
        action: "device";
        partnerId: string;
        serialNumber: string;
        reason: string;
      }
    | {
        action: "credential";
        partnerId: string;
        keyId?: string;
        expiresAt?: Date;
        reason: string;
      },
) {
  if (input.action === "partner") {
    return db().$transaction(async (tx) => {
      const partner = await tx.devicePartner.create({
        data: {
          name: input.name,
          unitsPerMinute: input.unitsPerMinute,
          unitsPerDay: input.unitsPerDay,
        },
      });
      await audit(tx, request, actor.id, requestId, {
        action: "device-partner.create",
        targetType: "DevicePartner",
        targetId: partner.id,
        reason: input.reason,
        after: partner,
      });
      return { partner };
    });
  }
  if (input.action === "device") {
    const code = randomToken(8).slice(0, 10).toUpperCase();
    return db().$transaction(async (tx) => {
      const partner = await tx.devicePartner.findUnique({
        where: { id: input.partnerId },
      });
      if (!partner) throw new CountError(404, "Not found", "The partner was not found.");
      const device = await tx.partnerDevice.create({
        data: {
          partnerId: partner.id,
          serialNumber: input.serialNumber,
          pairingCodes: {
            create: {
              codeHash: sha256(code),
              expiresAt: new Date(Date.now() + 10 * 60_000),
            },
          },
        },
      });
      await audit(tx, request, actor.id, requestId, {
        action: "device.create",
        targetType: "PartnerDevice",
        targetId: device.id,
        reason: input.reason,
        after: device,
      });
      return { device, pairingCode: code, expiresIn: 600 };
    });
  }

  const secret = randomToken(32);
  const keyId = input.keyId ?? `dev_${randomToken(12)}`;
  return db().$transaction(async (tx) => {
    const partner = await tx.devicePartner.findUnique({
      where: { id: input.partnerId },
    });
    if (!partner) throw new CountError(404, "Not found", "The partner was not found.");
    const credential = await tx.deviceCredential.create({
      data: {
        partnerId: partner.id,
        keyId,
        secretEncrypted: encryptDeviceSecret(secret),
        expiresAt: input.expiresAt,
      },
      select: { id: true, keyId: true, expiresAt: true, createdAt: true },
    });
    await audit(tx, request, actor.id, requestId, {
      action: "device-credential.create",
      targetType: "DeviceCredential",
      targetId: credential.id,
      reason: input.reason,
      after: credential,
    });
    return { credential, secret };
  });
}

export async function updateAdminResource(
  request: Request,
  actor: AuthUser,
  requestId: string,
  resource: string,
  targetId: string,
  input: Record<string, unknown> & { reason: string },
) {
  if (resource === "duroods") {
    return db().$transaction(async (tx) => {
      const before = await tx.durood.findUnique({ where: { id: targetId } });
      if (!before) throw new CountError(404, "Not found", "The Durood was not found.");
      const status = input.status as ContentStatus | undefined;
      const allowed =
        !status ||
        (before.status === "DRAFT" && status === "REVIEW") ||
        (before.status === "REVIEW" &&
          (status === "DRAFT" || status === "PUBLISHED")) ||
        (before.status === "PUBLISHED" && status === "ARCHIVED");
      if (!allowed) {
        throw new CountError(409, "Invalid transition", "The content state change is not allowed.");
      }
      const after = await tx.durood.update({
        where: { id: targetId },
        data: {
          status,
          ...(status === "PUBLISHED"
            ? { reviewedById: actor.id, publishedAt: new Date() }
            : {}),
          ...(typeof input.guestLimitPerMinute === "number"
            ? { guestLimitPerMinute: input.guestLimitPerMinute }
            : {}),
          ...(typeof input.memberLimitPerMinute === "number"
            ? { memberLimitPerMinute: input.memberLimitPerMinute }
            : {}),
        },
      });
      await audit(tx, request, actor.id, requestId, {
        action: "content.update",
        targetType: "Durood",
        targetId,
        reason: input.reason,
        before,
        after,
      });
      return after;
    });
  }

  if (resource === "seasons") {
    try {
      return await db().$transaction(async (tx) => {
        const before = await tx.competitionSeason.findUnique({
          where: { id: targetId },
        });
        if (!before) {
          throw new CountError(404, "Not found", "The season was not found.");
        }
        const status = input.status as SeasonStatus;
        if (
          !(
            (before.status === "DRAFT" && status === "ACTIVE") ||
            (before.status === "ACTIVE" && status === "CLOSED")
          )
        ) {
          throw new CountError(
            409,
            "Invalid transition",
            "The season state change is not allowed.",
          );
        }
        if (status === "ACTIVE") {
          const active = await tx.competitionSeason.findFirst({
            where: { status: SeasonStatus.ACTIVE, id: { not: targetId } },
          });
          if (active) {
            throw new CountError(
              409,
              "Active season exists",
              "Close the active season first.",
            );
          }
        }
        const after = await tx.competitionSeason.update({
          where: { id: targetId },
          data: { status },
        });
        await audit(tx, request, actor.id, requestId, {
          action: "season.update",
          targetType: "CompetitionSeason",
          targetId,
          reason: input.reason,
          before,
          after,
        });
        return after;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new CountError(
          409,
          "Active season exists",
          "Close the active season first.",
        );
      }
      throw error;
    }
  }

  if (resource === "users") {
    if (actor.role !== "SUPER_ADMIN") {
      throw new CountError(403, "Forbidden", "Only a super administrator can change users.");
    }
    return db().$transaction(async (tx) => {
      const beforeRecord = await tx.user.findUnique({
        where: { id: targetId },
        select: {
          ...adminUserMutationSelect,
          totpSecretEncrypted: true,
        },
      });
      if (!beforeRecord) throw new CountError(404, "Not found", "The user was not found.");
      const { totpSecretEncrypted, ...before } = beforeRecord;
      if (targetId === actor.id && input.status && input.status !== "ACTIVE") {
        throw new CountError(409, "Invalid change", "You cannot suspend your own account.");
      }
      const requestedRole = input.role as Role | undefined;
      const nextRole = requestedRole ?? before.role;
      const requiresTotp =
        nextRole === "SUPER_ADMIN" || nextRole === "ADMIN";
      const suppliedTotp =
        typeof input.totpSecret === "string" ? input.totpSecret : null;
      if (requiresTotp && !suppliedTotp && !totpSecretEncrypted) {
        throw new CountError(
          422,
          "TOTP required",
          "Provision a base32 TOTP secret before granting an administrator role.",
        );
      }
      const after = await tx.user.update({
        where: { id: targetId },
        data: {
          ...(requestedRole ? { role: requestedRole } : {}),
          ...(input.status ? { status: input.status as UserStatus } : {}),
          ...(suppliedTotp
            ? { totpSecretEncrypted: encryptTotpSecret(suppliedTotp) }
            : requestedRole && !requiresTotp
              ? { totpSecretEncrypted: null }
              : {}),
        },
        select: adminUserMutationSelect,
      });
      if (input.status && input.status !== "ACTIVE") {
        await tx.refreshSession.updateMany({
          where: { userId: targetId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await audit(tx, request, actor.id, requestId, {
        action: "user.update",
        targetType: "User",
        targetId,
        reason: input.reason,
        before,
        after,
      });
      return after;
    });
  }

  if (resource === "devices") {
    const targetType = input.targetType;
    return db().$transaction(async (tx) => {
      if (targetType === "partner") {
        if (
          input.status !== "PENDING" &&
          input.status !== "APPROVED" &&
          input.status !== "SUSPENDED"
        ) {
          throw new CountError(
            400,
            "Invalid status",
            "Choose a valid partner status.",
          );
        }
        const before = await tx.devicePartner.findUnique({ where: { id: targetId } });
        if (!before) throw new CountError(404, "Not found", "The partner was not found.");
        const after = await tx.devicePartner.update({
          where: { id: targetId },
          data: { status: input.status as PartnerStatus },
        });
        await audit(tx, request, actor.id, requestId, {
          action: "device-partner.update",
          targetType: "DevicePartner",
          targetId,
          reason: input.reason,
          before,
          after,
        });
        return after;
      }
      if (targetType === "credential") {
        if (input.status !== "REVOKED") {
          throw new CountError(
            400,
            "Invalid status",
            "Device credentials can only be revoked.",
          );
        }
        const before = await tx.deviceCredential.findUnique({
          where: { id: targetId },
          select: {
            id: true,
            partnerId: true,
            keyId: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
          },
        });
        if (!before) {
          throw new CountError(404, "Not found", "The credential was not found.");
        }
        if (before.revokedAt) {
          throw new CountError(
            409,
            "Credential revoked",
            "The device credential is already revoked.",
          );
        }
        const after = await tx.deviceCredential.update({
          where: { id: targetId },
          data: { revokedAt: new Date() },
          select: {
            id: true,
            partnerId: true,
            keyId: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
          },
        });
        await audit(tx, request, actor.id, requestId, {
          action: "device-credential.revoke",
          targetType: "DeviceCredential",
          targetId,
          reason: input.reason,
          before,
          after,
        });
        return after;
      }
      if (targetType !== "device") {
        throw new CountError(
          400,
          "Invalid device target",
          "Choose a partner, device, or credential target.",
        );
      }
      if (input.status !== "ACTIVE" && input.status !== "REVOKED") {
        throw new CountError(
          400,
          "Invalid status",
          "Choose ACTIVE or REVOKED for a device.",
        );
      }
      const before = await tx.partnerDevice.findUnique({ where: { id: targetId } });
      if (!before) throw new CountError(404, "Not found", "The device was not found.");
      const revoked = input.status === "REVOKED";
      const after = await tx.partnerDevice.update({
        where: { id: targetId },
        data: {
          status: revoked ? "REVOKED" : "ACTIVE",
          revokedAt: revoked ? new Date() : null,
        },
      });
      await audit(tx, request, actor.id, requestId, {
        action: "device.update",
        targetType: "PartnerDevice",
        targetId,
        reason: input.reason,
        before,
        after,
      });
      return after;
    });
  }

  if (resource === "goals") {
    return db().$transaction(async (tx) => {
      const before = await tx.globalGoal.findUnique({ where: { id: targetId } });
      if (!before) throw new CountError(404, "Not found", "The goal was not found.");
      const after = await tx.globalGoal.update({
        where: { id: targetId },
        data: {
          active: Boolean(input.active),
          version: { increment: 1 },
        },
      });
      await audit(tx, request, actor.id, requestId, {
        action: "goal.update",
        targetType: "GlobalGoal",
        targetId,
        reason: input.reason,
        before,
        after,
      });
      return after;
    });
  }

  throw new CountError(404, "Not found", "The admin resource was not found.");
}
