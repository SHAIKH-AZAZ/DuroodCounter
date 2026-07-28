import {
  AuthError,
  authProblem,
  requireUser,
  type Role,
} from "@/domain/auth/session";
import {
  createAdjustment,
  createDeviceAdmin,
  createDurood,
  createGlobalGoal,
  createSeason,
  listAdminResource,
} from "@/domain/admin/service";
import { CountError } from "@/domain/counting/errors";
import { guardBrowserMutation } from "@/domain/counting/security";
import { Locale } from "@/generated/prisma/client";
import {
  inputProblem,
  json,
  problem,
  readJson,
  requestId,
} from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

const reason = z.string().trim().min(3).max(500);
const staff: readonly Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "MODERATOR",
  "CONTENT_EDITOR",
];
const administrators: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];

function roles(resource: string, write = false) {
  if (resource === "duroods") {
    return write
      ? (["SUPER_ADMIN", "ADMIN", "CONTENT_EDITOR"] as const)
      : staff;
  }
  return administrators;
}

const duroodInput = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
    arabicText: z.string().trim().min(2).max(20_000),
    transliteration: z.string().trim().max(20_000).optional(),
    reason,
    translations: z
      .array(
        z
          .object({
            locale: z.nativeEnum(Locale),
            title: z.string().trim().min(1).max(200),
            meaning: z.string().trim().min(1).max(20_000),
            description: z.string().trim().max(20_000).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(4)
      .refine(
        (translations) =>
          new Set(translations.map(({ locale }) => locale)).size ===
          translations.length,
        "Translation locales must be unique.",
      ),
  })
  .strict();

const seasonInput = z
  .object({
    name: z.string().trim().min(2).max(200),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    reason,
  })
  .strict();

const goalInput = z
  .object({
    title: z.string().trim().min(2).max(200),
    target: z.string().regex(/^[1-9]\d{0,18}$/).transform(BigInt),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    reason,
  })
  .strict();

const adjustmentInput = z
  .object({
    subjectUserId: z.string().uuid().optional(),
    amount: z.string().regex(/^-?[1-9]\d{0,18}$/).transform(BigInt).optional(),
    reversesId: z.string().uuid().optional(),
    reason,
  })
  .strict()
  .refine((value) => Boolean(value.amount) !== Boolean(value.reversesId), {
    message: "Provide either an amount or a reversal ID.",
  });

const deviceInput = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("partner"),
      name: z.string().trim().min(2).max(200),
      unitsPerMinute: z.number().int().min(1).max(100_000),
      unitsPerDay: z.number().int().min(1).max(10_000_000),
      reason,
    })
    .strict(),
  z
    .object({
      action: z.literal("device"),
      partnerId: z.string().uuid(),
      serialNumber: z.string().trim().min(3).max(200),
      reason,
    })
    .strict(),
  z
    .object({
      action: z.literal("credential"),
      partnerId: z.string().uuid(),
      keyId: z.string().trim().min(3).max(100).optional(),
      expiresAt: z.coerce.date().optional(),
      reason,
    })
    .strict(),
]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  const id = requestId(request);
  try {
    const { resource } = await params;
    await requireUser(request, roles(resource));
    return json({ items: await listAdminResource(resource) }, {
      headers: { "x-request-id": id, "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    if (error instanceof CountError) {
      return problem(error.status, error.title, error.message, id, error.extra);
    }
    throw error;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  const id = requestId(request);
  try {
    guardBrowserMutation(request);
    const { resource } = await params;
    const actor = await requireUser(request, roles(resource, true));
    const body = await readJson(request);
    const item =
      resource === "duroods"
        ? await createDurood(request, actor, id, duroodInput.parse(body))
        : resource === "seasons"
          ? await createSeason(request, actor, id, seasonInput.parse(body))
          : resource === "goals"
            ? await createGlobalGoal(request, actor, id, goalInput.parse(body))
            : resource === "adjustments"
              ? await createAdjustment(
                  request,
                  actor,
                  id,
                  adjustmentInput.parse(body),
                )
              : resource === "devices"
                ? await createDeviceAdmin(
                    request,
                    actor,
                    id,
                    deviceInput.parse(body),
                  )
                : (() => {
                    throw new CountError(
                      405,
                      "Method not allowed",
                      "This admin resource cannot be created.",
                    );
                  })();
    return json({ item }, {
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
