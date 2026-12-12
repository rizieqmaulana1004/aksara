"use client";

// Add/remove-from-library toggle, shared by the quick-view modal and the
// novel detail page. Saved state comes from LibraryProvider (single
// cache); the button only flips after the API confirms, so a down API
// shows an error instead of fake saved state. Logged out it becomes a
// login link that returns to the current page.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";
import type { Novel } from "@/lib/mock";

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[18px] w-[18px] shrink-0"
    >
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z" />
    </svg>
  );
}

const baseClass =
  "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-5 font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60";

export function LibraryToggleButton({
  novel,
  className = "",
  onNavigate,
}: {
  novel: Novel;
  className?: string;
  /** Called when the logged-out login link is followed (e.g. close modal). */
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { isSaved, pending, toggle } = useLibrary();
  const pathname = usePathname();
  const [error, setError] = useState(false);

  if (!authLoading && !user) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(pathname)}`}
        onClick={onNavigate}
        className={`${baseClass} border border-ice-deep/25 bg-white text-navy shadow-card hover:border-ice hover:text-ice-deep dark:border-white/20 dark:bg-graphite-surface dark:text-white dark:hover:text-ice-bright ${className}`}
      >
        <BookmarkIcon filled={false} />
        {t.libraryLoginPrompt}
      </Link>
    );
  }

  const saved = isSaved(novel.slug);
  const busy = pending.has(novel.slug) || authLoading;

  async function onToggle() {
    setError(false);
    try {
      await toggle(novel);
    } catch {
      setError(true);
    }
  }

  return (
    <span className="inline-flex flex-col items-stretch gap-1.5">
      <button
        type="button"
        onClick={() => void onToggle()}
        disabled={busy}
        aria-pressed={saved}
        className={`${baseClass} ${
          saved
            ? "bg-ice text-navy-deeper shadow-accent hover:bg-ice-bright"
            : "border border-ice-deep/25 bg-white text-navy shadow-card hover:border-ice hover:text-ice-deep dark:border-white/20 dark:bg-graphite-surface dark:text-white dark:hover:text-ice-bright"
        } ${className}`}
      >
        <BookmarkIcon filled={saved} />
        {busy ? t.submitting : saved ? t.inLibrary : t.addToLibrary}
      </button>
      {error && (
        <span role="alert" className="text-center text-[13px] font-semibold text-red-600 dark:text-red-400">
          {t.libraryToggleError}
        </span>
      )}
    </span>
  );
}
