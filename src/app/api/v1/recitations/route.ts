import {
  AuthError,
  authProblem,
  optionalUser,
} from "@/domain/auth/session";
import { CountError } from "@/domain/counting/errors";
import {
  guardBrowserMutation,
  readAnonymousId,
} from "@/domain/counting/security";
import {
  submitRecitations,
  type CountActor,
} from "@/domain/counting/service";
import { recitationInput } from "@/domain/counting/validation";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const user = await optionalUser(request);
    const anonymousId = user?.verified ? null : readAnonymousId(request);
    if (!user?.verified && !anonymousId) {
      return problem(
        401,
        "Counter session required",
        "Create a counter session before submitting recitations.",
        id,
      );
    }
    const actor: CountActor = user?.verified
      ? { actorKey: `user:${user.id}`, userId: user.id, source: "WEB" }
      : {
          actorKey: `guest:${anonymousId!}`,
          anonymousId: anonymousId!,
          source: "GUEST",
        };
    const input = recitationInput.parse(await readJson(request));
    return json(await submitRecitations(request, input, actor), {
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
