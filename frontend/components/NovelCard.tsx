"use client";

// Novel card: cover + title only (rank badge allowed in rankings).
// One cover-click behaviour on every public surface (audit
// 2026-12-16): clicking a cover opens the novel detail page, where
// NovelActionBar carries Baca / Perpustakaan / Suka. The old
// quick-view modal is gone; its actions live on the detail page
// and in the hero, so nothing was lost. Movie-site style: pure
// cover, title overlaid inside the image over a flat graphite
// band, eye + reader count under the title, small rating pill
// top-right, small 18+ pill top-left, rank badge top-left in
// rankings. No gradients.

import Link from "next/link";
import type { ReactNode } from "react";
import { formatLikeRating, HeartIcon } from "@/components/LikeButton";
import { AdultBadge } from "@/components/AdultBadge";
import { NovelCover } from "@/components/NovelCover";
import { useQuickView } from "@/components/NovelQuickView";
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
  // Rating pill always shows (Maulana 2026-12-16): a novel with
  // no likes yet reads 0,0 instead of losing the badge entirely.
  const rating = formatLikeRating(novel) ?? formatDecimal(0, lang);
  // Rating + reads + likes on every cover (Rizieq 2026-12-18).
  const statsRow = (
    <span className="flex items-center gap-2.5 whitespace-nowrap text-[11px] font-semibold tabular-nums text-white">
      <span className="flex items-center gap-1">
        <StarIcon className="h-3 w-3 shrink-0 text-ice-bright" />
        {rating}
      </span>
      <span className="flex items-center gap-1">
        <EyeIcon />
        {formatCount(novel.readsCount, lang)}
      </span>
      <span className="flex items-center gap-1">
        <HeartIcon filled className="h-3 w-3 shrink-0 text-ice-bright" />
        {formatCount(novel.likesCount, lang)}
      </span>
    </span>
  );
  return (
    <article className="group relative min-w-0">
      <Link
        href={`/novel/${novel.slug}`}
        aria-label={`${novel.title}${adult ? " (18+)" : ""}, ${t.mpRating} ${rating}, ${formatCount(novel.readsCount, lang)} ${t.readersLabel}, ${formatCount(novel.likesCount, lang)} ${t.likesLabel} — ${t.viewDetail}`}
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
                <span className="mt-1.5 block min-w-0 truncate text-[10px] font-semibold uppercase leading-snug tracking-[0.06em] text-white/75">
                  {`${novel.author.displayName} `}
                </span>
                <span className="mt-2 block pr-12">{statsRow}</span>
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
            {!usableCoverUrl(novel.coverUrl) && (
              <span className="absolute bottom-2 left-2 flex h-11 items-center rounded-full bg-graphite/85 px-3">
                {statsRow}
              </span>
            )}
            {/* 18+: small pill, top-left corner (under the rank
                badge in rankings). */}
            {adult && (
              <AdultBadge
                className={`absolute left-2 px-1.5 text-[11px] ${rank !== undefined ? "top-11" : "top-2"}`}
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
      </Link>
      {/* Tap target for quick view (audit klik user): cover tap
          goes to detail, this 44px eye button opens the summary
          modal — hover-only affordances do not exist on phones. */}
      <button
        type="button"
        onClick={() => open(novel)}
        aria-haspopup="dialog"
        aria-label={`${t.quickView}: ${novel.title}`}
        className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-graphite/85 text-white transition hover:bg-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice"
      >
        <EyeIcon />
      </button>
      {footer}
    </article>
  );
}

