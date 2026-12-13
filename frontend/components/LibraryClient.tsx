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

// Cover tracks capped at 176px (132px floor on phones so 320px still
// gets 2 columns, 148px from sm up): never oversized on desktop,
// never tiny on phones; leftover space centers evenly.
const gridClass =
  "grid grid-cols-[repeat(auto-fill,minmax(132px,176px))] justify-center gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(148px,176px))]";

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
        <div aria-label={t.libraryLoading} className="mt-8">
          <div className={gridClass}>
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
        <div className="aks-card mt-8 px-5 py-12 text-center">
          <MascotStill variant="waving" className="h-40 w-40" />
          <p className="mx-auto mt-3 max-w-md font-semibold text-ink/70 dark:text-white/70">
            {t.libraryLoginBody}
          </p>
          <Link href="/login?next=%2Flibrary" className="aks-btn-primary mt-6">
            {t.login}
          </Link>
        </div>
      ) : entries === null && loadError ? (
        <div className="aks-card mt-8 px-5 py-12 text-center">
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
        <div className="aks-card mt-8 px-5 py-12 text-center">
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
          <div className={`mt-4 ${gridClass}`}>
            {entries.map((entry) => (
              <NovelCard
                key={entry.novel.id}
                novel={entry.novel}
                footer={
                  // Fixed-height metadata rows so every card in a row
                  // lines up: 2-line label slot, progress track (empty
                  // when unread), then full-width stacked actions.
                  <div className="mt-3">
                    <p className="line-clamp-2 min-h-10 text-[13px] font-bold leading-5 text-ink/60 dark:text-white/60">
                      {entry.lastRead ? (
                        <>
                          {formatChapterTitle(
                            entry.lastRead.chapterLabel,
                            entry.lastRead.chapterNumber,
                            entry.lastRead.chapterTitle,
                          )}{" "}
                          <span aria-hidden="true" className="text-ink/35 dark:text-white/35">·</span>{" "}
                          {Math.round(entry.lastRead.percent)}%
                        </>
                      ) : (
                        <span className="text-ink/50 dark:text-white/50">
                          {lang === "id" ? "Belum dibaca" : "Not started yet"}
                        </span>
                      )}
                    </p>
                    <div
                      role="progressbar"
                      aria-valuenow={Math.round(entry.lastRead?.percent ?? 0)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${t.continueReading}: ${Math.round(entry.lastRead?.percent ?? 0)}%`}
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                    >
                      <div
                        className="h-full rounded-full bg-ice"
                        style={{
                          width: `${Math.min(100, Math.max(0, entry.lastRead?.percent ?? 0))}%`,
                        }}
                      />
                    </div>
                    <div className="mt-3 flex flex-col gap-2">
                      <Link
                        href={`/novel/${entry.novel.slug}/chapter/${entry.lastRead?.chapterNumber ?? 1}`}
                        className="aks-btn-primary aks-btn-sm w-full"
                      >
                        {entry.lastRead
                          ? `${t.continueReading} →`
                          : lang === "id"
                            ? "Mulai Baca →"
                            : "Start Reading →"}
                      </Link>
                      <button
                        type="button"
                        disabled={pending.has(entry.novel.slug)}
                        aria-label={`${lang === "id" ? "Hapus dari Library" : "Remove from Library"}: ${entry.novel.title}`}
                        onClick={() => {
                          setRemoveError(false);
                          toggle(entry.novel).catch(() => setRemoveError(true));
                        }}
                        className="aks-btn-danger aks-btn-sm w-full"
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
