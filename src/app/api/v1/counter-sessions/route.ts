import {
  AuthError,
  authProblem,
  optionalUser,
} from "@/domain/auth/session";
import {
  CSRF_COOKIE as AUTH_CSRF_COOKIE,
  parseCookies,
} from "@/domain/auth/security";
import { CountError } from "@/domain/counting/errors";
import {
  anonymousActor,
  csrfToken,
  guardBrowserMutation,
} from "@/domain/counting/security";
import {
  createCounterSession,
  type CountActor,
} from "@/domain/counting/service";
import { json, problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request, { csrf: false });
    const user = await optionalUser(request);
    const guest = user?.verified ? null : anonymousActor(request);
    const actor: CountActor = user?.verified
      ? { actorKey: `user:${user.id}`, userId: user.id, source: "WEB" }
      : {
          actorKey: `guest:${guest!.id}`,
          anonymousId: guest!.id,
          source: "GUEST",
        };
    const session = await createCounterSession(actor);
    const csrf = user?.verified
      ? {
          token: parseCookies(request).get(AUTH_CSRF_COOKIE) ?? null,
          setCookie: null,
        }
      : csrfToken(request);
    const response = json(
      {
        counterSessionId: session.id,
        nextSequence: session.nextSequence,
        actor: actor.source === "WEB" ? "member" : "guest",
        csrfToken: csrf.token,
        startedAt: session.startedAt,
      },
      { status: 201, headers: { "x-request-id": id, "cache-control": "no-store" } },
    );
    if (guest?.setCookie) response.headers.append("set-cookie", guest.setCookie);
    if (csrf.setCookie) response.headers.append("set-cookie", csrf.setCookie);
    return response;
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    throw error;
  }
}
