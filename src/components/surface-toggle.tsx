"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

import type { Dictionary } from "@/i18n";

export type Surface = "daylight" | "night";

const STORAGE_KEY = "gd-surface";
const EVENT = "gd-surface-change";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readSurface(): Surface {
  return document.documentElement.dataset.surface === "night"
    ? "night"
    : "daylight";
}

function writeSurface(surface: Surface) {
  document.documentElement.dataset.surface = surface;
  try {
    window.localStorage.setItem(STORAGE_KEY, surface);
  } catch {
    // Storage can be blocked in private modes; the switch still applies to the
    // current page view.
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Switches between the two directions in the redesign: "daylight"
 * (frames 1a / 2a) and "night" (frame 1b — dark hero and reciting room).
 *
 * The document element is the source of truth so the inline SurfaceScript can
 * restore the choice before first paint without a hydration mismatch.
 */
export function SurfaceToggle({ dict }: { dict: Dictionary }) {
  const surface = useSyncExternalStore(
    subscribe,
    readSurface,
    () => "daylight" as Surface,
  );
  const night = surface === "night";
  const label = night ? dict.surfaceDaylight : dict.surfaceNight;

  return (
    <button
      aria-label={label}
      aria-pressed={night}
      className="surface-toggle"
      onClick={() => writeSurface(night ? "daylight" : "night")}
      title={label}
      type="button"
    >
      {night ? (
        <Sun aria-hidden="true" size={16} />
      ) : (
        <Moon aria-hidden="true" size={16} />
      )}
    </button>
  );
}

/**
 * Restores the stored surface before first paint so the header and hero never
 * flash the wrong palette.
 */
export function SurfaceScript() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html:
          "try{var s=localStorage.getItem('gd-surface');document.documentElement.dataset.surface=s==='night'?'night':'daylight'}catch(e){document.documentElement.dataset.surface='daylight'}",
      }}
    />
  );
}
