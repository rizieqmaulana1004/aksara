"use client";

// Simplified novel cards + quick-view modal (Maulana, 2026-12-13).
// Card = cover + title ONLY (rank badge allowed in rankings). Clicking a
// card never navigates directly: it opens a quick-view modal with brief
// detail, Baca / Lihat Detail / library toggle. Bottom sheet on mobile,
// centered dialog on desktop; backdrop + Esc close, focus is trapped in
// the panel and restored to the card on close.

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  HeartIcon,
  LikeButton,
  formatLikeRating,
  formatRatingPercent,
} from "@/components/LikeButton";
import { LibraryToggleButton } from "@/components/LibraryToggleButton";
import { NovelCover } from "@/components/NovelCover";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, genreLabel, useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";
import type { Novel } from "@/lib/mock";
import { tagLabel } from "@/lib/tags";

interface QuickViewContextValue {
  open: (novel: Novel) => void;
}

const QuickViewContext = createContext<QuickViewContextValue | null>(null);

export function useQuickView(): QuickViewContextValue {
  const ctx = useContext(QuickViewContext);
  if (!ctx) throw new Error("useQuickView must be used inside <QuickViewProvider>");
  return ctx;
}

// Movie-site style cards (Maulana, 2026-12-13): pure cover, title
// overlaid inside the image over a bottom scrim, eye + reader count
// under the title, rating pill top-right, rank badge top-left in
// rankings. Click opens the quick-view modal. The bottom scrim is the
// one allowed gradient (legibility only).

function StarIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function NovelCard({
  novel,
  rank,
  footer,
}: {
  novel: Novel;
  rank?: number;
  /** Optional extra under the card (e.g. library last-read line). */
  footer?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const { open } = useQuickView();
  return (
    <article className="group min-w-0">
      <button
        type="button"
        onClick={() => open(novel)}
        aria-haspopup="dialog"
        aria-label={`${novel.title} — ${t.quickView}`}
        className="block w-full rounded-2xl text-left transition duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice"
      >
        <span className="relative block transition duration-300 ease-out group-hover:-translate-y-1.5">
          <NovelCover
            title={novel.title}
            author={novel.author.displayName}
            genre={genreLabel(t, novel.genre)}
            coverUrl={novel.coverUrl}
            coverTone={novel.coverTone}
            bare
            alt=""
            className="aspect-[3/4] w-full"
          />
          {/* Overlay clipped to cover shape. Real art gets the scrim +
              title + readers; the designed placeholder already shows
              title/author/genre, so it only gets a views pill — no
              heavy black band over dead space. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-r-xl rounded-l-[4px]"
          >
            {novel.coverUrl ? (
              <>
                <span className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 block p-3 pl-4">
                  <span className="line-clamp-2 font-display text-[15px] font-bold leading-snug text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)] sm:text-base">
                    {novel.title}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-white/85">
                    <EyeIcon />
                    {formatCount(novel.readsCount, lang)}
                  </span>
                </span>
              </>
            ) : (
              <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-white/85 px-2 py-0.5 text-xs font-bold text-ice-deep ring-1 ring-ice-deep/15 dark:bg-graphite/85 dark:text-ice-bright dark:ring-white/15">
                <EyeIcon />
                {formatCount(novel.readsCount, lang)}
              </span>
            )}
            {(novel.fanficOf || novel.fanficLicenseEnabled) && (
              <span
                className={`absolute left-2 rounded-full bg-ice px-2 py-0.5 text-[11px] font-extrabold text-navy-deeper ${
                  rank !== undefined ? "top-11" : "top-2"
                }`}
              >
                {novel.fanficOf ? t.fanficBadge : t.fanficLicensedBadge}
              </span>
            )}
            {formatLikeRating(novel) !== null && (
              <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-extrabold text-white backdrop-blur-sm">
                <StarIcon className="h-3 w-3 shrink-0 text-ice-bright" />
                {formatLikeRating(novel)}
              </span>
            )}
          </span>
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className="absolute -left-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ice font-display text-sm font-extrabold text-navy-deeper shadow-accent ring-2 ring-white dark:ring-graphite"
            >
              {rank}
            </span>
          )}
        </span>
      </button>
      {footer}
    </article>
  );
}

/* ---------- quick-view modal ---------- */

function QuickViewModal({ novel, onClose }: { novel: Novel; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { entryFor } = useLibrary();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const lastRead = entryFor(novel.slug)?.lastRead ?? null;
  const chapterCount = novel.totalChapters || novel.latestChapterNumber || 0;
  const hasChapters = chapterCount > 0;
  // Baca continues from the last-read chapter when known, else chapter 1.
  const readChapter = lastRead?.chapterNumber ?? 1;

  // Focus the close button on open, lock body scroll, restore focus and
  // scroll on close. Esc closes; Tab cycles inside the panel.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  const chipClass =
    "rounded-full bg-ice-soft px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ice-deep ring-1 ring-ice-deep/15 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/25";

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className="aks-fade-in absolute inset-0 h-full w-full cursor-default bg-navy-deeper/55 backdrop-blur-[2px] dark:bg-black/65"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="aks-quickview-title"
        className="aks-modal-panel relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 text-ink shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:text-white dark:ring-white/10 sm:rounded-3xl sm:p-7"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full text-ink/70 transition duration-200 hover:rotate-90 hover:bg-ice-soft active:scale-95 hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="h-5 w-5"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="flex gap-5">
          <div className="w-28 shrink-0 sm:w-44">
            <NovelCover
              title={novel.title}
              author={novel.author.displayName}
              genre={genreLabel(t, novel.genre)}
              coverUrl={novel.coverUrl}
              coverTone={novel.coverTone}
              bare
              className="aspect-[3/4] w-full"
            />
          </div>
          <div className="min-w-0 flex-1 pr-8 sm:pr-10">
            <p className="flex flex-wrap gap-1.5">
              <span className={chipClass}>{genreLabel(t, novel.genre)}</span>
              <span className={chipClass}>
                {novel.status === "completed" ? t.completed : t.ongoing}
              </span>
              <span className={chipClass}>
                {novel.language === "en" ? t.languageEn : t.languageId}
              </span>
            </p>
            <h2
              id="aks-quickview-title"
              className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-navy dark:text-white sm:text-3xl"
            >
              {novel.title}
            </h2>
            <p className="mt-1.5 text-sm font-semibold text-ink/65 dark:text-white/65">
              {t.by}{" "}
              <span className="font-bold text-ink dark:text-white">
                {novel.author.displayName}
              </span>
            </p>

            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.mpRating}
                </dt>
                <dd className="flex items-center gap-1.5 font-display text-lg font-extrabold text-ice-deep dark:text-ice-bright">
                  <StarIcon className="h-4 w-4 shrink-0 text-ice" />
                  {formatLikeRating(novel) ?? (
                    <span className="text-sm font-bold text-ink/55 dark:text-white/55">
                      {t.mpNoRating}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.likesLabel}
                </dt>
                <dd className="flex items-center gap-1.5 font-display text-lg font-extrabold">
                  <HeartIcon filled className="h-4 w-4 shrink-0 text-rose-500" />
                  {formatCount(novel.likesCount, lang)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.readersLabel}
                </dt>
                <dd className="font-display text-lg font-extrabold">
                  {formatCount(novel.readsCount, lang)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.chapters}
                </dt>
                <dd className="font-display text-lg font-extrabold">{chapterCount}</dd>
              </div>
            </dl>

            {novel.ratingPercent !== null && formatLikeRating(novel) !== null && (
              <p className="mt-2 text-[13px] font-semibold text-ink/60 dark:text-white/60">
                {t.ratingFormula
                  .replace("{likes}", formatCount(novel.likesCount, lang))
                  .replace("{readers}", formatCount(novel.readsCount, lang))
                  .replace("{percent}", formatRatingPercent(novel.ratingPercent))
                  .replace("{rating}", formatLikeRating(novel) ?? "")}
              </p>
            )}
            {lastRead && (
              <p className="mt-3 text-sm font-bold text-ice-deep dark:text-ice-bright">
                {t.lastRead}:{" "}
                {formatChapterTitle(
                  lastRead.chapterLabel,
                  lastRead.chapterNumber,
                  lastRead.chapterTitle,
                )}{" "}
                · {Math.round(lastRead.percent)}%
              </p>
            )}
          </div>
        </div>

        {novel.tags.length > 0 && (
          <p className="mt-5 flex flex-wrap gap-1.5">
            {novel.tags.slice(0, 6).map((tag) => (
              <span
                key={tag.slug}
                className="rounded-full px-2.5 py-1 text-xs font-bold text-ink/70 ring-1 ring-ice-deep/20 dark:text-white/70 dark:ring-white/20"
              >
                {tagLabel(tag, lang)}
              </span>
            ))}
          </p>
        )}

        {novel.synopsis && (
          <p className="mt-4 line-clamp-4 text-[15px] leading-relaxed text-ink/80 dark:text-white/80">
            {novel.synopsis}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2.5 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-[calc(50%-5px)] sm:[&>*]:flex-none sm:[&>*]:basis-auto">
          {hasChapters && (
            <Link
              href={`/novel/${novel.slug}/chapter/${readChapter}`}
              onClick={onClose}
              className="aks-btn-primary min-h-[48px] whitespace-nowrap px-4"
            >
              {lastRead ? t.continueReading : t.read} →
            </Link>
          )}
          <Link
            href={`/novel/${novel.slug}`}
            onClick={onClose}
            className="aks-btn-secondary min-h-[48px] whitespace-nowrap px-4"
          >
            {t.viewDetail}
          </Link>
          <LibraryToggleButton novel={novel} onNavigate={onClose} />
          <LikeButton
            slug={novel.slug}
            initialLikes={novel.likesCount}
            initialLiked={novel.likedByMe}
          />
        </div>
      </div>
    </div>
  );
}

export function QuickViewProvider({ children }: { children: ReactNode }) {
  const [novel, setNovel] = useState<Novel | null>(null);
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);

  const open = useCallback((next: Novel) => setNovel(next), []);
  const close = useCallback(() => setNovel(null), []);

  // Navigating away (e.g. via Baca/Lihat Detail) always closes the modal.
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setNovel(null);
    }
  }, [pathname]);

  return (
    <QuickViewContext.Provider value={{ open }}>
      {children}
      {novel && <QuickViewModal novel={novel} onClose={close} />}
    </QuickViewContext.Provider>
  );
}
