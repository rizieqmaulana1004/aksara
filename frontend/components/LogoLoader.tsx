"use client";

// Novelovia loading state: STATIC Velo reading still + plain label.
// No animation, sparkles, or bouncing dots (Maulana: no animated
// mascots). The still lazy-loads from lib/mascotFrames/.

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
  const text = label ?? t.mpLoading.replace(/…|\.\.\./g, "");
  return (
    <span
      role="status"
      aria-label={label ?? t.mpLoading}
      className="inline-flex flex-col items-center gap-2"
    >
      <MascotStill variant="reading" className={className} />
      {label !== "" && (
        <span className="text-sm font-bold text-ink/60 dark:text-white/60">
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
