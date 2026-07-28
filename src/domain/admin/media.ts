import { randomUUID } from "node:crypto";

import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { Prisma } from "@/generated/prisma/client";
import { sha256 } from "@/lib/crypto";
import { db } from "@/lib/db";

import type { AuthUser } from "../auth/session";
import { CountError } from "../counting/errors";

const extensions: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function config() {
  const values = {
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET,
    publicUrl: process.env.R2_PUBLIC_URL,
  };
  if (Object.values(values).some((value) => !value)) {
    throw new CountError(503, "Service unavailable", "R2 uploads are not configured.");
  }
  return values as Record<keyof typeof values, string>;
}

export async function presignMediaUpload(
  request: Request,
  actor: AuthUser,
  requestId: string,
  input: {
    duroodId: string;
    kind: "AUDIO" | "IMAGE";
    mimeType: string;
    bytes: number;
    checksum: string;
    rights: string;
    reason: string;
  },
) {
  const extension = extensions[input.mimeType];
  const maxBytes = input.kind === "AUDIO" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
  if (!extension || input.bytes > maxBytes) {
    throw new CountError(400, "Invalid media", "The media type or size is not allowed.");
  }
  const durood = await db().durood.findUnique({
    where: { id: input.duroodId },
    select: { id: true },
  });
  if (!durood) throw new CountError(404, "Not found", "The Durood was not found.");

  const r2 = config();
  const key = `duroods/${durood.id}/${randomUUID()}.${extension}`;
  const checksumBase64 = Buffer.from(input.checksum, "hex").toString("base64");
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
    },
  });
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: key,
      ContentType: input.mimeType,
      ContentLength: input.bytes,
      ChecksumSHA256: checksumBase64,
    }),
    { expiresIn: 300 },
  );
  const publicUrl = `${r2.publicUrl.replace(/\/$/, "")}/${key}`;

  const media = await db().$transaction(async (tx) => {
    const item = await tx.mediaAsset.create({
      data: {
        duroodId: durood.id,
        kind: input.kind,
        storageKey: key,
        publicUrl,
        mimeType: input.mimeType,
        bytes: input.bytes,
        checksum: input.checksum,
        rights: input.rights,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "media.presign",
        targetType: "MediaAsset",
        targetId: item.id,
        reason: input.reason,
        requestId,
        ipHash: request.headers.get("x-forwarded-for")
          ? sha256(request.headers.get("x-forwarded-for")!.split(",")[0]!.trim())
          : null,
        after: JSON.parse(
          JSON.stringify(item, (_, value) =>
            typeof value === "bigint" ? value.toString() : value,
          ),
        ) as Prisma.InputJsonValue,
      },
    });
    return item;
  });
  return {
    media,
    upload: {
      method: "PUT",
      url: uploadUrl,
      expiresIn: 300,
      headers: {
        "content-type": input.mimeType,
        "x-amz-checksum-sha256": checksumBase64,
      },
    },
  };
}
