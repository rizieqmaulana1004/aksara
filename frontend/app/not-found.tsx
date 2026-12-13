"use client";

// Branded, bilingual 404 (Next's default is English-only and unstyled
// inside the shell). Rendered within the root layout/app shell.

import Link from "next/link";
import { MascotStill } from "@/components/MascotAnimation";
import { useI18n } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="aks-card mx-auto my-16 max-w-lg px-6 py-14 text-center">
      <MascotStill variant="bookshelf" className="h-36 w-36" />
      <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white">
        {t.pageNotFoundTitle}
      </h1>
      <p className="mx-auto mt-2 max-w-sm font-semibold text-ink/65 dark:text-white/65">
        {t.pageNotFoundBody}
      </p>
      <Link href="/" className="aks-btn-primary mt-7">
        {t.backHome}
      </Link>
    </div>
  );
}
