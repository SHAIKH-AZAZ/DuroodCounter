import assert from "node:assert/strict";
import test from "node:test";

import { competitionRanks } from "./rank";

test("equal leaderboard scores share competition rank", () => {
  assert.deepEqual(
    competitionRanks([100n, 100n, 80n, 40n, 40n]),
    [1, 1, 3, 4, 4],
  );
});
