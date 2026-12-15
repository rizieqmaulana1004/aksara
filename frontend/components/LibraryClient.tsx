"use client";

// /library (Maulana, 2026-12-13): saved books in the same simplified
// cover+title cards; clicking opens the quick-view modal (its library
// toggle removes the book and the grid updates via LibraryProvider).
// Each entry with progress shows "Bab X • Y%" + Lanjut Baca.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MascotStill } from "@/components/MascotAnimation";
import { NovelCard } from "@/components/NovelQuickView";
import { useAuth } from "@/lib/auth";
import { formatChapterTitle } from "@/lib/formatChapter";
import { useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";

// Same column rhythm as the homepage grids (3 / 4 / 5) so covers sit
// at a balanced width at every breakpoint instead of a narrow
// centered island on desktop.
const gridClass =
  "grid grid-cols-2 gap-x-4 gap-y-8 min-[480px]:grid-cols-3 sm:grid-cols-4 sm:gap-x-6 lg:grid-cols-5";

/**
 * Whole-novel progress for display. A started novel never shows 0%
 * (chapter 1 of 60 rounds to 0, which read as "progress not
 * recorded"); the within-chapter percent is not shown here.
 */
function displayPercent(lastRead: { overallPercent: number } | null): number {
  if (!lastRead) return 0;
  return Math.min(100, Math.max(1, Math.round(lastRead.overallPercent)));
}

export function LibraryClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { entries, loading, loadError, refresh, toggle, pending } = useLibrary();
  const [removeError, setRemoveError] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState<string | null>(null);

  // The provider cache loads once per session; visiting /library is
  // the moment to reconcile it (novels read/auto-saved since, or on
  // another device, must appear). Cached entries stay on screen
  // while this runs — the skeleton only shows with nothing cached.
  const refreshedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || refreshedForRef.current === user.id) return;
    refreshedForRef.current = user.id;
    void refresh();
  }, [user, refresh]);

  return (
    <div className="pb-4 pt-8">
      <h1 className="font-reader text-[34px] font-semibold leading-tight text-ink dark:text-white sm:text-[40px]">
        {t.libraryTitle}
      </h1>
      <p className="mt-2 max-w-xl leading-relaxed text-ink/70 dark:text-white/70">
        {t.librarySubtitle}
      </p>
      <span aria-hidden="true" className="mt-6 block border-b-2 border-ice-deep/70 dark:border-ice-bright/60" />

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
        <div className="mt-10 grid max-w-4xl gap-10 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center lg:gap-16">
          <div>
            <h2 className="font-reader text-[27px] font-semibold leading-tight text-ink dark:text-white">
              {lang === "id" ? "Rak bacaanmu, tersimpan rapi" : "Your reading shelf, kept tidy"}
            </h2>
            <ol className="mt-4 space-y-2.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
              {(lang === "id"
                ? [
                    "Simpan novel dari halaman detail atau kartu novel.",
                    "Posisi terakhir membaca tercatat otomatis per bab.",
                    "Lanjut baca dari Library kapan pun, di perangkat mana pun.",
                  ]
                : [
                    "Save novels from their detail page or card.",
                    "Your last-read position is kept per chapter, automatically.",
                    "Pick up from your Library anytime, on any device.",
                  ]).map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span aria-hidden="true" className="font-display font-extrabold text-ice-deep dark:text-ice-bright">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 font-semibold text-ink/70 dark:text-white/70">
              {t.libraryLoginBody}
            </p>
            <Link href="/login?next=%2Flibrary" className="aks-btn-primary mt-5">
              {t.login}
            </Link>
          </div>
          <MascotStill variant="waving" className="hidden h-52 w-52 shrink-0 sm:block" />
        </div>
      ) : entries === null && loadError ? (
        <div className="mt-8 max-w-xl">
          <p role="alert" className="font-semibold text-ink/80 dark:text-white/80">
            {t.libraryLoadError}
          </p>
          <button type="button" onClick={() => void refresh()} className="aks-btn-primary mt-5">
            {t.retry}
          </button>
        </div>
      ) : entries !== null && entries.length === 0 ? (
        <div className="mt-10 grid max-w-4xl gap-10 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center lg:gap-16">
          <div>
            <h2 className="font-reader text-[27px] font-semibold leading-tight text-ink dark:text-white">
              {t.libraryEmpty}
            </h2>
            <p className="mt-2 max-w-md leading-relaxed text-ink/70 dark:text-white/70">
              {t.libraryEmptyHint}
            </p>
            <ol className="mt-4 space-y-2.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
              {(lang === "id"
                ? [
                    "Jelajahi katalog dan ketuk kartu novel yang menarik.",
                    "Pilih “Tambah ke Library” di jendela ringkasannya.",
                    "Novelnya muncul di sini lengkap dengan posisi bacamu.",
                  ]
                : [
                    "Browse the catalog and tap a novel card that catches your eye.",
                    "Choose “Add to Library” in its quick view.",
                    "It lands here together with your reading position.",
                  ]).map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span aria-hidden="true" className="font-display font-extrabold text-ice-deep dark:text-ice-bright">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/" className="aks-btn-primary">
                {`${t.browseTitle} →`}
              </Link>
              <Link href="/#popular" className="aks-btn-secondary min-h-[44px]">
                {t.popular}
              </Link>
            </div>
          </div>
          <MascotStill variant="waving" className="hidden h-52 w-52 shrink-0 sm:block" />
        </div>
      ) : entries !== null ? (
        <>
          <p className="mt-6 text-sm font-bold text-ink/55 dark:text-white/55">
            {t.libraryCount.replace("{count}", String(entries.length))}
          </p>
          {removeError && (
            <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200">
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
                          <span aria-hidden="true" className="text-ink/35 dark:text-white/35">{" · "}</span>
                          {displayPercent(entry.lastRead)}%
                        </>
                      ) : (
                        <span className="text-ink/50 dark:text-white/50">
                          {lang === "id" ? "Belum dibaca" : "Not started yet"}
                        </span>
                      )}
                    </p>
                    <div
                      role="progressbar"
                      aria-valuenow={displayPercent(entry.lastRead)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${t.continueReading}: ${displayPercent(entry.lastRead)}%`}
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                    >
                      <div
                        className="h-full rounded-full bg-ice"
                        style={{
                          width: `${displayPercent(entry.lastRead)}%`,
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
                      {confirmSlug === entry.novel.slug ? (
                        <div className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 dark:border-danger-bright/30 dark:bg-danger/10">
                          <p className="text-[13px] font-bold leading-snug text-danger dark:text-danger-bright">
                            {lang === "id"
                              ? "Hapus novel ini dari Library?"
                              : "Remove this novel from your Library?"}
                          </p>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              disabled={pending.has(entry.novel.slug)}
                              aria-label={`${lang === "id" ? "Ya, hapus dari Library" : "Yes, remove from Library"}: ${entry.novel.title}`}
                              onClick={() => {
                                setRemoveError(false);
                                toggle(entry.novel)
                                  .then(() => setConfirmSlug(null))
                                  .catch(() => setRemoveError(true));
                              }}
                              className="aks-btn-danger aks-btn-sm flex-1"
                            >
                              {lang === "id" ? "Ya, Hapus" : "Yes, Remove"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSlug(null)}
                              className="aks-btn-ghost aks-btn-sm flex-1"
                            >
                              {lang === "id" ? "Batal" : "Cancel"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={pending.has(entry.novel.slug)}
                          aria-label={`${lang === "id" ? "Hapus dari Library" : "Remove from Library"}: ${entry.novel.title}`}
                          onClick={() => setConfirmSlug(entry.novel.slug)}
                          className="aks-btn-ghost aks-btn-sm w-full text-danger hover:bg-danger-soft hover:text-danger dark:text-danger-bright dark:hover:bg-danger/10 dark:hover:text-danger-bright"
                        >
                          {lang === "id" ? "Hapus dari Library" : "Remove from Library"}
                        </button>
                      )}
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
