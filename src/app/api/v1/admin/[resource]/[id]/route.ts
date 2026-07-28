import {
  AuthError,
  authProblem,
  requireUser,
  type Role,
} from "@/domain/auth/session";
import { updateAdminResource } from "@/domain/admin/service";
import { CountError } from "@/domain/counting/errors";
import { guardBrowserMutation } from "@/domain/counting/security";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const roles: readonly Role[] = ["SUPER_ADMIN", "ADMIN", "CONTENT_EDITOR"];
const input = z
  .object({
    reason: z.string().trim().min(3).max(500),
    status: z
      .enum([
        "DRAFT",
        "REVIEW",
        "PUBLISHED",
        "ARCHIVED",
        "ACTIVE",
        "CLOSED",
        "SUSPENDED",
        "DELETED",
        "PENDING",
        "APPROVED",
        "REVOKED",
      ])
      .optional(),
    role: z
      .enum(["SUPER_ADMIN", "ADMIN", "MODERATOR", "CONTENT_EDITOR", "USER"])
      .optional(),
    totpSecret: z
      .string()
      .trim()
      .min(32)
      .max(128)
      .regex(/^[A-Z2-7]+=*$/i, "Expected a base32 TOTP secret.")
      .optional(),
    targetType: z.enum(["partner", "device", "credential"]).optional(),
    active: z.boolean().optional(),
    guestLimitPerMinute: z.number().int().min(1).max(100_000).optional(),
    memberLimitPerMinute: z.number().int().min(1).max(100_000).optional(),
  })
  .strict();

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ resource: string; id: string }> },
) {
  const requestID = requestId(request);
  try {
    guardBrowserMutation(request);
    const values = await params;
    const actor = await requireUser(request, roles);
    if (actor.role === "CONTENT_EDITOR" && values.resource !== "duroods") {
      return problem(403, "Forbidden", "This admin resource is not available.", requestID);
    }
    const body = input.parse(await readJson(request));
    return json(
      {
        item: await updateAdminResource(
          request,
          actor,
          requestID,
          values.resource,
          values.id,
          body,
        ),
      },
      { headers: { "x-request-id": requestID, "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, requestID)!;
    if (error instanceof CountError) {
      return problem(
        error.status,
        error.title,
        error.message,
        requestID,
        error.extra,
      );
    }
    return inputProblem(error, requestID);
  }
}
