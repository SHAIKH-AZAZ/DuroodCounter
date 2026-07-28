import type { MetadataRoute } from "next";

import { locales } from "@/i18n";
import { duroods } from "@/i18n/duroods";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://globaldurood.example";
  const pages = ["", "/durood", "/leaderboard", "/statistics", "/privacy", "/terms"];

  return locales.flatMap((locale) => [
    ...pages.map((page) => ({
      url: `${base}/${locale}${page}`,
      changeFrequency: page === "" ? ("daily" as const) : ("weekly" as const),
      priority: page === "" ? 1 : 0.7,
    })),
    ...duroods.map((durood) => ({
      url: `${base}/${locale}/durood/${durood.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ]);
}
