import http from "k6/http";
import { check } from "k6";

const baseUrl = __ENV.BASE_URL || "http://localhost:3000";
const rate = Number(__ENV.COUNT_RATE || 10);

export const options = {
  scenarios: {
    count_batches: {
      executor: "constant-arrival-rate",
      rate,
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: Math.max(20, Math.ceil(rate / 2)),
      maxVUs: Math.max(100, rate * 2),
    },
  },
  thresholds: {
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<300", "p(99)<1000"],
  },
};

export function setup() {
  const response = http.get(`${baseUrl}/api/v1/duroods`);
  check(response, { "durood list loads": (r) => r.status === 200 });
  const items = response.json("items");
  if (!items?.length) throw new Error("Seed at least one published Durood first.");
  return { duroodId: items[0].id };
}

let sequence = 1;
let counterSessionId;

export default function ({ duroodId }) {
  if (!counterSessionId) {
    const session = http.post(
      `${baseUrl}/api/v1/counter-sessions`,
      JSON.stringify({}),
      { headers: { "content-type": "application/json" } },
    );
    check(session, { "counter session created": (r) => r.status === 201 });
    counterSessionId = session.json("counterSessionId");
  }

  const response = http.post(
    `${baseUrl}/api/v1/recitations`,
    JSON.stringify({ counterSessionId, sequence, amount: 10, duroodId }),
    { headers: { "content-type": "application/json" } },
  );

  check(response, {
    "batch acknowledged": (r) => r.status === 200,
    "sequence advanced": (r) => Number(r.json("nextSequence")) === sequence + 1,
  });
  if (response.status === 200) sequence += 1;
}
