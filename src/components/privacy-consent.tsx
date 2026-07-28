"use client";

import { ShieldCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import type { Dictionary } from "@/i18n";

const key = "gdn_analytics_consent";
type Preference = "granted" | "denied";
const consentEvent = "gdn-consent-change";

function readPreference(): Preference | null {
  const saved = localStorage.getItem(key);
  return saved === "granted" || saved === "denied" ? saved : null;
}

function subscribe(onChange: () => void) {
  const listener = () => onChange();
  window.addEventListener("storage", listener);
  window.addEventListener(consentEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(consentEvent, listener);
  };
}

function usePreference() {
  return useSyncExternalStore<Preference | null | undefined>(
    subscribe,
    readPreference,
    () => null,
  );
}

function storePreference(value: Preference) {
  localStorage.setItem(key, value);
  document.cookie = `${key}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.dispatchEvent(new Event(consentEvent));
}

export function PrivacyConsent({ dict }: { dict: Dictionary }) {
  const preference = usePreference();

  if (preference !== null) return null;

  function choose(value: Preference) {
    storePreference(value);
  }

  return (
    <aside className="consent-banner surface" aria-labelledby="consent-title">
      <ShieldCheck aria-hidden="true" size={22} />
      <div>
        <strong id="consent-title">{dict.consentTitle}</strong>
        <p>{dict.consentBody}</p>
      </div>
      <div className="consent-actions">
        <button
          className="button button-primary"
          onClick={() => choose("granted")}
          type="button"
        >
          {dict.allowAnalytics}
        </button>
        <button
          aria-label={dict.essentialOnly}
          className="button button-quiet"
          onClick={() => choose("denied")}
          type="button"
        >
          <X aria-hidden="true" size={15} />
          {dict.essentialOnly}
        </button>
      </div>
    </aside>
  );
}

export function ConsentSettings({ dict }: { dict: Dictionary }) {
  const preference = usePreference();

  function deny() {
    storePreference("denied");
  }

  function allow() {
    storePreference("granted");
  }

  return (
    <div className="consent-setting">
      <div>
        <strong>{dict.consentSetting}</strong>
        <p>
          {preference === "granted" ? dict.consentGranted : dict.consentDenied}
        </p>
      </div>
      {preference === "granted" ? (
        <button className="button button-quiet" onClick={deny} type="button">
          {dict.revokeConsent}
        </button>
      ) : (
        <button className="button button-quiet" onClick={allow} type="button">
          {dict.allowAnalytics}
        </button>
      )}
    </div>
  );
}
