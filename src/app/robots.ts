import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://globaldurood.example";
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/*/admin/",
        "/*/dashboard",
        "/*/profile",
        "/*/goals",
        "/*/badges",
        "/*/settings",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
