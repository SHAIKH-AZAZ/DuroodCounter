import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { hash, verify } from "@node-rs/argon2";

export * from "./csrf";

export async function hashPassword(password: string) {
  return hash(password, {
    algorithm: 2, // Argon2id
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
    outputLen: 32,
  });
}

export async function verifyPassword(passwordHash: string, password: string) {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

function base32Bytes(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replaceAll("=", "")) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("Invalid TOTP secret.");
    bits += index.toString(2).padStart(5, "0");
  }

  const bytes = [];
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) {
    bytes.push(Number.parseInt(bits.slice(offset, offset + 8), 2));
  }
  return Buffer.from(bytes);
}

function totpAt(secret: string, timestampMs: number) {
  const counter = Math.floor(timestampMs / 30_000);
  const input = Buffer.alloc(8);
  input.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Bytes(secret)).update(input).digest();
  const offset = digest.at(-1)! & 0x0f;
  const value =
    (digest.readUInt32BE(offset) & 0x7fff_ffff) % 1_000_000;
  return value.toString().padStart(6, "0");
}

export function verifyTotp(
  secret: string,
  code: string,
  timestampMs = Date.now(),
) {
  if (!/^\d{6}$/.test(code)) return false;
  try {
    return [-1, 0, 1].some((window) => {
      const expected = Buffer.from(
        totpAt(secret, timestampMs + window * 30_000),
      );
      const submitted = Buffer.from(code);
      return (
        expected.length === submitted.length &&
        timingSafeEqual(expected, submitted)
      );
    });
  } catch {
    return false;
  }
}

function totpEncryptionKey() {
  const encodedKey = process.env.AUTH_TOTP_ENCRYPTION_KEY;
  const key = encodedKey ? Buffer.from(encodedKey, "base64url") : Buffer.alloc(0);
  if (key.length !== 32) {
    throw new Error(
      "AUTH_TOTP_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.",
    );
  }
  return key;
}

export function encryptTotpSecret(secret: string) {
  if (base32Bytes(secret).length < 20) {
    throw new Error("TOTP secrets must contain at least 160 bits.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", totpEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret.toUpperCase(), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptTotpSecret(encrypted: string) {
  const key = totpEncryptionKey();

  const [version, ivValue, tagValue, ciphertextValue] = encrypted.split(".");
  if (
    version !== "v1" ||
    !ivValue ||
    !tagValue ||
    !ciphertextValue
  ) {
    throw new Error("The stored TOTP secret is invalid.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
