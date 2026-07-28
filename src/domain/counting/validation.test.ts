import assert from "node:assert/strict";
import test from "node:test";

import { recitationInput } from "./validation";

const valid = {
  counterSessionId: "550e8400-e29b-41d4-a716-446655440000",
  sequence: 1,
  amount: 10,
  duroodId: "550e8400-e29b-41d4-a716-446655440001",
};

test("recitation input accepts only the sequence-safe contract", () => {
  assert.equal(recitationInput.parse(valid).amount, 10);
  assert.throws(() => recitationInput.parse({ ...valid, amount: 0 }));
  assert.throws(() => recitationInput.parse({ ...valid, amount: 26 }));
  assert.throws(() => recitationInput.parse({ ...valid, manualTotal: 100 }));
});
