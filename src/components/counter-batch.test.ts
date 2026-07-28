import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { takeBatch } from "./counter-batch";

describe("takeBatch", () => {
  it("caps a web batch at 25 without losing pending taps", () => {
    assert.deepEqual(takeBatch(0), { amount: 0, remaining: 0 });
    assert.deepEqual(takeBatch(10), { amount: 10, remaining: 0 });
    assert.deepEqual(takeBatch(41), { amount: 25, remaining: 16 });
  });
});
