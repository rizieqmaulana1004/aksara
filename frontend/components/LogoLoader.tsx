"use client";

// Novelovia loading states — one consistent vocabulary everywhere:
// full-area loads show the STATIC Velo reading still + label;
// in-panel/list loads show skeleton bars + the same label style.
// No animation, sparkles, or bouncing dots (Maulana: no animated
// mascots). The still lazy-loads from lib/mascotFrames/.
// Never render a bare "Memuat…" text on its own.

import { MascotStill } from "@/components/MascotAnimation";
import { useI18n } from "@/lib/i18n";

export function LogoLoader({
  className = "h-36 w-36",
  label,
}: {
  className?: string;
  label?: string;
}) {
  const { t } = useI18n();
  // Callers pass dict strings that already end in "…" — strip it so
  // the rendered label never doubles up ("Memuat editor……").
  const text = (label ?? t.mpLoading).replace(/…|\.\.\./g, "");
  return (
    <span
      role="status"
      aria-label={label ?? t.mpLoading}
      className="inline-flex flex-col items-center gap-2"
    >
      <MascotStill variant="reading" className={className} />
      {label !== "" && (
        <span className="text-sm font-semibold text-ink/60 dark:text-white/60">
          {text}…
        </span>
      )}
    </span>
  );
}

/** Full-area centered loader for route/data loading states. */
export function PageLoader({ label }: { label?: string }) {
  return (
    <div className="flex min-h-[40dvh] items-center justify-center py-16" aria-busy="true">
      <LogoLoader label={label} />
    </div>
  );
}

const SKELETON_WIDTHS = ["w-2/5", "w-3/5", "w-1/2", "w-2/3"];

/**
 * In-panel loading state: label + skeleton bars in the same style
 * as StudioUi's LoadingCards, for panels/forms too small for Velo.
 */
export function SkeletonLines({
  label,
  lines = 3,
  className = "",
}: {
  label?: string;
  lines?: number;
  className?: string;
}) {
  const { t } = useI18n();
  const text = label ?? t.mpLoading;
  return (
    <div role="status" aria-label={text} aria-busy="true" className={className}>
      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">{text}</p>
      <div aria-hidden="true" className="mt-3 space-y-2.5">
        {Array.from({ length: lines }, (_, i) => (
          <div
            key={i}
            className={`aks-skeleton h-3.5 ${SKELETON_WIDTHS[i % SKELETON_WIDTHS.length]}`}
          />
        ))}
      </div>
    </div>
  );
}
