"use client";

// Branded, bilingual error boundary with retry (Next's default error
// screen is English-only). `reset` re-renders the failed segment.

import Link from "next/link";
import { MascotStill } from "@/components/MascotAnimation";
import { useI18n } from "@/lib/i18n";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="aks-card mx-auto my-16 max-w-lg px-6 py-14 text-center">
      <MascotStill variant="bookshelf" className="h-36 w-36" />
      <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white">
        {t.errorTitle}
      </h1>
      <p
        role="alert"
        className="mx-auto mt-2 max-w-sm font-semibold text-ink/65 dark:text-white/65"
      >
        {t.errorBody}
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="aks-btn-primary">
          {t.retry}
        </button>
        <Link href="/" className="aks-btn-secondary">
          {t.backHome}
        </Link>
      </div>
    </div>
  );
}
