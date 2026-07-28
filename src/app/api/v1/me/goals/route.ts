import {
  AuthError,
  authProblem,
  requireUser,
  requireVerified,
} from "@/domain/auth/session";
import { CountError } from "@/domain/counting/errors";
import { guardBrowserMutation } from "@/domain/counting/security";
import { createGoal, listGoals } from "@/domain/goals/service";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const goalInput = z
  .object({
    target: z
      .string()
      .regex(/^[1-9]\d{0,17}$/)
      .transform(BigInt),
    period: z.enum(["DAY", "WEEK", "MONTH", "SEASON", "LIFETIME"]),
  })
  .strict();

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const user = requireVerified(await requireUser(request));
    return json({ goals: await listGoals(user.id) }, {
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const user = requireVerified(await requireUser(request));
    const goal = await createGoal(
      user.id,
      goalInput.parse(await readJson(request)),
    );
    return json({ goal }, {
      status: 201,
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    if (error instanceof Error && error.message === "No active season is available.") {
      return problem(409, "No active season", error.message, id);
    }
    return inputProblem(error, id);
  }
}
