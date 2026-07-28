import assert from "node:assert/strict";
import test from "node:test";

import {
  decryptTotpSecret,
  encryptTotpSecret,
  enforceBrowserOrigin,
  enforceCookieMutation,
  setSessionCookies,
  verifyTotp,
} from "./security";
import { AuthError } from "./types";

test("cookie mutations require a same-origin double-submit CSRF token", () => {
  const valid = new Request("https://durood.example/api/v1/recitations", {
    method: "POST",
    headers: {
      cookie: "access_token=jwt; csrf_token=secret",
      origin: "https://durood.example",
      "x-csrf-token": "secret",
    },
  });
  assert.doesNotThrow(() => enforceCookieMutation(valid));

  const invalid = new Request("https://durood.example/api/v1/recitations", {
    method: "POST",
    headers: {
      cookie: "access_token=jwt; csrf_token=secret",
      origin: "https://attacker.example",
      "x-csrf-token": "secret",
    },
  });
  assert.throws(() => enforceCookieMutation(invalid), AuthError);
});

test("browser token-auth mutations require a trusted Origin", () => {
  const trusted = new Request("https://durood.example/api/v1/auth/login", {
    method: "POST",
    headers: { origin: "https://durood.example" },
  });
  assert.doesNotThrow(() => enforceBrowserOrigin(trusted));

  const crossSite = new Request("https://durood.example/api/v1/auth/login", {
    method: "POST",
    headers: { origin: "https://attacker.example" },
  });
  assert.throws(() => enforceBrowserOrigin(crossSite), AuthError);

  const nativeClient = new Request(
    "https://durood.example/api/v1/auth/login",
    { method: "POST" },
  );
  assert.doesNotThrow(() => enforceBrowserOrigin(nativeClient));
});

test("session cookies use the required browser protections", () => {
  const response = new Response();
  setSessionCookies(response, {
    accessToken: "access",
    refreshToken: "refresh",
    csrfToken: "csrf",
  });
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 3);
  assert.match(cookies[0], /HttpOnly/);
  assert.match(cookies[1], /HttpOnly/);
  assert.doesNotMatch(cookies[2], /HttpOnly/);
  assert.ok(cookies.every((value) => /Secure/.test(value)));
  assert.ok(cookies.every((value) => /SameSite=Lax/.test(value)));
});

test("TOTP validation accepts the RFC 6238 SHA-1 vector and adjacent window", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(verifyTotp(secret, "287082", 59_000), true);
  assert.equal(verifyTotp(secret, "287082", 89_000), true);
  assert.equal(verifyTotp(secret, "287083", 59_000), false);
});

test("administrator TOTP secrets are authenticated-encrypted at rest", () => {
  const previous = process.env.AUTH_TOTP_ENCRYPTION_KEY;
  process.env.AUTH_TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64url");
  try {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const encrypted = encryptTotpSecret(secret);
    assert.notEqual(encrypted, secret);
    assert.equal(decryptTotpSecret(encrypted), secret);
    assert.throws(() => decryptTotpSecret(`${encrypted.slice(0, -1)}A`));
  } finally {
    if (previous === undefined) delete process.env.AUTH_TOTP_ENCRYPTION_KEY;
    else process.env.AUTH_TOTP_ENCRYPTION_KEY = previous;
  }
});
