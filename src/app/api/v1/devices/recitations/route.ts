import { CountError } from "@/domain/counting/errors";
import { submitDeviceRecitation } from "@/domain/devices/service";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const input = z
  .object({
    deviceId: z.string().uuid(),
    sequence: z.string().regex(/^[1-9]\d{0,18}$/),
    amount: z.number().int().min(1).max(1000),
    duroodId: z.string().uuid(),
    occurredAt: z.string().datetime({ offset: true }),
  })
  .strict();

export async function POST(request: Request) {
  const id = requestId(request);
  if (process.env.DEVICE_INGESTION_ENABLED !== "true") {
    return problem(
      503,
      "Device ingestion disabled",
      "Partner-device ingestion is temporarily disabled.",
      id,
    );
  }
  try {
    const keyId = request.headers.get("x-device-key-id");
    const timestamp = request.headers.get("x-device-timestamp");
    const signature = request.headers.get("x-device-signature");
    if (!keyId || !timestamp || !signature) {
      return problem(
        401,
        "Device signature required",
        "Send the key ID, timestamp, and HMAC signature headers.",
        id,
      );
    }
    const body = input.parse(await readJson(request));
    return json(
      await submitDeviceRecitation({ body, keyId, timestamp, signature }),
      { headers: { "x-request-id": id, "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    return inputProblem(error, id);
  }
}
