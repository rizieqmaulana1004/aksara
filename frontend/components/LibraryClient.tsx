"use client";

// /library (Maulana, 2026-12-13): saved books in the same simplified
// cover+title cards; clicking opens the quick-view modal (its library
// toggle removes the book and the grid updates via LibraryProvider).
// Each entry with progress shows "Bab X • Y%" + Lanjut Baca.

import Link from "next/link";
import { useState } from "react";
import { MascotStill } from "@/components/MascotAnimation";
import { NovelCard } from "@/components/NovelQuickView";
import { useAuth } from "@/lib/auth";
import { formatChapterTitle } from "@/lib/formatChapter";
import { useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";

export function LibraryClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { entries, loading, loadError, refresh, toggle, pending } = useLibrary();
  const [removeError, setRemoveError] = useState(false);

  return (
    <div className="pb-4 pt-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white sm:text-4xl">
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
          <MascotStill variant="waving" className="h-40 w-40" />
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
          <MascotStill variant="waving" className="h-40 w-40" />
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
          {removeError && (
            <p role="alert" className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200">
              {lang === "id"
                ? "Gagal menghapus dari Library. Coba lagi ya."
                : "Could not remove from Library. Please try again."}
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
            {entries.map((entry) => (
              <NovelCard
                key={entry.novel.id}
                novel={entry.novel}
                footer={
                  <div className="mt-2">
                    {entry.lastRead ? (
                      <>
                        <p className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] font-bold text-ink/60 dark:text-white/60">
                          <span>
                            {formatChapterTitle(
                              entry.lastRead.chapterLabel,
                              entry.lastRead.chapterNumber,
                              entry.lastRead.chapterTitle,
                            )}
                          </span>
                          <span aria-hidden="true" className="text-ink/35 dark:text-white/35">·</span>
                          <span>{Math.round(entry.lastRead.percent)}%</span>
                        </p>
                        <div
                          role="progressbar"
                          aria-valuenow={Math.round(entry.lastRead.percent)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${t.continueReading}: ${Math.round(entry.lastRead.percent)}%`}
                          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                        >
                          <div
                            className="h-full rounded-full bg-ice"
                            style={{
                              width: `${Math.min(100, Math.max(0, entry.lastRead.percent))}%`,
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <p className="text-[13px] font-bold text-ink/50 dark:text-white/50">
                        {lang === "id" ? "Belum dibaca" : "Not started yet"}
                      </p>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3">
                      {entry.lastRead && (
                        <Link
                          href={`/novel/${entry.novel.slug}/chapter/${entry.lastRead.chapterNumber}`}
                          className="inline-flex min-h-[36px] items-center text-sm font-extrabold text-ice-deep transition hover:underline dark:text-ice-bright"
                        >
                          {t.continueReading} →
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={pending.has(entry.novel.slug)}
                        aria-label={`${lang === "id" ? "Hapus dari Library" : "Remove from Library"}: ${entry.novel.title}`}
                        onClick={() => {
                          setRemoveError(false);
                          toggle(entry.novel).catch(() => setRemoveError(true));
                        }}
                        className="inline-flex min-h-[36px] items-center text-sm font-bold text-ink/55 transition hover:text-red-600 hover:underline disabled:opacity-50 dark:text-white/55 dark:hover:text-red-400"
                      >
                        {lang === "id" ? "Hapus" : "Remove"}
                      </button>
                    </div>
                  </div>
                }
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
