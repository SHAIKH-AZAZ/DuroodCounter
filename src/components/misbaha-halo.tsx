import type { CSSProperties, ReactNode } from "react";

export function MisbahaHalo({
  children,
  compact = false,
}: {
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`misbaha ${compact ? "misbaha-compact" : ""}`}>
      <div className="bead-ring" aria-hidden="true">
        {Array.from({ length: 33 }, (_, index) => (
          <span
            key={index}
            style={{ "--bead-index": index } as CSSProperties}
          />
        ))}
      </div>
      <div className="misbaha-center">{children}</div>
    </div>
  );
}
