import assert from "node:assert/strict";
import { after, test } from "node:test";

import {
  decodeProtectedHeader,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
} from "jose";

import {
  publicJwks,
  signAccessToken,
  verifyAccessToken,
} from "./jwt";

const originalKeys = process.env.AUTH_JWT_KEYS;
const originalActiveKid = process.env.AUTH_JWT_ACTIVE_KID;

after(() => {
  if (originalKeys === undefined) delete process.env.AUTH_JWT_KEYS;
  else process.env.AUTH_JWT_KEYS = originalKeys;
  if (originalActiveKid === undefined) delete process.env.AUTH_JWT_ACTIVE_KID;
  else process.env.AUTH_JWT_ACTIVE_KID = originalActiveKid;
});

test("ES256 access JWTs carry the required claims and rotate by kid", async () => {
  const oldPair = await generateKeyPair("ES256", { extractable: true });
  const currentPair = await generateKeyPair("ES256", { extractable: true });
  process.env.AUTH_JWT_KEYS = JSON.stringify([
    {
      kid: "old",
      publicKey: await exportSPKI(oldPair.publicKey),
      privateKey: await exportPKCS8(oldPair.privateKey),
    },
    {
      kid: "current",
      publicKey: await exportSPKI(currentPair.publicKey),
      privateKey: await exportPKCS8(currentPair.privateKey),
    },
  ]);

  process.env.AUTH_JWT_ACTIVE_KID = "old";
  const oldToken = await signAccessToken({
    sub: "user-1",
    sid: "session-1",
    role: "USER",
    verified: true,
    mfa: false,
  });
  process.env.AUTH_JWT_ACTIVE_KID = "current";
  const currentToken = await signAccessToken({
    sub: "user-1",
    sid: "session-2",
    role: "ADMIN",
    verified: true,
    mfa: true,
  });

  assert.equal(decodeProtectedHeader(oldToken).kid, "old");
  assert.equal(decodeProtectedHeader(currentToken).kid, "current");
  const claims = await verifyAccessToken(currentToken);
  assert.equal(claims.sub, "user-1");
  assert.equal(claims.sid, "session-2");
  assert.equal(claims.role, "ADMIN");
  assert.equal(claims.mfa, true);
  assert.ok(claims.jti);
  assert.ok(claims.exp * 1_000 - Date.now() <= 10 * 60 * 1_000);
  await verifyAccessToken(oldToken);

  const jwks = await publicJwks();
  assert.deepEqual(
    jwks.keys.map(({ kid }) => kid),
    ["old", "current"],
  );
  assert.ok(jwks.keys.every((key) => !("d" in key)));
});
