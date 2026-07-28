import assert from "node:assert/strict";
import test from "node:test";

import { istDate, periodWindow } from "./periods";

test("IST day changes at 00:00, not at UTC midnight", () => {
  assert.equal(
    istDate(new Date("2026-07-28T18:29:59.999Z")).toISOString(),
    "2026-07-28T00:00:00.000Z",
  );
  assert.equal(
    istDate(new Date("2026-07-28T18:30:00.000Z")).toISOString(),
    "2026-07-29T00:00:00.000Z",
  );
});

test("IST week starts Monday and month starts on the first", () => {
  const now = new Date("2026-07-28T12:00:00.000Z");
  assert.equal(
    periodWindow("week", now).start.toISOString(),
    "2026-07-26T18:30:00.000Z",
  );
  assert.equal(
    periodWindow("month", now).start.toISOString(),
    "2026-06-30T18:30:00.000Z",
  );
});
