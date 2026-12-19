"use client";

// Novel card, anime-style layout (Rizieq 2026-12-20, statistics
// under the title): big cover, 18+ badge top-left only when
// adult, rating badge with a blue (ice) background top-right,
// then below the cover the title (max 2 lines), a small
// author · genre line, and the last row — heart + likes on the
// left, eye + readers (views) on the right. Chapter count is
// not shown on the card. Bottom cover corners stay clean. One
// cover-click behaviour on every public surface: clicking the
// card opens the novel detail page. No gradients, no quick view.

import Link from "next/link";
import type { ReactNode } from "react";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { NovelCover } from "@/components/NovelCover";
import { formatCount, formatDecimal, genreLabel, useI18n } from "@/lib/i18n";
import { isAdultNovel, type Novel } from "@/lib/mock";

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
      className="h-4 w-4 shrink-0"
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
  const adult = isAdultNovel(novel);
  // Rating always shows (Maulana 2026-12-16): a novel with no
  // likes yet reads 0,0 top-right instead of vanishing.
  const rating = formatLikeRating(novel) ?? formatDecimal(0, lang);
  return (
    <article className="group flex h-full min-w-0 flex-col">
      <Link
        href={`/novel/${novel.id}`}
        aria-label={`${novel.title}${adult ? " (18+)" : ""}, ${t.ratingLabel} ${rating}, ${formatCount(novel.readsCount, lang)} ${t.readersLabel}, ${formatCount(novel.likesCount, lang)} ${t.likesLabel} — ${t.viewDetail}`}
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
            reserveTopLeft={rank !== undefined || adult}
            reserveTopRight
            alt=""
            className="aspect-[3/4] w-full"
          />
          {/* Badges clipped to the cover shape. Top corners only:
              18+ left (adult only), rating right. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-r-md rounded-l-[3px]"
          >
            {(novel.fanficOf || novel.fanficLicenseEnabled) && (
              <span
                className={`aks-badge absolute left-2 max-w-[calc(100%-1rem)] truncate bg-ice text-navy-deeper ${
                  rank !== undefined && adult
                    ? "top-[4.25rem]"
                    : rank !== undefined || adult
                      ? "top-11"
                      : "top-2"
                }`}
              >
                {novel.fanficOf ? t.fanficBadge : t.fanficLicensedBadge}
              </span>
            )}
            {/* 18+: top-left badge, adult novels only (under the
                rank badge in rankings). */}
            {adult && (
              <span
                className={`absolute left-2 rounded-md bg-danger px-1.5 py-1 text-[11px] font-bold leading-none text-white ${
                  rank !== undefined ? "top-11" : "top-2"
                }`}
              >
                18+
              </span>
            )}
            {/* Rating: top-right, blue ice background, always
                incl. 0,0. */}
            <span className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-ice-calm px-1.5 py-1 text-[11px] font-bold leading-none tabular-nums text-white">
              <StarIcon className="h-3 w-3 shrink-0 text-warning-bright" />
              {rating}
            </span>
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
        {/* Below the cover: title (fixed 2-line zone so meta rows
            align across a shelf), small author · genre line, then
            likes left / readers right in the same model. */}
        <span className="mt-2.5 block px-0.5">
          <span className="line-clamp-2 min-h-[2.625rem] break-words text-[15px] font-semibold leading-snug text-ink dark:text-white">
            {novel.title}
          </span>
          <span className="mt-0.5 block truncate text-[12px] leading-snug text-ink/55 dark:text-white/55">
            {novel.author.displayName} · {genreLabel(t, novel.genre)}
          </span>
          <span className="mt-1 flex items-center justify-between gap-2 text-[13px] tabular-nums text-ink/60 dark:text-white/60">
            <span className="flex items-center gap-1.5">
              <HeartIcon filled className="h-4 w-4 shrink-0 text-rose-500" />
              {formatCount(novel.likesCount, lang)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-ice-deep dark:text-ice">
                <EyeIcon />
              </span>
              {formatCount(novel.readsCount, lang)}
            </span>
          </span>
        </span>
      </Link>
      {footer}
    </article>
  );
}
