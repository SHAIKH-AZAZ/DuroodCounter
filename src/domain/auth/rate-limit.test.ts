import assert from "node:assert/strict";
import test from "node:test";

import {
  enforceAuthRateLimit,
  type AuthRateLimitClient,
} from "./rate-limit";
import { AuthError } from "./types";

class FakeRedis implements AuthRateLimitClient {
  status = "ready";
  result: unknown = 1;
  calls: Array<Array<string | number>> = [];

  async connect() {}

  async eval(
    _script: string,
    _numberOfKeys: number,
    ...args: Array<string | number>
  ) {
    this.calls.push(args);
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

const request = new Request("https://durood.example/api/v1/auth/login", {
  method: "POST",
  headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
});

test("auth limits hash IP and normalized email dimensions", async () => {
  const client = new FakeRedis();
  await enforceAuthRateLimit("login", request, " Reader@Example.COM ", {
    client,
    now: 1_000,
  });
  await enforceAuthRateLimit("login", request, "reader@example.com", {
    client,
    now: 1_000,
  });
  assert.equal(client.calls[0][0], client.calls[1][0]);
  assert.equal(client.calls[0][1], client.calls[1][1]);
  assert.doesNotMatch(String(client.calls[0][0]), /203\.0\.113\.10/);
  assert.doesNotMatch(String(client.calls[0][1]), /reader@example\.com/);
});

test("auth limits reject excess attempts and fail closed in production", async () => {
  const limited = new FakeRedis();
  limited.result = 0;
  await assert.rejects(
    enforceAuthRateLimit("login", request, "reader@example.com", {
      client: limited,
    }),
    (error) => error instanceof AuthError && error.status === 429,
  );
  await assert.rejects(
    enforceAuthRateLimit("login", request, "reader@example.com", {
      client: null,
      production: true,
    }),
    (error) => error instanceof AuthError && error.status === 503,
  );
});

test("development can run without Redis", async () => {
  await assert.doesNotReject(
    enforceAuthRateLimit("register", request, "reader@example.com", {
      client: null,
      production: false,
    }),
  );
});
