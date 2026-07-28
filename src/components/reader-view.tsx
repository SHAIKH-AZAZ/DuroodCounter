"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Clock3,
  Headphones,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

import type { Dictionary, Locale } from "@/i18n";
import type { DuroodEntry } from "@/i18n/duroods";

import { MisbahaHalo } from "./misbaha-halo";
import { ReaderCounter } from "./reader-counter";

type JsonObject = Record<string, unknown>;

type ReaderContent = {
  id: string;
  title: string;
  summary: string;
  arabic: string;
  transliteration: string;
  meaning: string;
  minutes: number;
  published: boolean;
  audioUrl?: string;
};

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function apiContent(data: unknown, locale: Locale): ReaderContent | null {
  if (!isObject(data)) return null;
  const item = isObject(data.durood) ? data.durood : data;
  const translation = Array.isArray(item.translations)
    ? item.translations.find(
        (candidate) =>
          isObject(candidate) &&
          text(candidate.locale).toLowerCase() === locale,
      )
    : undefined;
  const localized = isObject(translation) ? translation : {};
  const title = text(localized.title, text(item.title, text(item.name)));
  const arabic = text(
    item.arabicText,
    text(item.arabic, text(localized.arabicText, text(localized.text))),
  );
  if (!title || !arabic) return null;

  return {
    id: text(item.id),
    title,
    summary: text(localized.summary, text(item.summary, text(item.description))),
    arabic,
    transliteration: text(
      localized.transliteration,
      text(item.transliteration),
    ),
    meaning: text(
      localized.meaning,
      text(localized.translation, text(item.meaning)),
    ),
    minutes: Number(item.minutes) || 2,
    published:
      item.published === true ||
      text(item.status).toUpperCase() === "PUBLISHED",
    audioUrl: text(item.audioUrl) || undefined,
  };
}

function previewContent(
  preview: DuroodEntry | null,
  locale: Locale,
): ReaderContent | null {
  if (!preview) return null;
  return {
    id: preview.id,
    title: preview.title[locale],
    summary: preview.summary[locale],
    arabic: preview.arabic,
    transliteration: preview.transliteration,
    meaning: preview.meaning[locale],
    minutes: preview.minutes,
    published: false,
    audioUrl: preview.audioUrl,
  };
}

async function getDurood(slug: string, locale: Locale) {
  const response = await fetch(`/api/v1/duroods/${encodeURIComponent(slug)}?locale=${locale}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error("Published content unavailable");
  return response.json() as Promise<unknown>;
}

export function ReaderView({
  slug,
  locale,
  dict,
  preview,
}: {
  slug: string;
  locale: Locale;
  dict: Dictionary;
  preview: DuroodEntry | null;
}) {
  const { data, isPending } = useQuery({
    queryKey: ["durood", slug, locale],
    queryFn: () => getDurood(slug, locale),
    retry: false,
  });
  const content = apiContent(data, locale) ?? previewContent(preview, locale);
  const isUuid = content
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        content.id,
      )
    : false;
  const countingAvailable = Boolean(content?.published && isUuid);

  if (isPending && !content) {
    return <div className="reader-loading" aria-label="Loading recitation" />;
  }

  if (!content) {
    return (
      <section className="section">
        <div className="shell empty-state">
          <ShieldAlert aria-hidden="true" size={26} />
          <p>That recitation is not published or available as a preview.</p>
          <Link className="button button-primary" href={`/${locale}/durood`}>
            {dict.libraryTitle}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="reader-head">
        <div className="shell">
          <Link className="back-link" href={`/${locale}/durood`}>
            <ArrowLeft aria-hidden="true" size={16} />
            {dict.libraryTitle}
          </Link>
          <div className="reader-heading-grid">
            <div>
              <p className="eyebrow">{dict.readerEyebrow}</p>
              <h1 className="page-title">{content.title}</h1>
              <p className="lede">{content.summary || dict.libraryBody}</p>
            </div>
            <div className={`content-status ${content.published ? "published" : ""}`}>
              {content.published ? (
                <ShieldCheck aria-hidden="true" size={18} />
              ) : (
                <ShieldAlert aria-hidden="true" size={18} />
              )}
              <span>{content.published ? "Published content" : dict.contentReview}</span>
              <small>
                {content.published
                  ? "Displayed from the live content API."
                  : "Interface preview only. Human religious review is required before publication."}
              </small>
            </div>
          </div>
        </div>
      </section>

      <section className="section-tight">
        <article className="shell reader-sheet">
          <div className="reader-meta utility">
            <span>
              <Clock3 aria-hidden="true" size={15} />
              {content.minutes} {dict.readTime}
            </span>
            <span>{content.published ? "Published" : "Preview · v0"}</span>
          </div>

          <p className="arabic-text" dir="rtl" lang="ar">
            {content.arabic}
          </p>

          <div className="reader-supporting">
            <section>
              <h2>{dict.transliteration}</h2>
              <p className="transliteration" lang="en">
                {content.transliteration || "—"}
              </p>
            </section>
            <section>
              <h2>{dict.meaning}</h2>
              <p>{content.meaning || "—"}</p>
            </section>
          </div>

          <section className="audio-panel" aria-labelledby="audio-title">
            <div>
              <Headphones aria-hidden="true" size={21} />
              <div>
                <h2 id="audio-title">{dict.audio}</h2>
                <p>{content.audioUrl ? content.title : dict.audioPending}</p>
              </div>
            </div>
            <audio
              aria-describedby="audio-note"
              controls
              data-empty={!content.audioUrl}
              preload="none"
            >
              {content.audioUrl && <source src={content.audioUrl} />}
            </audio>
            <span className="sr-only" id="audio-note">
              {content.audioUrl ? content.title : dict.audioPending}
            </span>
          </section>
        </article>
      </section>

      <section className="section-tight counter-section">
        <div className="shell">
          {countingAvailable ? (
            <ReaderCounter dict={dict} duroodId={content.id} locale={locale} />
          ) : (
            <div className="counter-unavailable">
              <div>
                <p className="eyebrow">{dict.counterHint}</p>
                <h2>{dict.counterLabel}</h2>
                <p>
                  Counting opens after this text is human-reviewed and published
                  with a valid content record.
                </p>
              </div>
              <MisbahaHalo compact>
                <button className="count-button" disabled type="button">
                  <span aria-hidden="true">+1</span>
                  <strong>{dict.tapToCount}</strong>
                  <small>{dict.contentReview}</small>
                </button>
              </MisbahaHalo>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
