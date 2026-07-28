import { AuthError, authProblem, optionalUser } from "@/domain/auth/session";
import { ContentStatus, Locale } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { json, problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ durood: string }> },
) {
  const id = requestId(request);
  try {
    const localeValue =
      new URL(request.url).searchParams.get("locale")?.toUpperCase() ?? "EN";
    if (!(localeValue in Locale)) {
      return problem(400, "Invalid locale", "Choose EN, UR, AR, or HI.", id);
    }
    const user = await optionalUser(request);
    const { durood } = await params;
    const item = await db().durood.findFirst({
      where: { slug: durood, status: ContentStatus.PUBLISHED },
      include: {
        translations: true,
        media: true,
        favorites: user?.verified
          ? { where: { userId: user.id }, select: { userId: true } }
          : false,
      },
    });
    if (!item) return problem(404, "Not found", "The published Durood was not found.", id);
    const translation =
      item.translations.find(({ locale }) => locale === localeValue) ??
      item.translations.find(({ locale }) => locale === Locale.EN) ??
      null;
    return json(
      {
        ...item,
        translation,
        favorited: Array.isArray(item.favorites) && item.favorites.length > 0,
        favorites: undefined,
      },
      {
        headers: {
          "x-request-id": id,
          "cache-control": user
            ? "private, no-store"
            : "public, s-maxage=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) return authProblem(error, id)!;
    throw error;
  }
}
