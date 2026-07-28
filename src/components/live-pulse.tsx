"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe2, Radio, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";

import type { Dictionary, Locale } from "@/i18n";

import {
  fetchPublicSnapshot,
  mergeRealtimeMessage,
  PUBLIC_SNAPSHOT_QUERY_KEY,
  reconnectDelay,
  type PublicSnapshot,
} from "./public-snapshot";

const websocketEnabled =
  process.env.NEXT_PUBLIC_REALTIME_ENABLED === "true";

function formatCount(value: unknown, locale: Locale) {
  if (typeof value !== "string" && typeof value !== "number") return "—";
  try {
    return new Intl.NumberFormat(locale).format(BigInt(value));
  } catch {
    return String(value);
  }
}

export function LivePulse({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const queryClient = useQueryClient();
  const [socketOpen, setSocketOpen] = useState(false);
  const { data, dataUpdatedAt, isError } = useQuery<PublicSnapshot>({
    queryKey: PUBLIC_SNAPSHOT_QUERY_KEY,
    queryFn: fetchPublicSnapshot,
    refetchInterval: websocketEnabled && socketOpen ? false : 2_000,
  });

  useEffect(() => {
    if (!websocketEnabled) return;

    let stopped = false;
    let attempt = 0;
    let socket: WebSocket | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

    const clearHeartbeat = () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    };

    const connect = () => {
      if (stopped) return;

      const url = new URL("/api/v1/realtime", window.location.href);
      url.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (stopped) {
          socket?.close();
          return;
        }

        attempt = 0;
        setSocketOpen(true);
        void queryClient
          .fetchQuery({
            queryKey: PUBLIC_SNAPSHOT_QUERY_KEY,
            queryFn: fetchPublicSnapshot,
            staleTime: 0,
          })
          .catch(() => undefined);
        heartbeatTimer = setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "heartbeat" }));
          }
        }, 20_000);
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const message = JSON.parse(event.data) as unknown;
          queryClient.setQueryData<PublicSnapshot>(
            PUBLIC_SNAPSHOT_QUERY_KEY,
            (current) => mergeRealtimeMessage(current, message),
          );
        } catch {
          // Ignore malformed frames; the next complete snapshot repairs state.
        }
      };

      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        clearHeartbeat();
        if (stopped) return;
        setSocketOpen(false);
        retryTimer = setTimeout(connect, reconnectDelay(attempt));
        attempt += 1;
      };
    };

    connect();
    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearHeartbeat();
      socket?.close();
    };
  }, [queryClient]);

  const updatedAt = data?.asOf
    ? new Date(data.asOf)
    : dataUpdatedAt
      ? new Date(dataUpdatedAt)
      : null;

  const metrics = [
    {
      label: dict.globalToday,
      value: data?.today,
      icon: Radio,
    },
    {
      label: dict.globalLifetime,
      value: data?.lifetime,
      icon: Globe2,
    },
    {
      label: dict.peopleNow,
      value: data?.presence,
      icon: UsersRound,
    },
  ];
  const unavailable = isError && !data;

  return (
    <section className="live-pulse" aria-label={dict.liveNow}>
      <div className="live-pulse-heading">
        <span className="live-dot" aria-hidden="true" />
        <strong>{dict.liveNow}</strong>
        <small aria-live="polite">
          {updatedAt
            ? `${dict.lastUpdated} ${new Intl.DateTimeFormat(locale, {
                hour: "2-digit",
                minute: "2-digit",
              }).format(updatedAt)}`
            : dict.connectionPending}
        </small>
      </div>
      <div className="live-metrics">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div className="live-metric" key={label}>
            <Icon aria-hidden="true" size={18} />
            <span>
              <strong className="stat-value utility">
                {unavailable ? "—" : formatCount(value, locale)}
              </strong>
              <small>{label}</small>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
