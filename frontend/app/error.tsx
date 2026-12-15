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
    <div className="mx-auto max-w-lg py-16 text-center">
      <MascotStill variant="bookshelf" className="h-36 w-36" />
      <h1 className="aks-page-title mt-5">
        {t.errorTitle}
      </h1>
      <p
        role="alert"
        className="aks-page-sub mx-auto max-w-md"
      >
        {t.errorBody}
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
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
