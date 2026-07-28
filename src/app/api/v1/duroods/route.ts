import { AuthError, authProblem, optionalUser } from "@/domain/auth/session";
import { ContentStatus, Locale, MediaKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { json, problem, requestId } from "@/lib/http";

export const runtime = "nodejs";

function localeFrom(request: Request) {
  const value = new URL(request.url).searchParams.get("locale")?.toUpperCase() ?? "EN";
  return value in Locale ? Locale[value as keyof typeof Locale] : null;
}

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const locale = localeFrom(request);
    if (!locale) return problem(400, "Invalid locale", "Choose EN, UR, AR, or HI.", id);
    const user = await optionalUser(request);
    const items = await db().durood.findMany({
      where: { status: ContentStatus.PUBLISHED },
      orderBy: [{ publishedAt: "desc" }, { slug: "asc" }],
      select: {
        id: true,
        slug: true,
        arabicText: true,
        transliteration: true,
        version: true,
        translations: {
          where: { locale },
          select: { locale: true, title: true, meaning: true, description: true },
        },
        media: {
          where: { kind: { in: [MediaKind.AUDIO, MediaKind.IMAGE] } },
          select: {
            id: true,
            kind: true,
            locale: true,
            publicUrl: true,
            mimeType: true,
            rights: true,
          },
        },
        favorites: user?.verified
          ? { where: { userId: user.id }, select: { userId: true } }
          : false,
      },
    });
    return json(
      {
        items: items.map(({ favorites, ...item }) => ({
          ...item,
          translation: item.translations[0] ?? null,
          translations: undefined,
          favorited: Array.isArray(favorites) && favorites.length > 0,
        })),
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
