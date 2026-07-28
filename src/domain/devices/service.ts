import { ContentStatus, Prisma, SeasonStatus } from "@/generated/prisma/client";
import { sha256 } from "@/lib/crypto";
import { db } from "@/lib/db";
import { istDate } from "@/lib/periods";
import { redis } from "@/lib/redis";

import {
  applyMemberAggregates,
  counterSnapshot,
  updateRedisProjection,
} from "../counting/service";
import { CountError } from "../counting/errors";
import {
  decryptDeviceSecret,
  deviceOccurrenceIsAllowed,
  deviceRequestIsFresh,
  type SignedDeviceBody,
  verifyDeviceSignature,
} from "./security";
import { deviceSequenceDecision } from "./sequence";

export async function pairDevice(userId: string, code: string) {
  const codeHash = sha256(code.trim().toUpperCase());
  return db().$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM "DevicePairingCode"
      WHERE "codeHash" = ${codeHash}
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new CountError(404, "Not found", "The pairing code was not found.");
    }
    const pairing = await tx.devicePairingCode.findUnique({
      where: { id: rows[0].id },
      include: { device: { include: { partner: true } } },
    });
    const now = new Date();
    if (
      !pairing ||
      pairing.consumedAt ||
      pairing.expiresAt <= now ||
      pairing.device.status !== "UNLINKED" ||
      pairing.device.partner.status !== "APPROVED"
    ) {
      throw new CountError(
        409,
        "Pairing unavailable",
        "The pairing code is expired, consumed, or unavailable.",
      );
    }
    await tx.devicePairingCode.update({
      where: { id: pairing.id },
      data: { consumedAt: now },
    });
    const device = await tx.partnerDevice.update({
      where: { id: pairing.deviceId },
      data: { userId, status: "ACTIVE", linkedAt: now },
      select: {
        id: true,
        serialNumber: true,
        partner: { select: { id: true, name: true } },
      },
    });
    return device;
  });
}

async function enforcePartnerQuota(
  partnerId: string,
  amount: number,
  perMinute: number,
  perDay: number,
) {
  const client = redis();
  if (!client) {
    if (process.env.NODE_ENV === "production") {
      throw new CountError(
        503,
        "Service unavailable",
        "Device quotas are temporarily unavailable.",
      );
    }
    return;
  }
  const script = `
    local minute = tonumber(redis.call("GET", KEYS[1]) or "0")
    local daily = tonumber(redis.call("GET", KEYS[2]) or "0")
    if minute + tonumber(ARGV[1]) > tonumber(ARGV[2]) then return 0 end
    if daily + tonumber(ARGV[1]) > tonumber(ARGV[3]) then return 0 end
    local m = redis.call("INCRBY", KEYS[1], ARGV[1])
    local d = redis.call("INCRBY", KEYS[2], ARGV[1])
    if m == tonumber(ARGV[1]) then redis.call("EXPIRE", KEYS[1], 60) end
    if d == tonumber(ARGV[1]) then redis.call("EXPIRE", KEYS[2], 86400) end
    return 1
  `;
  try {
    if (client.status === "wait") await client.connect();
    const now = new Date();
    const result = await client.eval(
      script,
      2,
      `partner-minute:${partnerId}:${Math.floor(now.getTime() / 60_000)}`,
      `partner-day:${partnerId}:${istDate(now).toISOString().slice(0, 10)}`,
      amount,
      perMinute,
      perDay,
    );
    if (Number(result) !== 1) {
      throw new CountError(
        429,
        "Too many requests",
        "The device or partner quota was reached.",
      );
    }
  } catch (error) {
    if (error instanceof CountError) throw error;
    if (process.env.NODE_ENV === "production") {
      throw new CountError(
        503,
        "Service unavailable",
        "Device quotas are temporarily unavailable.",
      );
    }
  }
}

export async function submitDeviceRecitation({
  body,
  keyId,
  timestamp,
  signature,
}: {
  body: SignedDeviceBody;
  keyId: string;
  timestamp: string;
  signature: string;
}) {
  const now = new Date();
  if (!deviceRequestIsFresh(timestamp, now)) {
    throw new CountError(401, "Invalid signature", "The signed request is stale.");
  }
  if (!deviceOccurrenceIsAllowed(body.occurredAt, now)) {
    throw new CountError(
      422,
      "Invalid occurrence time",
      "Device counts must be recent or at most seven days old.",
    );
  }
  const amount = body.amount;
  const sequence = BigInt(body.sequence);
  const occurredAt = new Date(body.occurredAt);
  const candidateCredential = await db().deviceCredential.findUnique({
    where: { keyId },
  });
  if (
    !candidateCredential ||
    candidateCredential.revokedAt ||
    (candidateCredential.expiresAt && candidateCredential.expiresAt <= now)
  ) {
    throw new CountError(403, "Forbidden", "The device credential is not eligible.");
  }
  let candidateSecret: string;
  try {
    candidateSecret = decryptDeviceSecret(candidateCredential.secretEncrypted);
  } catch {
    throw new CountError(
      503,
      "Service unavailable",
      "Device credentials cannot be read.",
    );
  }
  if (!verifyDeviceSignature(candidateSecret, signature, keyId, timestamp, body)) {
    throw new CountError(401, "Invalid signature", "The device signature is invalid.");
  }

  const result = await db().$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT d.id
      FROM "PartnerDevice" d
      JOIN "DevicePartner" p ON p.id = d."partnerId"
      JOIN "User" u ON u.id = d."userId"
      JOIN "DeviceCredential" c
        ON c."partnerId" = p.id AND c."keyId" = ${keyId}
      WHERE d.id = ${body.deviceId}
      FOR UPDATE OF d, p, u, c
    `);
    if (!locked[0]) {
      throw new CountError(403, "Forbidden", "The device credential is not eligible.");
    }

    const [device, credential] = await Promise.all([
      tx.partnerDevice.findUnique({
        where: { id: body.deviceId },
        include: {
          partner: true,
          user: { select: { id: true, emailVerifiedAt: true, status: true } },
        },
      }),
      tx.deviceCredential.findUnique({ where: { keyId } }),
    ]);
    const acceptedAt = new Date();
    if (
      !device ||
      !credential ||
      device.partnerId !== credential.partnerId ||
      device.status !== "ACTIVE" ||
      device.partner.status !== "APPROVED" ||
      !device.user ||
      !device.user.emailVerifiedAt ||
      device.user.status !== "ACTIVE" ||
      credential.revokedAt ||
      (credential.expiresAt && credential.expiresAt <= acceptedAt)
    ) {
      throw new CountError(403, "Forbidden", "The device credential is not eligible.");
    }

    const existing =
      sequence <= device.lastSequence
        ? await tx.deviceSubmission.findUnique({
            where: { deviceId_sequence: { deviceId: device.id, sequence } },
          })
        : null;
    const decision = deviceSequenceDecision(
      device.lastSequence,
      sequence,
      Boolean(existing),
    );
    if (decision.duplicate) {
      return {
        accepted: existing!.amount,
        duplicate: true,
        periodEligible: existing!.periodEligible,
        awardedBadgeIds: [] as string[],
        seasonId: null,
        userId: device.user.id,
        nextSequence: decision.nextSequence,
      };
    }

    const durood = await tx.durood.findFirst({
      where: { id: body.duroodId, status: ContentStatus.PUBLISHED },
      select: { id: true },
    });
    if (!durood) {
      throw new CountError(404, "Not found", "The published Durood was not found.");
    }
    await enforcePartnerQuota(
      device.partnerId,
      amount,
      device.partner.unitsPerMinute,
      device.partner.unitsPerDay,
    );
    const periodEligible =
      acceptedAt.getTime() - occurredAt.getTime() <= 5 * 60_000;
    const season = periodEligible
      ? await tx.competitionSeason.findFirst({
          where: {
            status: SeasonStatus.ACTIVE,
            startsAt: { lte: occurredAt },
            endsAt: { gt: occurredAt },
          },
          orderBy: { startsAt: "desc" },
          select: { id: true },
        })
      : null;
    const shard = createDeviceShard(device.id);
    await tx.deviceSubmission.create({
      data: {
        deviceId: device.id,
        sequence,
        amount,
        occurredAt,
        signatureHash: sha256(signature),
        periodEligible,
      },
    });
    await tx.partnerDevice.update({
      where: { id: device.id },
      data: { lastSequence: sequence },
    });
    const awardedBadgeIds = await applyMemberAggregates(tx, {
      userId: device.user.id,
      amount,
      now: acceptedAt,
      day: istDate(occurredAt),
      shard,
      seasonId: season?.id ?? null,
      source: "DEVICE",
      periodEligible,
    });
    return {
      accepted: amount,
      duplicate: false,
      periodEligible,
      awardedBadgeIds,
      seasonId: season?.id ?? null,
      userId: device.user.id,
      nextSequence: decision.nextSequence,
    };
  });

  const snapshot = await counterSnapshot(result.userId);
  if (!result.duplicate) {
    void updateRedisProjection({
      global: snapshot.global,
      projection: {
        amount,
        userId: result.userId,
        day: istDate(occurredAt).toISOString().slice(0, 10),
        seasonId: result.seasonId,
        now: occurredAt,
        periodEligible: result.periodEligible,
      },
    }).catch(() => undefined);
  }
  return {
    accepted: String(result.accepted),
    duplicate: result.duplicate,
    nextSequence: result.nextSequence.toString(),
    periodEligible: result.periodEligible,
    awardedBadgeIds: result.awardedBadgeIds,
    ...snapshot,
  };
}

function createDeviceShard(deviceId: string) {
  return Buffer.from(sha256(`device:${deviceId}`), "base64url")[0]! % 64;
}
