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
} from "@/components/LikeButton";
import { AdultBadge } from "@/components/AdultBadge";
import { LibraryToggleButton } from "@/components/LibraryToggleButton";
import { NovelCover } from "@/components/NovelCover";
import { usableCoverUrl } from "@/lib/coverArt";
import { SynopsisText } from "@/components/SynopsisText";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, genreLabel, novelStatusLabel, useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";
import { isAdultNovel, type Novel } from "@/lib/mock";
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
// overlaid inside the image over a flat graphite band, eye + reader
// count under the title, rating pill top-right, rank badge top-left
// in rankings. Click opens the quick-view modal. No gradients —
// legibility comes from the flat band, not a scrim fade. Legacy
// gradient SVG covers count as "no art" here too (lib/coverArt), so
// the typographic placeholder never gets a title band stacked on it.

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
  const adult = isAdultNovel(novel);
  const rating = formatLikeRating(novel);
  return (
    <article className="group min-w-0">
      <button
        type="button"
        onClick={() => open(novel)}
        aria-haspopup="dialog"
        aria-label={`${novel.title}${adult ? " (18+)" : ""}, ${formatCount(novel.readsCount, lang)} ${t.readersLabel} — ${t.quickView}`}
        className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice"
      >
        <span className="relative block">
          <NovelCover
            title={novel.title}
            author={novel.author.displayName}
            genre={genreLabel(t, novel.genre)}
            coverUrl={novel.coverUrl}
            coverTone={novel.coverTone}
            bare
            card
            reserveTopLeft={rank !== undefined}
            reserveTopRight={rating !== null || adult}
            readsLabel={
              usableCoverUrl(novel.coverUrl)
                ? undefined
                : formatCount(novel.readsCount, lang)
            }
            alt=""
            className="aspect-[3/4] w-full"
          />
          {/* Overlay clipped to cover shape. Real art gets the scrim +
              title + readers; the designed placeholder already shows
              title/author/genre, so it only gets a views pill — no
              heavy black band over dead space. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-r-md rounded-l-[3px]"
          >
            {usableCoverUrl(novel.coverUrl) && (
              <span className="absolute inset-x-0 bottom-0 block bg-graphite/75 p-3 pl-4">
                {/* Fixed 2-line title zone + one author/readers row:
                    same hierarchy and baselines as placeholder cards. */}
                <span className="line-clamp-2 min-h-[2.75rem] break-words font-reader text-[16px] font-bold leading-snug text-white sm:min-h-[2.9375rem] sm:text-[17px]">
                  {novel.title}
                </span>
                <span className="mt-1.5 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase leading-snug tracking-[0.06em] text-white/75">
                    {`${novel.author.displayName} `}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold tabular-nums text-white/85">
                    <EyeIcon />
                    {formatCount(novel.readsCount, lang)}
                  </span>
                </span>
              </span>
            )}
            {(novel.fanficOf || novel.fanficLicenseEnabled) && (
              <span
                className={`aks-badge absolute left-2 whitespace-nowrap bg-ice text-navy-deeper ${
                  rank !== undefined ? "top-11" : "top-2"
                }`}
              >
                {novel.fanficOf ? t.fanficBadge : t.fanficLicensedBadge}
              </span>
            )}
            {rating !== null && (
              <span className="absolute right-2 top-2 flex items-center gap-1 whitespace-nowrap rounded bg-graphite/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                <StarIcon className="h-3 w-3 shrink-0 text-ice-bright" />
                {rating}
              </span>
            )}
            {/* 18+ pill: under the rating when there is one, else in
                the corner. Rank/fanfic badges live on the left. */}
            {adult && (
              <AdultBadge
                className={`absolute right-2 ${rating !== null ? "top-8" : "top-2"}`}
              />
            )}
          </span>
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded bg-ice-calm text-[13px] font-semibold tabular-nums text-white dark:bg-ice-calmDark"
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


  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6 [@media(min-width:640px)_and_(max-height:700px)]:p-3">
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className="aks-fade-in absolute inset-0 h-full w-full cursor-default bg-navy-deeper/60 dark:bg-black/70"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="aks-quickview-title"
        className="aks-modal-panel relative flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg border border-ink/10 bg-white text-ink dark:border-white/10 dark:bg-graphite-surface dark:text-white sm:max-h-[92dvh] sm:rounded-lg [@media(min-width:640px)_and_(max-height:700px)]:max-h-[calc(100dvh-1.5rem)]"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="aks-icon-btn absolute right-2 top-2 z-10 sm:right-3 sm:top-3"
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

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-4 sm:p-6 sm:pb-4 [@media(min-width:640px)_and_(max-height:700px)]:p-5 [@media(min-width:640px)_and_(max-height:700px)]:pb-3">
        <div className="flex gap-4 sm:gap-6">
          <div className="relative w-24 shrink-0 sm:w-44 [@media(min-width:640px)_and_(max-height:700px)]:w-32">
            <NovelCover
              title={novel.title}
              author={novel.author.displayName}
              genre={genreLabel(t, novel.genre)}
              coverUrl={novel.coverUrl}
              coverTone={novel.coverTone}
              bare
              reserveTopRight={isAdultNovel(novel)}
              className="aspect-[3/4] w-full"
            />
            {isAdultNovel(novel) && (
              <AdultBadge className="absolute right-2 top-2" />
            )}
          </div>
          <div className="min-w-0 flex-1 pr-10 sm:pr-12">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ice-deep dark:text-ice-bright">
              {genreLabel(t, novel.genre)}
              <span aria-hidden="true" className="mx-2 text-ink/30 dark:text-white/30">{" · "}</span>
              <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
                {`${novelStatusLabel(t, novel.status)} · ${novel.language === "en" ? t.languageEn : t.languageId}`}
              </span>
            </p>
            <h2
              id="aks-quickview-title"
              className="mt-2.5 break-words font-reader text-[26px] font-bold leading-[1.15] tracking-[-0.01em] text-ink dark:text-white sm:text-[32px] [@media(min-width:640px)_and_(max-height:700px)]:text-[26px]"
            >
              {novel.title}
            </h2>
            <p className="aks-meta mt-1.5">
              {`${t.by} ${novel.author.displayName}`}
            </p>

            {lastRead && (
              <p className="mt-3 text-sm font-semibold text-ice-deep dark:text-ice-bright">
                {`${t.lastRead}: ${formatChapterTitle(lastRead.chapterLabel, lastRead.chapterNumber, lastRead.chapterTitle)} · ${Math.min(100, Math.max(1, Math.round(lastRead.overallPercent)))}%`}
              </p>
            )}
          </div>
        </div>

        {/* Full modal width, not squeezed beside the cover: 4 stat
        columns next to a 96px cover overlapped on phones. */}
        {/* 2x2 on phones: 4 columns squeezed "Belum ada rating"
            and the stat labels into truncation (re-audit
            2026-12-16); 4-across only once there is room. */}
        <dl className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-ink/10 pt-4 dark:border-white/10 min-[560px]:grid-cols-4 [@media(max-height:700px)]:mt-3 [@media(max-height:700px)]:pt-3">
          <div className="min-w-0">
            <dt className="aks-stat-label break-words leading-tight">
              {t.mpRating}
            </dt>
            <dd className="aks-stat-num mt-1 flex items-center gap-1 text-[17px] text-ice-deep dark:text-ice-bright sm:gap-1.5 sm:text-[19px]">
              <StarIcon className="h-[18px] w-[18px] shrink-0 text-ice-deep dark:text-ice-bright" />
              {formatLikeRating(novel) ?? (
                <span className="min-w-0 break-words text-[13px] font-semibold leading-tight text-ink/55 dark:text-white/55">
                  {t.mpNoRating}
                </span>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="aks-stat-label break-words leading-tight">
              {t.likesLabel}
            </dt>
            <dd className="aks-stat-num mt-1 flex items-center gap-1 whitespace-nowrap text-[17px] sm:gap-1.5 sm:text-[19px]">
              <HeartIcon filled className="h-[18px] w-[18px] shrink-0 text-ice-deep dark:text-ice-bright" />
              {formatCount(novel.likesCount, lang)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="aks-stat-label break-words leading-tight">
              {t.readersLabel}
            </dt>
            <dd className="aks-stat-num mt-1 whitespace-nowrap text-[17px] sm:text-[19px]">
              {formatCount(novel.readsCount, lang)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="aks-stat-label break-words leading-tight">
              {t.chapters}
            </dt>
            <dd className="aks-stat-num mt-1 whitespace-nowrap text-[17px] sm:text-[19px]">{chapterCount}</dd>
          </div>
        </dl>

        {novel.tags.length > 0 && (
          <p className="aks-meta mt-4 truncate">
            {novel.tags
              .slice(0, 4)
              .map((tag) => tagLabel(tag, lang))
              .join("  ·  ")}
            {novel.tags.length > 4 && `  ·  +${novel.tags.length - 4}`}
          </p>
        )}

        {novel.synopsis && (
          <div className="mt-4 border-t border-ink/10 pt-4 dark:border-white/10">
            <SynopsisText
              text={novel.synopsis}
              clampClass="line-clamp-3 [@media(max-height:700px)]:line-clamp-2"
              className="font-reader text-[16px] leading-[1.7] text-ink/85 dark:text-white/85"
            />
          </div>
        )}

        </div>
        <div className="flex shrink-0 flex-wrap items-stretch gap-2 border-t border-ink/10 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/10 sm:px-6 [@media(min-width:640px)_and_(max-height:700px)]:px-5">
          {hasChapters && (
            <Link
              href={`/novel/${novel.slug}/chapter/${readChapter}`}
              onClick={onClose}
              className="aks-btn-primary min-w-0 flex-1 basis-[calc(50%-4px)] whitespace-nowrap px-4 sm:flex-none sm:basis-auto"
            >
              {`${lastRead ? t.continueReading : t.read} →`}
            </Link>
          )}
          <Link
            href={`/novel/${novel.slug}`}
            onClick={onClose}
            className="aks-btn-secondary min-w-0 flex-1 basis-[calc(50%-4px)] whitespace-nowrap px-4 sm:flex-none sm:basis-auto"
          >
            {t.viewDetail}
          </Link>
          <div className="min-w-0 flex-1 sm:flex-none [&>span]:flex [&_button]:w-full">
            <LibraryToggleButton
              novel={novel}
              onNavigate={onClose}
              className="whitespace-nowrap px-4"
            />
          </div>
          <LikeButton
            slug={novel.slug}
            initialLikes={novel.likesCount}
            initialLiked={novel.likedByMe}
            compact
            className="shrink-0"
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
