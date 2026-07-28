import assert from "node:assert/strict";
import test from "node:test";

import { hmac } from "@/lib/crypto";

import {
  canonicalDeviceMessage,
  deviceOccurrenceIsAllowed,
  deviceRequestIsFresh,
  verifyDeviceSignature,
} from "./security";

const body = {
  deviceId: "550e8400-e29b-41d4-a716-446655440000",
  sequence: "42",
  amount: 10,
  duroodId: "550e8400-e29b-41d4-a716-446655440001",
  occurredAt: "2026-07-28T12:00:00.000Z",
};

test("device signatures cover every replay-sensitive field", () => {
  const message = canonicalDeviceMessage("key-1", body.occurredAt, body);
  const signature = hmac(message, "secret");
  assert.equal(
    verifyDeviceSignature(
      "secret",
      signature,
      "key-1",
      body.occurredAt,
      body,
    ),
    true,
  );
  assert.equal(
    verifyDeviceSignature(
      "secret",
      signature,
      "key-1",
      body.occurredAt,
      { ...body, amount: 11 },
    ),
    false,
  );
});

test("device transport freshness and seven-day offline boundary are enforced", () => {
  const now = new Date("2026-07-28T12:00:00.000Z");
  assert.equal(deviceRequestIsFresh("2026-07-28T11:56:00.000Z", now), true);
  assert.equal(deviceRequestIsFresh("2026-07-28T11:54:59.000Z", now), false);
  assert.equal(deviceOccurrenceIsAllowed("2026-07-21T12:00:00.000Z", now), true);
  assert.equal(deviceOccurrenceIsAllowed("2026-07-21T11:59:59.000Z", now), false);
});
