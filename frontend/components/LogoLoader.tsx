"use client";

// Novelovia loading animation (Maulana, 2026-12-13): the chubby anime
// mascot sitting cross-legged reading a big ice-blue book — frame-by-
// frame poses (reading -> blink -> reading -> page turn), twinkling
// sparkles, and loading dots. Poses are embedded base64 webp frames
// (lib/mascotFrames/, covers.ts pattern) because binary files cannot
// travel through the GitHub snapshot push; they lazy-load per variant.
// prefers-reduced-motion stills everything.

import { MascotAnimation } from "@/components/MascotAnimation";
import { useI18n } from "@/lib/i18n";

export function LogoLoader({
  className = "h-36 w-36",
  label,
}: {
  className?: string;
  label?: string;
}) {
  const { t } = useI18n();
  const text = label ?? t.mpLoading.replace(/…|\.\.\./g, "");
  return (
    <span
      role="status"
      aria-label={label ?? t.mpLoading}
      className="inline-flex flex-col items-center gap-2"
    >
      <span className="relative inline-block">
        {/* Twinkling sparkles around the mascot */}
        <span aria-hidden="true" className="aks-mascot-sparkle left-[6%] top-[10%]">
          ✦
        </span>
        <span
          aria-hidden="true"
          className="aks-mascot-sparkle aks-mascot-sparkle-late right-[4%] top-[22%]"
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          className="aks-mascot-sparkle aks-mascot-sparkle-later left-[14%] top-[38%]"
        >
          ✧
        </span>
        <MascotAnimation variant="reading" className={className} />
      </span>
      {label !== "" && (
        <span className="flex items-baseline gap-1 text-sm font-bold text-ink/60 dark:text-white/60">
          {text}
          <span aria-hidden="true" className="flex gap-0.5">
            <span className="aks-loading-dot" />
            <span className="aks-loading-dot aks-loading-dot-late" />
            <span className="aks-loading-dot aks-loading-dot-later" />
          </span>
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
