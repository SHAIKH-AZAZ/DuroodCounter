import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import { hmac, safeEqual } from "@/lib/crypto";

export type SignedDeviceBody = {
  deviceId: string;
  sequence: string;
  amount: number;
  duroodId: string;
  occurredAt: string;
};

export function canonicalDeviceMessage(
  keyId: string,
  timestamp: string,
  body: SignedDeviceBody,
) {
  return [
    keyId,
    timestamp,
    body.deviceId,
    body.sequence,
    String(body.amount),
    body.duroodId,
    body.occurredAt,
  ].join("\n");
}

export function deviceRequestIsFresh(
  timestamp: string,
  now = new Date(),
  toleranceMs = 5 * 60_000,
) {
  const value = Date.parse(timestamp);
  return Number.isFinite(value) && Math.abs(now.getTime() - value) <= toleranceMs;
}

export function deviceOccurrenceIsAllowed(occurredAt: string, now = new Date()) {
  const value = Date.parse(occurredAt);
  return (
    Number.isFinite(value) &&
    value <= now.getTime() + 60_000 &&
    value >= now.getTime() - 7 * 24 * 60 * 60_000
  );
}

export function verifyDeviceSignature(
  secret: string,
  signature: string,
  keyId: string,
  timestamp: string,
  body: SignedDeviceBody,
) {
  return safeEqual(
    hmac(canonicalDeviceMessage(keyId, timestamp, body), secret),
    signature,
  );
}

function encryptionKey() {
  const encoded = process.env.DEVICE_ENCRYPTION_KEY;
  if (!encoded) throw new Error("DEVICE_ENCRYPTION_KEY is required.");
  const key = Buffer.from(encoded, "base64url");
  if (key.length !== 32) {
    throw new Error("DEVICE_ENCRYPTION_KEY must contain 32 bytes.");
  }
  return key;
}

export function encryptDeviceSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

export function decryptDeviceSecret(value: string) {
  const [version, iv, tag, encrypted] = value.split(":");
  if (version !== "v1" || !iv || !tag || !encrypted) {
    throw new Error("Unsupported encrypted device credential.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
