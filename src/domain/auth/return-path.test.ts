import assert from "node:assert/strict";
import test from "node:test";

import { safeReturnPath } from "./return-path";

test("OAuth return paths stay on the application origin", () => {
  assert.equal(safeReturnPath("/dashboard?tab=goals#today"), "/dashboard?tab=goals#today");
  assert.equal(safeReturnPath("https://attacker.example"), "/");
  assert.equal(safeReturnPath("//attacker.example"), "/");
  assert.equal(safeReturnPath("/\\attacker.example"), "/");
  assert.equal(safeReturnPath("/%5Cattacker.example"), "/");
  assert.equal(safeReturnPath("\\\\attacker.example"), "/");
});
