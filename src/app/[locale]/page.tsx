import { ArrowRight, CircleCheck, Languages, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LivePulse } from "@/components/live-pulse";
import { MisbahaHalo } from "@/components/misbaha-halo";
import { GlobalGoal } from "@/components/global-goal";
import {
  getDictionary,
  isLocale,
  localeNames,
  locales,
  type Locale,
} from "@/i18n";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return {
    title: dict.brand,
    description: dict.heroBody,
    alternates: {
      canonical: `/${locale}`,
      languages: Object.fromEntries(locales.map((item) => [item, `/${item}`])),
    },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: candidate } = await params;
  if (!isLocale(candidate)) notFound();
  const locale: Locale = candidate;
  const dict = getDictionary(locale);

  const steps = [
    [dict.stepRead, dict.stepReadBody],
    [dict.stepCount, dict.stepCountBody],
    [dict.stepJoin, dict.stepJoinBody],
  ];

  return (
    <>
      <section className="home-hero">
        <div className="shell hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">{dict.heroEyebrow}</p>
            <h1 className="display-title">{dict.heroTitle}</h1>
            <p className="lede">{dict.heroBody}</p>
            <div className="hero-actions">
              <Link className="button button-primary" href={`/${locale}/durood/durood-ibrahim`}>
                <span>{dict.beginReciting}</span>
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <Link className="text-link" href={`/${locale}/durood`}>
                {dict.exploreDurood}
              </Link>
            </div>
          </div>
          <div className="hero-signature">
            <MisbahaHalo>
              <Link
                className="halo-action"
                href={`/${locale}/durood/durood-ibrahim`}
              >
                <span className="halo-arabic" lang="ar">
                  ﷺ
                </span>
                <strong>{dict.beginReciting}</strong>
                <small>{dict.counterHint}</small>
              </Link>
            </MisbahaHalo>
          </div>
        </div>
        <div className="shell">
          <LivePulse dict={dict} locale={locale} />
        </div>
      </section>

      <section className="section practice-section">
        <div className="shell quiet-grid">
          <div className="quiet-intro">
            <p className="eyebrow">{dict.quietEyebrow}</p>
            <h2 className="page-title">{dict.quietTitle}</h2>
            <p className="lede">{dict.quietBody}</p>
          </div>
          <ol className="practice-steps">
            {steps.map(([title, body], index) => (
              <li key={title}>
                <span className="step-index utility">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section-tight goal-section">
        <GlobalGoal dict={dict} locale={locale} />
      </section>

      <section className="section language-area">
        <div className="shell language-section">
          <div className="language-symbol" aria-hidden="true">
            <Languages size={44} strokeWidth={1.35} />
          </div>
          <div>
            <p className="eyebrow">{dict.communityTitle}</p>
            <h2 className="page-title">{dict.communityTitle}</h2>
            <p className="lede">{dict.communityBody}</p>
          </div>
          <div className="locale-cards">
            {locales.map((item) => (
              <Link href={`/${item}`} hrefLang={item} key={item} lang={item}>
                <span>{localeNames[item]}</span>
                {item === locale ? (
                  <CircleCheck aria-label="Current language" size={18} />
                ) : (
                  <ArrowRight aria-hidden="true" size={18} />
                )}
              </Link>
            ))}
          </div>
          <div className="privacy-note">
            <ShieldCheck aria-hidden="true" size={20} />
            <span>{dict.stepJoinBody}</span>
          </div>
        </div>
      </section>
    </>
  );
}
