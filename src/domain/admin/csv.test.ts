import assert from "node:assert/strict";
import test from "node:test";

import { csvValue } from "./csv";

test("CSV cells neutralize spreadsheet formulas and escape quotes", () => {
  assert.equal(csvValue("=1+1"), "\"'=1+1\"");
  assert.equal(csvValue("  +SUM(A1:A2)"), "\"'  +SUM(A1:A2)\"");
  assert.equal(csvValue("@command"), "\"'@command\"");
  assert.equal(csvValue('safe "name"'), '"safe ""name"""');
  assert.equal(csvValue(null), '""');
});
