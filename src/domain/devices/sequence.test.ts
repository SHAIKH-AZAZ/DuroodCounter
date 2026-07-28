import assert from "node:assert/strict";
import test from "node:test";

import { CountError } from "../counting/errors";
import { deviceSequenceDecision } from "./sequence";

test("device sequences are contiguous and retries return the authoritative next value", () => {
  assert.deepEqual(deviceSequenceDecision(4n, 5n, false), {
    duplicate: false,
    nextSequence: 6n,
  });
  assert.deepEqual(deviceSequenceDecision(10n, 4n, true), {
    duplicate: true,
    nextSequence: 11n,
  });

  assert.throws(
    () => deviceSequenceDecision(4n, 6n, false),
    (error) =>
      error instanceof CountError &&
      error.status === 409 &&
      error.extra.nextSequence === "5",
  );
});
