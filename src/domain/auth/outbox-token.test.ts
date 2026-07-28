import assert from "node:assert/strict";
import test from "node:test";

import {
  decryptAuthOutboxPayload,
  decryptAuthOutboxToken,
  encryptAuthOutboxToken,
} from "./outbox-token";

test("auth outbox tokens are authenticated-encrypted and context-bound", () => {
  const previous = process.env.AUTH_TOTP_ENCRYPTION_KEY;
  process.env.AUTH_TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64url");
  try {
    const token = "opaque-secret-token";
    const encrypted = encryptAuthOutboxToken(token, "job-key");
    assert.doesNotMatch(encrypted, /opaque-secret-token/);
    assert.equal(decryptAuthOutboxToken(encrypted, "job-key"), token);
    assert.throws(() => decryptAuthOutboxToken(encrypted, "other-job"));

    const payload = decryptAuthOutboxPayload(
      { userId: "user-1", encryptedToken: encrypted },
      "job-key",
    );
    assert.deepEqual(payload, { userId: "user-1", token });
  } finally {
    if (previous === undefined) delete process.env.AUTH_TOTP_ENCRYPTION_KEY;
    else process.env.AUTH_TOTP_ENCRYPTION_KEY = previous;
  }
});
