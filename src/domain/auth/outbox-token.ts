import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

function encryptionKey() {
  const encoded = process.env.AUTH_TOTP_ENCRYPTION_KEY;
  const master = encoded ? Buffer.from(encoded, "base64url") : Buffer.alloc(0);
  if (master.length !== 32) {
    throw new Error(
      "AUTH_TOTP_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.",
    );
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      master,
      "global-durood-auth",
      "outbox-token-v1",
      32,
    ),
  );
}

export function encryptAuthOutboxToken(token: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptAuthOutboxToken(
  encrypted: string,
  context: string,
) {
  const [version, ivValue, tagValue, ciphertextValue] = encrypted.split(".");
  if (version !== "v1" || !ivValue || !tagValue || !ciphertextValue) {
    throw new Error("The auth outbox token envelope is invalid.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function decryptAuthOutboxPayload(
  payload: unknown,
  context: string,
) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("The auth outbox payload is invalid.");
  }
  const { encryptedToken, ...metadata } = payload as Record<string, unknown>;
  if (typeof encryptedToken !== "string") {
    throw new Error("The auth outbox payload has no encrypted token.");
  }
  return {
    ...metadata,
    token: decryptAuthOutboxToken(encryptedToken, context),
  };
}
