import {
  AuthError,
  authProblem,
  requireUser,
  requireVerified,
} from "@/domain/auth/session";
import { CountError } from "@/domain/counting/errors";
import { guardBrowserMutation } from "@/domain/counting/security";
import { pairDevice } from "@/domain/devices/service";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const input = z.object({ code: z.string().trim().min(6).max(32) }).strict();

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const user = requireVerified(await requireUser(request));
    const { code } = input.parse(await readJson(request));
    return json({ device: await pairDevice(user.id, code) }, {
      status: 201,
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    return inputProblem(error, id);
  }
}
