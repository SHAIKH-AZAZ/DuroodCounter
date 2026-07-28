import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  recoverStaleCounterSession,
  STALE_COUNTER_SESSION_DETAIL,
} from "./counter-session";

describe("recoverStaleCounterSession", () => {
  const state = {
    pending: 7,
    sitting: 12,
    sessionId: "old-session",
    csrfToken: "old-csrf",
    sequence: 4,
  };

  it("drops stale actor identity without dropping pending taps", () => {
    assert.deepEqual(
      recoverStaleCounterSession(state, {
        status: 403,
        message: STALE_COUNTER_SESSION_DETAIL,
      }),
      {
        pending: 7,
        sitting: 12,
        sessionId: undefined,
        csrfToken: undefined,
        sequence: 1,
      },
    );
  });

  it("does not treat a CSRF 403 as an actor mismatch", () => {
    assert.equal(
      recoverStaleCounterSession(state, {
        status: 403,
        message: "A valid CSRF token is required.",
      }),
      null,
    );
  });
});
