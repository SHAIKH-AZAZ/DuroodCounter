import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  goalProgress,
  mergeRealtimeMessage,
  normalizePublicSnapshot,
  reconnectDelay,
} from "./public-snapshot";

describe("public snapshot", () => {
  it("normalizes the complete polling envelope, including presence", () => {
    assert.deepEqual(
      normalizePublicSnapshot({
        counter: {
          today: "12",
          lifetime: "110",
          asOf: "2026-07-28T13:00:00.000Z",
          goal: { current: "10", target: "40" },
        },
        presence: "7",
      }),
      {
        today: "12",
        lifetime: "110",
        presence: "7",
        asOf: "2026-07-28T13:00:00.000Z",
        goal: {
          id: undefined,
          title: undefined,
          current: "10",
          total: undefined,
          target: "40",
          baseline: undefined,
          endsAt: undefined,
        },
      },
    );
  });

  it("merges WebSocket presence without losing counter totals", () => {
    assert.deepEqual(
      mergeRealtimeMessage(
        { today: "12", lifetime: "110" },
        { type: "presence.snapshot", active: "9" },
      ),
      { today: "12", lifetime: "110", presence: "9", asOf: undefined },
    );
  });

  it("uses supplied current and derives it from a backend baseline when absent", () => {
    assert.deepEqual(
      goalProgress({
        lifetime: "150",
        goal: { current: "25", target: "100" },
      }),
      { current: "25", target: "100", percent: 25 },
    );
    assert.deepEqual(
      goalProgress({
        lifetime: "150",
        goal: { baseline: "100", target: "200" },
      }),
      { current: "50", target: "200", percent: 25 },
    );
  });

  it("caps exponential reconnect delay", () => {
    assert.equal(reconnectDelay(0), 1_000);
    assert.equal(reconnectDelay(3), 8_000);
    assert.equal(reconnectDelay(10), 30_000);
  });
});
