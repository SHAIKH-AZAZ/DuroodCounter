import type { CSSProperties, ReactNode } from "react";

export function MisbahaHalo({
  children,
  compact = false,
  progress,
}: {
  children: ReactNode;
  compact?: boolean;
  /** 0–1. When supplied the outer ring becomes a saffron progress arc. */
  progress?: number;
}) {
  const ringed = typeof progress === "number";
  const clamped = ringed ? Math.min(1, Math.max(0, progress)) : 0;

  return (
    <div
      className={`misbaha ${compact ? "misbaha-compact" : ""}`}
      data-ring={ringed ? "" : undefined}
      style={
        ringed
          ? ({
              "--ring-progress": `${(clamped * 100).toFixed(1)}%`,
            } as CSSProperties)
          : undefined
      }
    >
      <div className="bead-ring" aria-hidden="true">
        {Array.from({ length: 33 }, (_, index) => (
          <span key={index} style={{ "--bead-index": index } as CSSProperties} />
        ))}
      </div>
      <div className="misbaha-center">{children}</div>
    </div>
  );
}
