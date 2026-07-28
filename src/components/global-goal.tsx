"use client";

import { useQuery } from "@tanstack/react-query";

import type { Dictionary, Locale } from "@/i18n";

import {
  fetchPublicSnapshot,
  goalProgress,
  PUBLIC_SNAPSHOT_QUERY_KEY,
  type PublicSnapshot,
} from "./public-snapshot";

function format(value: string | undefined, locale: Locale) {
  if (!value) return "—";
  try {
    return new Intl.NumberFormat(locale).format(BigInt(value));
  } catch {
    return value;
  }
}

export function GlobalGoal({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const { data } = useQuery<PublicSnapshot>({
    queryKey: PUBLIC_SNAPSHOT_QUERY_KEY,
    queryFn: fetchPublicSnapshot,
    staleTime: 5_000,
  });
  const snapshot = data ?? {};
  const goal = snapshot.goal;
  const progress = goalProgress(snapshot);
  const percent =
    progress.percent === undefined
      ? "0%"
      : `${Math.round(progress.percent)}%`;

  return (
    <div className="shell goal-panel">
      <div>
        <p className="eyebrow">{dict.goalLabel}</p>
        <h2>{goal?.title ?? dict.goalTitle}</h2>
        <p>{goal ? dict.goalBody : "No shared goal has been published yet."}</p>
      </div>
      <div className="goal-meter" aria-label={dict.goalProgress}>
        <div className="goal-value utility">
          <span>{percent}</span>
          <small>{dict.goalProgress}</small>
        </div>
        <div className="meter-track">
          <span style={{ width: percent }} />
        </div>
        <p className="utility">
          {goal
            ? `${format(progress.current, locale)} / ${format(progress.target, locale)}`
            : "0 / —"}
        </p>
      </div>
    </div>
  );
}
