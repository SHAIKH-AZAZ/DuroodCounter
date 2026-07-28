import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReaderView } from "@/components/reader-view";
import { findDurood } from "@/i18n/duroods";
import { getDictionary, isLocale } from "@/i18n";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const durood = findDurood(slug);
  return {
    title: durood?.title[locale] ?? "Durood reader",
    description: durood?.summary[locale] ?? "Read and count a published Durood.",
  };
}

export default async function DuroodReaderPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: candidate, slug } = await params;
  if (!isLocale(candidate)) notFound();
  return (
    <ReaderView
      dict={getDictionary(candidate)}
      locale={candidate}
      preview={findDurood(slug) ?? null}
      slug={slug}
    />
  );
}
