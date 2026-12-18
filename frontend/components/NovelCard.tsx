"use client";

// Novel card: cover + title only (rank badge allowed in rankings).
// One cover-click behaviour on every public surface (audit
// 2026-12-16): clicking a cover opens the novel detail page, where
// NovelActionBar carries Baca / Perpustakaan / Suka. The old
// quick-view modal is gone; its actions live on the detail page
// and in the hero, so nothing was lost. Corner stats on the
// cover, no filled pills (Rizieq 2026-12-18): rating top-right,
// 18+ top-left when adult, likes bottom-left, readers
// bottom-right — icon + count only, readable on light and dark
// covers via a soft text shadow. Rank badge top-left in
// rankings. No gradients, no quick view.

import Link from "next/link";
import type { ReactNode } from "react";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { NovelCover } from "@/components/NovelCover";
import { usableCoverUrl } from "@/lib/coverArt";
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
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

// Corner stat: icon + count, no fill. Icons are coloured
// (Rizieq 2026-12-18: "warna ikonnya berwarna aja"): amber star,
// pink heart, ice-blue eye, red 18+. Counts stay white with a
// soft dark shadow halo so they read on pale typographic
// covers and on dark art alike.
const cornerStat =
  "absolute flex items-center gap-1 text-[11px] font-semibold leading-none tabular-nums [text-shadow:0_1px_3px_rgba(0,0,0,0.75),0_0_8px_rgba(0,0,0,0.45)] [&_svg]:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.75))]";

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
        href={`/novel/${novel.slug}`}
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
            hideFoot
            alt=""
            className="aspect-[3/4] w-full"
          />
          {/* Overlay clipped to cover shape. Real art gets the flat
              band + title/author; the typographic placeholder gets
              no band at all. Corner stats overlay the cover. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-r-md rounded-l-[3px]"
          >
            {usableCoverUrl(novel.coverUrl) && (
              <span className="absolute inset-x-0 bottom-0 block bg-graphite/75 p-3 pb-8 pl-4">
                {/* Fixed 2-line title zone + one author/readers row:
                    same hierarchy and baselines as placeholder cards. */}
                <span className="line-clamp-2 min-h-[2.75rem] break-words font-reader text-[16px] font-bold leading-snug text-white sm:min-h-[2.9375rem] sm:text-[17px]">
                  {novel.title}
                </span>
                <span className="mt-1.5 block truncate text-[10px] font-semibold uppercase leading-snug tracking-[0.06em] text-white/75">
                  {novel.author.displayName}
                </span>
              </span>
            )}
            {(novel.fanficOf || novel.fanficLicenseEnabled) && (
              <span
                className={`aks-badge absolute left-2 whitespace-nowrap bg-ice text-navy-deeper ${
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
            {/* 18+: top-left corner, plain text no fill (under
                the rank badge in rankings). */}
            {adult && (
              <span
                className={`${cornerStat} left-2 font-bold text-danger-bright ${rank !== undefined ? "top-11" : "top-2"}`}
              >
                18+
              </span>
            )}
            {/* Rating: top-right, always incl. 0,0. */}
            <span className={`${cornerStat} right-2 top-2 text-white`}>
              <StarIcon className="h-3 w-3 shrink-0 text-warning-bright" />
              {rating}
            </span>
            {/* Likes: bottom-left. */}
            <span className={`${cornerStat} bottom-2 left-2 text-white`}>
              <HeartIcon filled className="h-3 w-3 shrink-0 text-rose-500" />
              {formatCount(novel.likesCount, lang)}
            </span>
            {/* Readers: bottom-right. */}
            <span className={`${cornerStat} bottom-2 right-2 text-white [&_svg]:text-ice`}>
              <EyeIcon />
              {formatCount(novel.readsCount, lang)}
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
      </Link>
      {footer}
    </article>
  );
}

