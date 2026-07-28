import assert from "node:assert/strict";
import test from "node:test";

import { stringifyJson } from "./http";

test("JSON transport serializes PostgreSQL BIGINT totals as decimal strings", () => {
  assert.equal(
    stringifyJson({ goal: { target: 1_000n, baseline: 25n } }),
    '{"goal":{"target":"1000","baseline":"25"}}',
  );
});
