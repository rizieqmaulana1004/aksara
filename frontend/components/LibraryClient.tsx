"use client";

// /library (Maulana, 2026-12-13): saved books in the same simplified
// cover+title cards; clicking opens the quick-view modal (its library
// toggle removes the book and the grid updates via LibraryProvider).
// Each entry with progress shows "Bab X • Y%" + Lanjut Baca.

import Link from "next/link";
import { NovelCard } from "@/components/NovelQuickView";
import { useAuth } from "@/lib/auth";
import { formatChapterTitle } from "@/lib/formatChapter";
import { useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";

export function LibraryClient() {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { entries, loading, loadError, refresh } = useLibrary();

  return (
    <div className="pb-4 pt-8">
      <p className="aks-kicker">{t.navLibrary}</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white sm:text-4xl">
        {t.libraryTitle}
      </h1>
      <p className="mt-2 max-w-xl leading-relaxed text-ink/70 dark:text-white/70">
        {t.librarySubtitle}
      </p>

      {authLoading || (user && entries === null && loading) ? (
        <div aria-label={t.libraryLoading} className="mt-10">
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} aria-hidden="true">
                <div className="aks-skeleton aspect-[3/4] w-full" />
                <div className="aks-skeleton mt-3 h-4 w-3/4" />
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-white/60">
            {t.libraryLoading}
          </p>
        </div>
      ) : !user ? (
        <div className="aks-card mt-10 px-6 py-16 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ❦
          </p>
          <p className="mx-auto mt-3 max-w-md font-semibold text-ink/70 dark:text-white/70">
            {t.libraryLoginBody}
          </p>
          <Link href="/login?next=%2Flibrary" className="aks-btn-primary mt-6">
            {t.login}
          </Link>
        </div>
      ) : entries === null && loadError ? (
        <div className="aks-card mt-10 px-6 py-16 text-center">
          <p role="alert" className="mx-auto max-w-md font-semibold text-ink/80 dark:text-white/80">
            {t.libraryLoadError}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="aks-btn-primary mt-6"
          >
            {t.retry}
          </button>
        </div>
      ) : entries !== null && entries.length === 0 ? (
        <div className="aks-card mt-10 px-6 py-16 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ❦
          </p>
          <h2 className="mt-3 font-display text-2xl font-extrabold text-navy dark:text-white">
            {t.libraryEmpty}
          </h2>
          <p className="mx-auto mt-2 max-w-md font-semibold text-ink/65 dark:text-white/65">
            {t.libraryEmptyHint}
          </p>
          <Link href="/" className="aks-btn-primary mt-6">
            {t.browseTitle} →
          </Link>
        </div>
      ) : entries !== null ? (
        <>
          <p className="mt-6 text-sm font-bold text-ink/55 dark:text-white/55">
            {t.libraryCount.replace("{count}", String(entries.length))}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
            {entries.map((entry) => (
              <NovelCard
                key={entry.novel.id}
                novel={entry.novel}
                footer={
                  entry.lastRead ? (
                    <div className="mt-2">
                      <p className="text-[13px] font-bold text-ink/60 dark:text-white/60">
                        {formatChapterTitle(
                          entry.lastRead.chapterLabel,
                          entry.lastRead.chapterNumber,
                          entry.lastRead.chapterTitle,
                        )}{" "}
                        · {Math.round(entry.lastRead.percent)}%
                      </p>
                      <Link
                        href={`/novel/${entry.novel.slug}/chapter/${entry.lastRead.chapterNumber}`}
                        className="mt-0.5 inline-flex min-h-[36px] items-center text-sm font-extrabold text-ice-deep transition hover:underline dark:text-ice-bright"
                      >
                        {t.continueReading} →
                      </Link>
                    </div>
                  ) : undefined
                }
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
