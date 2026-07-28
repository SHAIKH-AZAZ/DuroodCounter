import {
  AuthError,
  authProblem,
  requireUser,
} from "@/domain/auth/session";
import { presignMediaUpload } from "@/domain/admin/media";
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

const roles = ["SUPER_ADMIN", "ADMIN", "CONTENT_EDITOR"] as const;
const input = z
  .object({
    duroodId: z.string().uuid(),
    kind: z.enum(["AUDIO", "IMAGE"]),
    mimeType: z.enum([
      "audio/mpeg",
      "audio/ogg",
      "audio/wav",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]),
    bytes: z.number().int().positive().max(50 * 1024 * 1024),
    checksum: z.string().regex(/^[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
    rights: z.string().trim().min(3).max(1000),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .refine(
    ({ kind, mimeType }) =>
      (kind === "AUDIO" && mimeType.startsWith("audio/")) ||
      (kind === "IMAGE" && mimeType.startsWith("image/")),
    "Media kind and MIME type must match.",
  );

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const actor = await requireUser(request, roles);
    return json(
      await presignMediaUpload(
        request,
        actor,
        id,
        input.parse(await readJson(request)),
      ),
      {
        status: 201,
        headers: { "x-request-id": id, "cache-control": "no-store" },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    return inputProblem(error, id);
  }
}
