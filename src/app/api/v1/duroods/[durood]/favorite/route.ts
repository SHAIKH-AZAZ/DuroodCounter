import {
  AuthError,
  authProblem,
  requireUser,
  requireVerified,
} from "@/domain/auth/session";
import { guardBrowserMutation } from "@/domain/counting/security";
import { ContentStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { json, problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ durood: string }> },
) {
  const requestID = requestId(request);
  try {
    guardBrowserMutation(request);
    const user = requireVerified(await requireUser(request));
    const { durood: id } = await params;
    const durood = await db().durood.findFirst({
      where: { id, status: ContentStatus.PUBLISHED },
      select: { id: true },
    });
    if (!durood) {
      return problem(404, "Not found", "The published Durood was not found.", requestID);
    }
    await db().favorite.upsert({
      where: { userId_duroodId: { userId: user.id, duroodId: id } },
      create: { userId: user.id, duroodId: id },
      update: {},
    });
    return json(
      { duroodId: id, favorited: true },
      { headers: { "x-request-id": requestID, "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, requestID)!;
    throw error;
  }
}
