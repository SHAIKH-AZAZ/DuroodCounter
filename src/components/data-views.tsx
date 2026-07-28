"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock3,
  Globe2,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import type { Dictionary, Locale } from "@/i18n";
import { duroods } from "@/i18n/duroods";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function fetchJson(path: string) {
  const response = await fetch(path, {
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as JsonObject;
    throw new Error(
      typeof problem.detail === "string" ? problem.detail : "Data unavailable",
    );
  }
  return response.json() as Promise<unknown>;
}

function rowsFrom(value: unknown) {
  if (Array.isArray(value)) return value.filter(isObject);
  if (!isObject(value)) return [];
  for (const key of ["items", "entries", "duroods", "leaderboard", "data"]) {
    if (Array.isArray(value[key])) return value[key].filter(isObject);
  }
  return [];
}

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function count(value: unknown, locale: Locale) {
  if (typeof value !== "string" && typeof value !== "number") return "—";
  try {
    return new Intl.NumberFormat(locale).format(BigInt(value));
  } catch {
    return String(value);
  }
}

function apiDuroodTitle(item: JsonObject, locale: Locale) {
  if (typeof item.title === "string") return item.title;
  if (isObject(item.title) && typeof item.title[locale] === "string") {
    return item.title[locale] as string;
  }
  if (Array.isArray(item.translations)) {
    const translation = item.translations.find(
      (candidate) =>
        isObject(candidate) &&
        text(candidate.locale).toLowerCase() === locale,
    );
    if (isObject(translation)) {
      return text(translation.title, text(translation.name));
    }
  }
  return text(item.name, "Durood");
}

type LibraryFilter = "all" | "short" | "prayer" | "audio";

export function LibraryView({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const { data, isPending } = useQuery({
    queryKey: ["duroods", locale],
    queryFn: () => fetchJson(`/api/v1/duroods?locale=${locale}`),
  });
  const published = rowsFrom(data);

  const cards = useMemo(() => {
    const apiCards = published.map((item) => ({
      id: text(item.id, text(item.slug)),
      slug: text(item.slug, text(item.id)),
      title: apiDuroodTitle(item, locale),
      summary: text(item.summary, text(item.description)),
      minutes: Number(item.minutes) || 2,
      preview: false,
      audio: Boolean(text(item.audioUrl)),
    }));
    const previewCards = duroods.map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title[locale],
      summary: item.summary[locale],
      minutes: item.minutes,
      preview: true,
      audio: Boolean(item.audioUrl),
    }));
    const source = apiCards.length ? apiCards : previewCards;
    const normalized = query.trim().toLocaleLowerCase(locale);
    const searched = normalized
      ? source.filter(
          (item) =>
            item.title.toLocaleLowerCase(locale).includes(normalized) ||
            item.summary.toLocaleLowerCase(locale).includes(normalized),
        )
      : source;

    if (filter === "short") return searched.filter((item) => item.minutes <= 2);
    if (filter === "audio") return searched.filter((item) => item.audio);
    if (filter === "prayer") {
      return searched.filter((item) =>
        `${item.title} ${item.summary}`
          .toLocaleLowerCase(locale)
          .includes("prayer"),
      );
    }
    return searched;
  }, [filter, locale, published, query]);

  const filters: Array<[LibraryFilter, string]> = [
    ["all", dict.filterAll],
    ["short", dict.filterShort],
    ["prayer", dict.filterInPrayer],
    ["audio", dict.filterWithAudio],
  ];

  return (
    <div className="library-view">
      <label className="library-search">
        <Search aria-hidden="true" size={19} />
        <span className="sr-only">{dict.searchLibrary}</span>
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder={dict.searchLibrary}
          type="search"
          value={query}
        />
      </label>

      <div className="library-chips" role="group" aria-label={dict.libraryTitle}>
        {filters.map(([value, label]) => (
          <button
            aria-pressed={filter === value}
            key={value}
            onClick={() => setFilter(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {!isPending && published.length === 0 && (
        <div className="preview-notice">
          <Sparkles aria-hidden="true" size={18} />
          <span>
            Approved content will appear here when published. The cards below are
            clearly marked interface previews and require human review.
          </span>
        </div>
      )}

      <div className="library-grid" aria-busy={isPending}>
        {isPending
          ? Array.from({ length: 2 }, (_, index) => (
              <div className="durood-card surface skeleton" key={index} />
            ))
          : cards.map((item) => (
              <article className="durood-card surface" key={item.id}>
                <div className="durood-card-top">
                  <span className={item.preview ? "status-preview" : "status-published"}>
                    {item.preview ? "Preview · review required" : "Published"}
                  </span>
                  <span className="utility read-duration">
                    <Clock3 aria-hidden="true" size={14} />
                    {item.minutes} {dict.readTime}
                  </span>
                </div>
                <div className="card-glyph" aria-hidden="true">
                  ﷺ
                </div>
                <h2>{item.title}</h2>
                <p>{item.summary || dict.libraryBody}</p>
                <Link
                  className="card-link"
                  href={`/${locale}/durood/${item.slug}`}
                >
                  {dict.readAndCount}
                  <ArrowRight aria-hidden="true" size={16} />
                </Link>
              </article>
            ))}
      </div>

      {!isPending && cards.length === 0 && (
        <div className="empty-state">
          <BookOpen aria-hidden="true" size={25} />
          <p>No matching recitation. Try a shorter search.</p>
        </div>
      )}
    </div>
  );
}

type Period = "day" | "week" | "month" | "season" | "lifetime";

export function LeaderboardView({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const [period, setPeriod] = useState<Period>("day");
  const { data, isPending } = useQuery({
    queryKey: ["leaderboard", period],
    queryFn: () => fetchJson(`/api/v1/leaderboard?period=${period}`),
  });
  const entries = rowsFrom(data);
  const periods: Array<[Period, string]> = [
    ["day", dict.day],
    ["week", dict.week],
    ["month", dict.month],
    ["season", dict.season],
    ["lifetime", dict.lifetime],
  ];

  return (
    <div className="ranking-view surface">
      <div className="period-tabs" aria-label="Leaderboard period">
        {periods.map(([value, label]) => (
          <button
            aria-pressed={period === value}
            key={value}
            onClick={() => setPeriod(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {isPending ? (
        <div className="table-loading" aria-label="Loading rankings" />
      ) : entries.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{dict.rank}</th>
                <th>{dict.reciter}</th>
                <th>{dict.country}</th>
                <th>{dict.recitations}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, index) => {
                const user = isObject(entry.user) ? entry.user : entry;
                return (
                  <tr key={text(entry.id, `${index}`)}>
                    <td className="rank-number utility">
                      {text(entry.rank, String(index + 1))}
                    </td>
                    <td>
                      <span className="avatar" aria-hidden="true">
                        {text(user.displayName, text(user.name, "A")).slice(0, 1)}
                      </span>
                      {text(user.displayName, text(user.name, "Anonymous"))}
                    </td>
                    <td>{text(user.country, "—")}</td>
                    <td className="utility">
                      {count(entry.count ?? entry.total ?? entry.score, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="ranking-note">
            <ShieldCheck aria-hidden="true" size={16} />
            <span>{dict.rankingsNote}</span>
          </p>
        </div>
      ) : (
        <div className="empty-state ranking-empty">
          <Trophy aria-hidden="true" size={27} />
          <p>{dict.leaderboardEmpty}</p>
        </div>
      )}
    </div>
  );
}

export function StatisticsView({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const { data, isPending } = useQuery({
    queryKey: ["statistics"],
    queryFn: () => fetchJson("/api/v1/statistics"),
    refetchInterval: 15_000,
  });
  const stats = isObject(data) ? data : {};
  const global = isObject(stats.global) ? stats.global : stats;

  // Optional 14-day strip: rendered only when the API supplies a daily series.
  const daily = (() => {
    const source = stats.daily ?? stats.last14Days ?? global.daily;
    if (!Array.isArray(source)) return [];
    const points = source
      .slice(-14)
      .map((entry) => {
        const raw = isObject(entry)
          ? (entry.count ?? entry.total ?? entry.value)
          : entry;
        const numeric = Number(raw);
        return Number.isFinite(numeric) ? numeric : 0;
      });
    const peak = Math.max(...points, 1);
    return points.map((value) => Math.max(2, Math.round((value / peak) * 100)));
  })();

  const values = [
    {
      label: dict.globalToday,
      value: global.today ?? stats.today,
      icon: BarChart3,
    },
    {
      label: dict.globalLifetime,
      value: global.lifetime ?? stats.lifetime,
      icon: Globe2,
    },
    {
      label: dict.activeToday,
      value: stats.activeToday ?? stats.activeUsers,
      icon: UsersRound,
    },
    {
      label: dict.countries,
      value: stats.countries ?? stats.countryCount,
      icon: Globe2,
    },
  ];

  return (
    <>
      <div className="statistics-grid" aria-busy={isPending}>
        {values.map(({ label, value, icon: Icon }) => (
          <article className="stat-card surface" key={label}>
            <Icon aria-hidden="true" size={21} />
            <strong className="utility">
              {isPending ? "…" : count(value, locale)}
            </strong>
            <span>{label}</span>
          </article>
        ))}
      </div>
      {daily.length > 0 && (
        <section className="stat-bars surface">
          <header>
            <span>{dict.lastFourteenDays}</span>
            <span>{dict.dayBoundaries}</span>
          </header>
          <div className="bars" aria-hidden="true">
            {daily.map((height, index) => (
              <span key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
        </section>
      )}
      {!isPending && !Object.keys(stats).length && (
        <div className="empty-state">
          <BarChart3 aria-hidden="true" size={27} />
          <p>{dict.statisticsEmpty}</p>
        </div>
      )}
    </>
  );
}

export function DashboardView({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["me"],
    queryFn: () => fetchJson("/api/v1/me"),
  });
  const me = isObject(data) ? data : {};
  const personal = isObject(me.personal) ? me.personal : me;
  const totals = [
    [dict.today, personal.today],
    [dict.thisWeek, personal.week],
    [dict.thisMonth, personal.month],
    [dict.personalLifetime, personal.lifetime],
  ];

  if (isError) {
    return (
      <div className="member-signin surface">
        <h2>{dict.authWelcome}</h2>
        <p>{dict.profileEmpty}</p>
        <Link className="button button-primary" href={`/${locale}/login`}>
          {dict.login}
        </Link>
      </div>
    );
  }

  return (
    <div className="dashboard-grid">
      <section className="personal-totals">
        {totals.map(([label, value]) => (
          <article className="surface" key={String(label)}>
            <span>{String(label)}</span>
            <strong className="utility">
              {isPending ? "…" : count(value, locale)}
            </strong>
          </article>
        ))}
      </section>
      <section className="activity-panel surface">
        <div className="panel-heading">
          <h2>{dict.recentActivity}</h2>
          <Link href={`/${locale}/durood`}>{dict.startReading}</Link>
        </div>
        <div className="empty-state">
          <BookOpen aria-hidden="true" size={25} />
          <p>{dict.noActivity}</p>
        </div>
      </section>
    </div>
  );
}
