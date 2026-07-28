import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PrivacyConsent } from "@/components/privacy-consent";
import { DocumentLocale } from "@/components/document-locale";
import {
  getDictionary,
  isLocale,
  localeDirection,
  locales,
} from "@/i18n";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: candidate } = await params;
  if (!isLocale(candidate)) notFound();

  const dict = getDictionary(candidate);

  return (
    <div
      className="site-frame"
      dir={localeDirection(candidate)}
      lang={candidate}
    >
      <DocumentLocale locale={candidate} />
      <a className="skip-link" href="#main-content">
        {dict.skipToContent}
      </a>
      <SiteHeader dict={dict} locale={candidate} />
      <main id="main-content">{children}</main>
      <SiteFooter dict={dict} locale={candidate} />
      <PrivacyConsent dict={dict} />
    </div>
  );
}
