"use client";

import { useMutation } from "@tanstack/react-query";
import { Cloud, CloudOff, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Dictionary, Locale } from "@/i18n";

import { FLUSH_AFTER_TAPS, takeBatch } from "./counter-batch";
import {
  recoverStaleCounterSession,
  type StoredCounterState,
} from "./counter-session";
import { MisbahaHalo } from "./misbaha-halo";

/** Recitations in one sitting before the progress ring completes a full turn. */
const SITTING_TARGET = 100;

type SessionResponse = {
  counterSessionId: string;
  nextSequence: number;
  csrfToken: string;
};

type RecitationResponse = {
  accepted?: string;
  duplicate?: boolean;
  nextSequence?: number;
};

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly nextSequence?: number,
  ) {
    super(message);
  }
}

function cookie(name: string) {
  return decodeURIComponent(
    document.cookie
      .split("; ")
      .find((item) => item.startsWith(`${name}=`))
      ?.split("=")
      .slice(1)
      .join("=") ?? "",
  );
}

function currentCsrf() {
  return cookie("csrf_token") || cookie("durood_csrf");
}

async function postJson<T>(
  url: string,
  body?: unknown,
  csrfToken?: string,
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (csrfToken) headers["x-csrf-token"] = csrfToken;
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => ({}))) as {
    detail?: string;
    title?: string;
    nextSequence?: number;
  };
  if (!response.ok) {
    throw new ApiError(
      data.detail ?? data.title ?? "Request failed",
      response.status,
      data.nextSequence,
    );
  }
  return data as T;
}

export function ReaderCounter({
  duroodId,
  locale,
  dict,
}: {
  duroodId: string;
  locale: Locale;
  dict: Dictionary;
}) {
  const storageKey = `durood-counter:${duroodId}`;
  const [sitting, setSitting] = useState(0);
  const [pending, setPending] = useState(0);
  const [syncError, setSyncError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const pendingRef = useRef(0);
  const sittingRef = useRef(0);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const csrfRef = useRef<string | undefined>(undefined);
  const sequenceRef = useRef(1);
  const sendingRef = useRef(false);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { mutateAsync: createSession } = useMutation({
    mutationFn: (csrfToken?: string) =>
      postJson<SessionResponse>(
        "/api/v1/counter-sessions",
        undefined,
        csrfToken,
      ),
  });
  const { mutateAsync: sendRecitation } = useMutation({
    mutationFn: ({
      csrfToken,
      ...body
    }: {
      counterSessionId: string;
      sequence: number;
      amount: number;
      duroodId: string;
      csrfToken: string;
    }) => postJson<RecitationResponse>("/api/v1/recitations", body, csrfToken),
  });

  const persist = useCallback(() => {
    const value: StoredCounterState = {
      pending: pendingRef.current,
      sitting: sittingRef.current,
      sessionId: sessionIdRef.current,
      csrfToken: csrfRef.current,
      sequence: sequenceRef.current,
    };
    sessionStorage.setItem(storageKey, JSON.stringify(value));
  }, [storageKey]);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (!stored) return;
      const value = JSON.parse(stored) as Partial<StoredCounterState>;
      const restoredPending = Math.max(0, Number(value.pending) || 0);
      const restoredSitting = Math.max(restoredPending, Number(value.sitting) || 0);
      pendingRef.current = restoredPending;
      sittingRef.current = restoredSitting;
      sessionIdRef.current = value.sessionId;
      csrfRef.current = value.csrfToken;
      sequenceRef.current = Math.max(1, Number(value.sequence) || 1);
      queueMicrotask(() => {
        setPending(restoredPending);
        setSitting(restoredSitting);
      });
    } catch {
      sessionStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  const flush = useCallback(async (recoveredOnce = false) => {
    if (sendingRef.current || pendingRef.current < 1) return;
    sendingRef.current = true;
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = undefined;
    setSyncError("");
    let amount = 0;
    let failed = false;
    let retryWithNewSession = false;

    try {
      if (!sessionIdRef.current) {
        const session = await createSession(currentCsrf() || undefined);
        sessionIdRef.current = session.counterSessionId;
        csrfRef.current = session.csrfToken || currentCsrf();
        sequenceRef.current = Math.max(1, session.nextSequence);
      }

      const batch = takeBatch(pendingRef.current);
      amount = batch.amount;
      pendingRef.current = batch.remaining;
      setPending(batch.remaining);
      persist();

      const result = await sendRecitation({
        counterSessionId: sessionIdRef.current,
        sequence: sequenceRef.current,
        amount,
        duroodId,
        csrfToken: csrfRef.current || currentCsrf(),
      });
      sequenceRef.current = result.nextSequence ?? sequenceRef.current + 1;
      persist();
    } catch (error) {
      const restoredPending = pendingRef.current + amount;
      const recovered =
        !recoveredOnce && error instanceof ApiError
          ? recoverStaleCounterSession(
              {
                pending: restoredPending,
                sitting: sittingRef.current,
                sessionId: sessionIdRef.current,
                csrfToken: csrfRef.current,
                sequence: sequenceRef.current,
              },
              error,
            )
          : null;

      if (recovered) {
        pendingRef.current = recovered.pending;
        sessionIdRef.current = recovered.sessionId;
        csrfRef.current = recovered.csrfToken;
        sequenceRef.current = recovered.sequence;
        setPending(recovered.pending);
        persist();
        retryWithNewSession = true;
      } else {
        failed = true;
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = undefined;
        if (
          error instanceof ApiError &&
          error.status === 409 &&
          error.nextSequence
        ) {
          sequenceRef.current = error.nextSequence;
        }
        pendingRef.current = restoredPending;
        setPending(restoredPending);
        persist();
        setSyncError(error instanceof Error ? error.message : dict.syncError);
      }
    } finally {
      sendingRef.current = false;
      if (retryWithNewSession) {
        queueMicrotask(() => void flush(true));
      } else if (!failed && pendingRef.current >= FLUSH_AFTER_TAPS) {
        queueMicrotask(() => void flush());
      } else if (!failed && pendingRef.current > 0 && !flushTimerRef.current) {
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = undefined;
          void flush();
        }, 2_000);
      }
    }
  }, [createSession, dict.syncError, duroodId, persist, sendRecitation]);

  const scheduleFlush = useCallback(() => {
    if (flushTimerRef.current) return;
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = undefined;
      void flush();
    }, 2_000);
  }, [flush]);

  useEffect(() => {
    if (pending > 0 && !syncError) scheduleFlush();
  }, [pending, scheduleFlush, syncError]);

  function countOne() {
    pendingRef.current += 1;
    sittingRef.current += 1;
    setPending(pendingRef.current);
    setSitting(sittingRef.current);
    setSyncError("");
    persist();

    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    announceTimerRef.current = setTimeout(() => {
      setAnnouncement(`${dict.counterLabel}: ${sittingRef.current}`);
    }, 900);

    if (pendingRef.current >= FLUSH_AFTER_TAPS) {
      void flush();
    } else {
      scheduleFlush();
    }
  }

  useEffect(
    () => () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    },
    [],
  );

  return (
    <section className="reader-counter" aria-labelledby="counter-title">
      <div className="counter-copy">
        <p className="eyebrow">{dict.counterHint}</p>
        <h2 id="counter-title">{dict.counterLabel}</h2>
      </div>

      <MisbahaHalo compact progress={(sitting % SITTING_TARGET) / SITTING_TARGET}>
        <button className="count-button" type="button" onClick={countOne}>
          <span aria-hidden="true">
            {new Intl.NumberFormat(locale).format(sitting)}
          </span>
          <strong>{dict.tapToCount}</strong>
          <small>{dict.counterHint}</small>
        </button>
      </MisbahaHalo>

      <p className="utility sitting-progress">
        {new Intl.NumberFormat(locale).format(sitting)} /{" "}
        {new Intl.NumberFormat(locale).format(SITTING_TARGET)}
      </p>

      <div className="counter-tally">
        <div className="sync-status" aria-live="polite">
          {syncError ? (
            <>
              <CloudOff aria-hidden="true" size={16} />
              <span>{dict.syncError}</span>
            </>
          ) : pending > 0 ? (
            <>
              <Cloud aria-hidden="true" size={16} />
              <span className="utility">
                {pending} {dict.pendingSync}
              </span>
            </>
          ) : (
            <>
              <Cloud aria-hidden="true" size={16} />
              <span>{dict.synced}</span>
            </>
          )}
        </div>
        {pending > 0 && <p className="leave-hint">{dict.leaveHint}</p>}
      </div>

      {syncError && (
        <button className="button button-quiet retry-button" type="button" onClick={() => void flush()}>
          <RotateCcw aria-hidden="true" size={15} />
          {dict.retrySync}
        </button>
      )}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
