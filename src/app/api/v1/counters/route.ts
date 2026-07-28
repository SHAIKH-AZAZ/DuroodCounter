import {
  AuthError,
  authProblem,
  optionalUser,
} from "@/domain/auth/session";
import { counterSnapshot } from "@/domain/counting/service";
import { json, requestId } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const user = await optionalUser(request);
    return json(await counterSnapshot(user?.verified ? user.id : null), {
      headers: {
        "x-request-id": id,
        "cache-control": user ? "private, no-store" : "public, max-age=1",
        vary: "authorization, cookie",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}
