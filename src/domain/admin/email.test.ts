import assert from "node:assert/strict";
import test from "node:test";

import { authEmailMessage } from "./email";

const payload = {
  userId: "018f0f27-83ad-7e10-9b4b-7a5a39a80801",
  email: "reader@example.com",
  name: "Reader",
  token: "a".repeat(43),
};

test("auth outbox email links preserve the opaque token", () => {
  const verification = authEmailMessage(
    "auth.email-verification",
    payload,
    "https://globaldurood.example",
  );
  const reset = authEmailMessage(
    "auth.password-reset",
    payload,
    "https://globaldurood.example",
  );

  assert.match(verification.text, /\/en\/verify-email\?token=a{43}/);
  assert.match(reset.text, /\/en\/reset-password\?token=a{43}/);
  assert.equal(verification.to, payload.email);
});
