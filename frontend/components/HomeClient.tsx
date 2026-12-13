"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FilterBar,
  activeFilterCount,
  type BrowseFilters,
} from "@/components/FilterBar";
import { HeroCarousel, type HeroSlide } from "@/components/HeroCarousel";
import { NovelCover } from "@/components/NovelCover";
import { NovelCard, useQuickView } from "@/components/NovelQuickView";
import { Reveal } from "@/components/Reveal";
import type { PromoSlide } from "@/lib/heroSlides";
import { genreLabel, useI18n } from "@/lib/i18n";
import { GENRES, likeRatingOf, type Genre, type HomeFeed, type Novel } from "@/lib/mock";
import type { TagFacet } from "@/lib/tags";

interface HomeClientProps {
  feed: HomeFeed;
  /** Classification browse results for the current URL filters. */
  browse: Novel[];
  /** Unfiltered catalog (popularity order) powering homepage sections. */
  catalog: Novel[];
  filters: BrowseFilters;
  facets: TagFacet[];
  /** Admin-managed hero promos (API, or PROMO_SLIDES fallback). */
  promoSlides: PromoSlide[];
}

function filtersToQuery(f: BrowseFilters): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.genre) params.set("genre", f.genre);
  if (f.language) params.set("language", f.language);
  if (f.status) params.set("status", f.status);
  if (f.country) params.set("country", f.country);
  if (f.tags.length > 0) params.set("tags", f.tags.join(","));
  if (f.sort !== "popular") params.set("sort", f.sort);
  if (f.browseAll) params.set("browse", "1");
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

function SectionHeading({
  title,
  kicker,
  viewAllHref,
}: {
  title: string;
  kicker?: string;
  viewAllHref?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-end gap-4">
      <div>
        {kicker && <p className="aks-kicker">{kicker}</p>}
        <h2 className="aks-section-title mt-1">{title}</h2>
      </div>
      <span
        aria-hidden="true"
        className="mb-2 hidden h-px flex-1 bg-ice-soft dark:bg-white/15 sm:block"
      />
      {viewAllHref && (
        <Link
          href={viewAllHref}
          className="mb-0.5 inline-flex min-h-[44px] shrink-0 items-center text-sm font-bold text-ice-deep transition hover:underline dark:text-ice-bright"
        >
          {t.viewAll} →
        </Link>
      )}
    </div>
  );
}

/**
 * Category section (Maulana, 2026-12-13): 10 novels in 2 tidy rows —
 * aligned grid (5 columns desktop, 4 tablet, 3 mobile), no horizontal
 * scroll rails. Fewer than 10 novels simply fill what exists.
 */
function CategorySection({
  id,
  title,
  viewAllHref,
  novels,
  ranked = false,
}: {
  id?: string;
  title: string;
  viewAllHref?: string;
  novels: Novel[];
  ranked?: boolean;
}) {
  if (novels.length === 0) return null;
  return (
    <Reveal id={id} ariaLabel={title} className="mt-14 scroll-mt-28">
      <SectionHeading title={title} viewAllHref={viewAllHref} />
      <div className="aks-stagger mt-6 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 sm:gap-x-5 lg:grid-cols-5 lg:gap-x-6">
        {novels.slice(0, 10).map((novel, i) => (
          <NovelCard
            key={novel.id}
            novel={novel}
            rank={ranked ? i + 1 : undefined}
          />
        ))}
      </div>
    </Reveal>
  );
}

const GENRE_ICON_PATHS: Record<Genre, string> = {
  romance:
    "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3.4 1-4.5 2.5C10.9 4 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z",
  mystery: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm10 17-4.3-4.3M11 8v4l2.5 2.5",
  historical: "M4 21h16M6 21V10m4 11V10m4 11V10m4 11V10M3 10l9-6 9 6z",
  contemporary: "M4 21V8l6-4v17M10 21V12l6-3v12m-12 0h16M7 8h.01M7 12h.01M13 13h.01M13 17h.01",
  fantasy: "M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9zM5 16l.7 1.8L7.5 18.5l-1.8.7L5 21l-.7-1.8L2.5 18.5l1.8-.7z",
  "science-fiction":
    "M5 15c-1.5 1.2-2 5-2 5s3.8-.5 5-2M14 4c3-2 7-2 7-2s0 4-2 7l-7 7-5-5zM9 12l3 3M15 9h.01",
  thriller: "M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z",
  horror: "M12 3a7 7 0 0 1 7 7v9l-2.3-1.8L14.4 19l-2.4-1.8L9.6 19l-2.3-1.8L5 19v-9a7 7 0 0 1 7-7zM9.5 11h.01M14.5 11h.01",
  comedy: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 10h.01M15.5 10h.01M8 15c1 1.5 2.4 2.2 4 2.2S15 16.5 16 15",
  drama: "M4 5h16v6a8 8 0 0 1-16 0zM8.5 9h.01M15.5 9h.01M9 14.5c1.8 1.2 4.2 1.2 6 0",
};

function GenreIcon({ genre }: { genre: Genre }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
    >
      <path d={GENRE_ICON_PATHS[genre]} />
    </svg>
  );
}

/** Top-10 row: rank + cover + title + author/genre; click opens quick view. */
function RankingRow({ novel, rank }: { novel: Novel; rank: number }) {
  const { t } = useI18n();
  const { open } = useQuickView();
  return (
    <button
      type="button"
      onClick={() => open(novel)}
      aria-haspopup="dialog"
      aria-label={`${novel.title} — ${t.quickView}`}
      className="group flex min-h-[64px] w-full items-center gap-3.5 rounded-2xl px-3 py-2 text-left transition duration-200 hover:translate-x-1 hover:bg-ice-soft/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:hover:bg-white/5"
    >
      <span
        aria-hidden="true"
        className={`w-8 shrink-0 text-center font-display text-2xl font-extrabold ${
          rank <= 3 ? "text-ice-deep dark:text-ice-bright" : "text-ink/30 dark:text-white/30"
        }`}
      >
        {rank}
      </span>
      <NovelCover
        title={novel.title}
        author={novel.author.displayName}
        genre={genreLabel(t, novel.genre)}
        coverUrl={novel.coverUrl}
        coverTone={novel.coverTone}
        bare
        compact
        alt=""
        className="aspect-[3/4] w-11 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-display text-[16px] font-bold leading-snug text-navy transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
          {novel.title}
        </span>
        <span className="mt-0.5 block truncate text-[13px] font-semibold text-ink/55 dark:text-white/55">
          {novel.author.displayName}
          <span aria-hidden="true" className="mx-1.5 text-ice">·</span>
          {genreLabel(t, novel.genre)}
        </span>
      </span>
    </button>
  );
}

export function HomeClient({ feed, browse, catalog, filters, facets, promoSlides }: HomeClientProps) {
  const { t } = useI18n();
  const router = useRouter();
  const featured = feed.featured;
  const filtering =
    activeFilterCount(filters) > 0 || filters.sort !== "popular" || Boolean(filters.browseAll);

  // Homepage sections derived from the unfiltered catalog, 10 each
  // (2 tidy rows of 5 on desktop). Catalog arrives popularity-sorted.
  const popularPicks = catalog.slice(0, 10);
  const ratingOf = (n: Novel) => likeRatingOf(n) ?? n.ratingAvg;
  const editorPicks = [...catalog]
    .filter((n) => ratingOf(n) >= 4.8)
    .sort((a, b) => b.readsCount - a.readsCount)
    .slice(0, 10);
  const completedPicks = catalog
    .filter((n) => n.status === "completed")
    .sort((a, b) => ratingOf(b) - ratingOf(a) || b.readsCount - a.readsCount)
    .slice(0, 10);
  const topRated = [...catalog]
    .sort((a, b) => ratingOf(b) - ratingOf(a) || b.readsCount - a.readsCount)
    .slice(0, 10);
  const recentlyUpdatedPicks = [...catalog]
    .sort(
      (a, b) =>
        +new Date(b.latestChapterPublishedAt ?? b.updatedAt) -
        +new Date(a.latestChapterPublishedAt ?? a.updatedAt),
    )
    .slice(0, 10);
  const top10 = [...catalog].sort((a, b) => b.readsCount - a.readsCount).slice(0, 10);
  // Genre tiles list every canonical genre. No per-genre counts: the
  // catalogue fetch is capped (limit 60), so counts derived from it
  // would understate the real totals.

  // Hero carousel = promo space: top novels interleaved with promo slides
  // (event, marketplace, custom). Promos are admin-managed via the API
  // (fetchHeroSlides in lib/api.ts, PROMO_SLIDES fallback when offline).
  const heroNovels: Novel[] = [];
  for (const novel of [feed.featured, ...feed.popular]) {
    if (novel && !heroNovels.some((n) => n.id === novel.id)) heroNovels.push(novel);
    if (heroNovels.length >= 3) break;
  }
  const heroSlides: HeroSlide[] = [];
  heroNovels.forEach((novel, i) => {
    heroSlides.push({ kind: "novel", novel });
    const promo = promoSlides[i];
    if (promo) heroSlides.push(promo);
  });
  // Any promo not interleaved (fewer novels than promos) still shows.
  for (const promo of promoSlides.slice(heroNovels.length)) heroSlides.push(promo);

  return (
    <div className="pb-4">
      {feed.source === "mock" && (
        <p
          role="status"
          className="mt-5 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright"
        >
          {t.mockNotice}
        </p>
      )}

      {!featured && (
        <div className="aks-card mt-14 px-6 py-16 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ❦
          </p>
          <p className="mt-3 font-semibold text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
        </div>
      )}

      {featured && <HeroCarousel slides={heroSlides} />}

      {/* Classification browse: one clean filter bar + results grid */}
      <Reveal ariaLabel={t.browseTitle} className="mt-14">
        <SectionHeading title={filtering ? t.browseResults : t.browseTitle} />
        <div className="mt-5">
          <FilterBar
            filters={filters}
            facets={facets}
            resultCount={browse.length}
            resultCapped={browse.length >= 60}
            onChange={(next) => router.push(filtersToQuery(next), { scroll: false })}
          />
        </div>
        {filtering &&
          (browse.length === 0 ? (
            <div className="aks-card mt-6 px-6 py-16 text-center">
              <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
                ❦
              </p>
              <p className="mt-3 font-semibold text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
            </div>
          ) : (
            <div className="aks-stagger mt-6 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 sm:gap-x-5 lg:grid-cols-5 lg:gap-x-6">
              {browse.map((novel) => (
                <NovelCard key={novel.id} novel={novel} />
              ))}
            </div>
          ))}
      </Reveal>

      {!filtering && (
        <>
          <CategorySection
            id="popular"
            title={t.popular}
            viewAllHref="/?browse=1"
            novels={popularPicks}
            ranked
          />
          {/* No view-all: editor picks are a curated subset, and the
              rating-sorted grid is already Top Rated below. */}
          <CategorySection title={t.editorPick} novels={editorPicks} />
          <CategorySection
            title={t.completedPicks}
            viewAllHref="/?status=completed&sort=rating"
            novels={completedPicks}
          />
          <CategorySection title={t.topRated} viewAllHref="/?sort=rating" novels={topRated} />

          {(
            <Reveal ariaLabel={t.exploreGenres} className="mt-14">
              <SectionHeading title={t.exploreGenres} />
              <div className="aks-stagger mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-5">
                {GENRES.map((genre) => (
                  <Link
                    key={genre}
                    href={`/?genre=${genre}`}
                    className="group relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-3xl bg-ice-soft p-4 ring-1 ring-ice-deep/10 transition duration-300 hover:-translate-y-1 hover:bg-ice/25 hover:shadow-lift hover:ring-ice/40 active:scale-[0.99] dark:bg-graphite-surface dark:ring-white/10 dark:hover:bg-ice/15 sm:p-5"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-8 -right-8 h-24 w-24 rounded-full border-[12px] border-ice/25 transition duration-300 group-hover:border-ice/40 dark:border-ice/15"
                    />
                    <span className="relative flex items-start justify-between gap-2">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ice text-navy-deeper shadow-accent transition duration-300 group-hover:-rotate-6 group-hover:scale-105">
                        <GenreIcon genre={genre} />
                      </span>
                      <span
                        aria-hidden="true"
                        className="font-bold text-ice-deep/50 transition duration-300 group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-ice-bright/60 dark:group-hover:text-ice-bright"
                      >
                        →
                      </span>
                    </span>
                    <span className="relative mt-3 block">
                      <span className="block font-display text-[17px] font-bold text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                        {genreLabel(t, genre)}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </Reveal>
          )}

          {top10.length > 0 && (
            <Reveal ariaLabel={t.top10Ranking} className="mt-14">
              <SectionHeading title={t.top10Ranking} viewAllHref="/?browse=1" />
              <div className="aks-card aks-stagger mt-6 grid gap-x-8 p-2 sm:p-3 lg:grid-cols-2">
                {[top10.slice(0, 5), top10.slice(5, 10)].map((column, col) =>
                  column.length === 0 ? null : (
                    <ol key={col} start={col * 5 + 1} className="min-w-0">
                      {column.map((novel, i) => (
                        <li key={novel.id}>
                          <RankingRow novel={novel} rank={col * 5 + i + 1} />
                        </li>
                      ))}
                    </ol>
                  ),
                )}
              </div>
            </Reveal>
          )}
        </>
      )}

      {!filtering && (
        <CategorySection
          id="updated"
          title={t.recentlyUpdated}
          viewAllHref="/?sort=updated"
          novels={recentlyUpdatedPicks}
        />
      )}

      {!filtering && (
        <Reveal
          ariaLabel={t.marketplaceCtaTitle}
          className="relative mt-14 overflow-hidden rounded-3xl bg-ice-soft px-6 py-10 ring-1 ring-ice-deep/10 dark:bg-graphite-surface dark:ring-white/10 sm:px-10"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full border-[24px] border-ice/25 dark:border-ice/15"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full border-[18px] border-ice/20 dark:border-ice/10"
          />
          <div className="relative grid items-center gap-7 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink dark:text-white sm:text-3xl">
                {t.marketplaceCtaTitle}
              </h2>
              <p className="mt-2 max-w-2xl leading-relaxed text-ink/75 dark:text-white/75">
                {t.marketplaceCtaBody}
              </p>
              <Link
                href="/marketplace"
                className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-full bg-ice px-6 font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
              >
                {t.marketplaceCtaButton} →
              </Link>
            </div>
            <ul className="grid gap-2.5">
              {[
                { label: t.mpTranslator, desc: t.studioRoleTranslatorDesc },
                { label: t.mpTypeEditor, desc: t.studioRoleEditorDesc },
                { label: t.studioRoleIllustrator, desc: t.studioRoleIllustratorDesc },
              ].map((role) => (
                <li
                  key={role.label}
                  className="flex items-center gap-3 rounded-2xl bg-white/80 px-4 py-3 ring-1 ring-ice-deep/10 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift dark:bg-white/5 dark:ring-white/10"
                >
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rotate-45 bg-ice" />
                  <span className="min-w-0">
                    <span className="block font-display text-[15px] font-extrabold text-ink dark:text-white">
                      {role.label}
                    </span>
                    <span className="block truncate text-[13px] font-semibold text-ink/60 dark:text-white/60">
                      {role.desc}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      )}
    </div>
  );
}
