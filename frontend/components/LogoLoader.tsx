"use client";

// Novelovia loading rule (2026-12-16, one language):
//   full-area / route load  -> PageLoader (static Velo + label)
//   in-panel / list load    -> skeleton rows shaped like the
//                              content (SkeletonLines here, or
//                              LoadingState in UiPrimitives) with
//                              an sr-only status label
//   button/link pending     -> .aks-spinner beside its label
// Never a bare "Memuat…" line, never a lone full-screen spinner,
// no animated mascots (Maulana). The still lazy-loads from
// lib/mascotFrames/.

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
      <span className="sr-only">{text}</span>
      <div aria-hidden="true" className="space-y-2.5">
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
