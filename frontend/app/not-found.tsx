"use client";

// Branded, bilingual 404 (Next's default is English-only and unstyled
// inside the shell). Rendered within the root layout/app shell. The
// status code itself is shown — a bare "not found" headline read
// like an empty state, not an error page.

import Link from "next/link";
import { MascotStill } from "@/components/MascotAnimation";
import { useI18n } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <MascotStill variant="bookshelf" className="h-36 w-36" />
      <p
        aria-hidden="true"
        className="mt-6 font-reader text-[64px] font-bold leading-none tracking-tight text-ice-deep dark:text-ice-bright"
      >
        404
      </p>
      <h1 className="aks-page-title mt-3">
        {t.pageNotFoundTitle}
      </h1>
      <p className="aks-page-sub mx-auto max-w-md">
        {t.pageNotFoundBody}
      </p>
      <Link href="/" className="aks-btn-primary mt-7">
        {t.backHome}
      </Link>
    </div>
  );
}
