"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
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
import { fetchBrowseNovels, fetchHomeFeed } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PromoSlide } from "@/lib/heroSlides";
import { allocateHomeSections } from "@/lib/homeSections";
import { genreLabel, useI18n } from "@/lib/i18n";
import { likeRatingOf, type Genre, type HomeFeed, type Novel } from "@/lib/mock";
import { genreOptionsFromFacets, tagLabel, type TagFacet } from "@/lib/tags";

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
  /** Which sections fell back to sample data (API unreachable), so
   *  the fallback is labeled instead of passing as real content. */
  mockParts: {
    browse: boolean;
    catalog: boolean;
    tags: boolean;
    hero: boolean;
  };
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
  count,
  viewAllHref,
}: {
  title: string;
  /** Inline count beside the title — a number, not a badge. */
  count?: number;
  viewAllHref?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-end gap-4">
      <h2 className="aks-section-title">
        {title}
        {count !== undefined && count > 0 && (
          <span className="ml-2.5 align-middle font-body text-[13px] font-bold tabular-nums text-ice-deep dark:text-ice-bright">
            {` ${count} ${t.fixNovels}`}
          </span>
        )}
      </h2>
      <span
        aria-hidden="true"
        className="mb-2 hidden h-px flex-1 bg-ice-soft dark:bg-white/15 sm:block"
      />
      {viewAllHref && (
        <Link
          href={viewAllHref}
          className="inline-flex min-h-[44px] shrink-0 items-center text-sm font-bold text-ice-deep transition hover:underline dark:text-ice-bright"
        >
          {`${t.viewAll} →`}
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
    <Reveal id={id} ariaLabel={title} className="mt-10 scroll-mt-28 sm:mt-14">
      <SectionHeading title={title} count={novels.length} viewAllHref={viewAllHref} />
      <div className="aks-stagger mt-6 grid grid-cols-2 gap-x-4 gap-y-6 min-[480px]:grid-cols-3 sm:grid-cols-4 sm:gap-x-6 lg:grid-cols-5">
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

// Icons for the canonical genres; admin-added genres get a book icon.
const GENRE_ICON_PATHS: Record<string, string> = {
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

const FALLBACK_GENRE_ICON =
  "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Zm0 0A2.5 2.5 0 0 0 6.5 22H20v-5";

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
      <path d={GENRE_ICON_PATHS[genre] ?? FALLBACK_GENRE_ICON} />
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
      className="group flex w-full items-center gap-4 rounded-lg px-3 py-2.5 text-left transition duration-200 hover:translate-x-1 hover:bg-ice-soft/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:hover:bg-white/5"
    >
      <span
        aria-hidden="true"
        className={`w-8 shrink-0 text-center font-reader text-[26px] font-semibold tabular-nums leading-none ${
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
        className="aspect-[3/4] w-12 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-display text-[16px] font-bold leading-snug text-navy transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
          {novel.title}
        </span>{" "}
        <span className="mt-0.5 block truncate text-[13px] font-semibold text-ink/55 dark:text-white/55">
          {`${novel.author.displayName} · ${genreLabel(t, novel.genre)}`}
        </span>
      </span>
    </button>
  );
}

export function HomeClient({ feed: ssrFeed, browse: ssrBrowse, catalog: ssrCatalog, filters, facets, promoSlides, mockParts: ssrMockParts }: HomeClientProps) {
  const { t, lang } = useI18n();
  // Browser tab follows the UI language (static metadata is ID-only).
  useEffect(() => {
    document.title = t.homeTabTitle;
  }, [t]);
  const router = useRouter();
  const { user } = useAuth();

  // SSR is anonymous, so 18+ stories are absent from the props. A
  // viewer who opted in to adult content re-fetches feed/browse/
  // catalog in the browser (those calls now carry the token, and
  // the hero novel slides derive from the feed). Guests and
  // opted-out viewers never refetch. The live result is keyed to
  // account + filters and only used while the opt-in stays on, so
  // logging out or turning it off falls straight back to the
  // anonymous SSR data; a failed or mock-fallback refetch likewise
  // keeps the SSR data instead of replacing real content.
  const showAdult = user?.showAdultContent === true;
  const filtersKey = filtersToQuery(filters);
  const liveKey = showAdult && user ? `${user.id}|${filtersKey}` : null;
  const [live, setLive] = useState<{
    key: string;
    feed: HomeFeed;
    browse: Novel[];
    catalog: Novel[];
  } | null>(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  useEffect(() => {
    if (!liveKey || live?.key === liveKey) return;
    let cancelled = false;
    const current = filtersRef.current;
    const isDefaultBrowse =
      !current.q &&
      !current.genre &&
      !current.language &&
      !current.status &&
      !current.country &&
      current.tags.length === 0 &&
      current.sort === "popular";
    const browsePromise = fetchBrowseNovels(current);
    Promise.all([
      fetchHomeFeed(),
      browsePromise,
      isDefaultBrowse
        ? browsePromise
        : fetchBrowseNovels({ sort: "popular" }),
    ])
      .then(([nextFeed, nextBrowse, nextCatalog]) => {
        if (cancelled) return;
        if (
          nextFeed.source !== "api" ||
          nextBrowse.source !== "api" ||
          nextCatalog.source !== "api"
        ) {
          return; // mock fallback: keep the labeled SSR data
        }
        setLive({
          key: liveKey,
          feed: nextFeed,
          browse: nextBrowse.novels,
          catalog: nextCatalog.novels,
        });
      })
      .catch(() => {
        // Keep the SSR data; the homepage must not break over this.
      });
    return () => {
      cancelled = true;
    };
  }, [liveKey, live?.key]);

  const liveActive = liveKey !== null && live?.key === liveKey ? live : null;
  const feed = liveActive?.feed ?? ssrFeed;
  const browse = liveActive?.browse ?? ssrBrowse;
  const catalog = liveActive?.catalog ?? ssrCatalog;
  const mockParts = liveActive
    ? { ...ssrMockParts, browse: false, catalog: false }
    : ssrMockParts;
  const featured = feed.featured;
  const filtering =
    activeFilterCount(filters) > 0 || filters.sort !== "popular" || Boolean(filters.browseAll);

  // Hero carousel = promo space: top novels interleaved with promo slides
  // (event, marketplace, custom). Promos are admin-managed via the API
  // (fetchHeroSlidesWithSource in lib/api.ts, PROMO_SLIDES fallback
  // when offline — labeled in the mock-parts notice above).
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

  // Homepage sections: each section ranks the unfiltered catalog its
  // own way, then allocateHomeSections claims titles across sections
  // so no book repeats from row to row (Top 10 claims first so its
  // ranks stay honest; thin rows on a small catalog drop instead of
  // padding with repeats). Catalog arrives popularity-sorted.
  const ratingOf = (n: Novel) => likeRatingOf(n) ?? n.ratingAvg;
  const byRating = (a: Novel, b: Novel) =>
    ratingOf(b) - ratingOf(a) || b.readsCount - a.readsCount;
  const sections = allocateHomeSections({
    top10: [...catalog].sort((a, b) => b.readsCount - a.readsCount),
    hero: heroNovels,
    popular: catalog,
    editorPicks: [...catalog]
      .filter((n) => ratingOf(n) >= 4.6)
      .sort((a, b) => b.readsCount - a.readsCount),
    completed: catalog.filter((n) => n.status === "completed").sort(byRating),
    topRated: [...catalog].sort(byRating),
    recentlyUpdated: [...catalog].sort(
      (a, b) =>
        +new Date(b.latestChapterPublishedAt ?? b.updatedAt) -
        +new Date(a.latestChapterPublishedAt ?? a.updatedAt),
    ),
  });
  const {
    top10,
    popular: popularPicks,
    editorPicks,
    completed: completedPicks,
    topRated,
    recentlyUpdated: recentlyUpdatedPicks,
  } = sections;
  // Genre tiles list the admin-managed genres (taxonomy facet
  // "genre" from GET /tags, DB labels; canonical fallback offline).
  // No per-genre counts: the catalogue fetch is capped (limit 60),
  // so counts derived from it would understate the real totals.
  const genreOptions = genreOptionsFromFacets(facets);

  return (
    <div className="pb-4">
      <h1 className="sr-only">
        {t.footerTagline}
      </h1>
      {(() => {
        const parts = [
          feed.source === "mock" ? t.mockPartFeed : null,
          mockParts.browse ? t.mockPartBrowse : null,
          mockParts.catalog ? t.mockPartCatalog : null,
          mockParts.tags ? t.mockPartTags : null,
          mockParts.hero ? t.mockPartHero : null,
        ].filter(Boolean);
        if (parts.length === 0) return null;
        return (
          <p
            role="status"
            className="mt-4 rounded-lg border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-3 text-sm font-semibold text-ice-deep dark:text-ice-bright"
          >
            {t.mockPartsNotice.replace("{parts}", parts.join(", "))}
          </p>
        );
      })()}

      {!featured && (
        <div className="aks-card mt-12 px-5 py-12 text-center">
          <p className="font-reader text-lg italic text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
        </div>
      )}

      {featured && <HeroCarousel slides={heroSlides} />}

      {/* Classification browse: one clean filter bar + results grid */}
      <Reveal id="browse" ariaLabel={t.browseTitle} className="mt-10 scroll-mt-28 sm:mt-14">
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
            <div className="aks-card mt-6 px-5 py-12 text-center">
              <p className="font-reader text-lg italic text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
            </div>
          ) : (
            <div className="aks-stagger mt-6 grid grid-cols-2 gap-x-4 gap-y-6 min-[480px]:grid-cols-3 sm:grid-cols-4 sm:gap-x-6 lg:grid-cols-5">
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
            <Reveal ariaLabel={t.exploreGenres} className="mt-10 sm:mt-14">
              <SectionHeading title={t.exploreGenres} />
              <ul className="aks-stagger mt-4 grid border-t border-ice-deep/15 dark:border-white/10 sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-3">
                {genreOptions.map((genre) => (
                  <li key={genre.slug} className="border-b border-ice-deep/10 dark:border-white/[0.07]">
                    <Link
                      href={`/?genre=${genre.slug}#browse`}
                      aria-current={filters.genre === genre.slug ? "true" : undefined}
                      className={`group flex min-h-[56px] items-center gap-3.5 py-2 transition hover:bg-ice-soft/50 dark:hover:bg-white/5 ${filters.genre === genre.slug ? "bg-ice-soft/70 dark:bg-white/10" : ""}`}
                    >
                      <span className="shrink-0 text-ice-deep transition group-hover:text-ice-calm dark:text-ice-bright">
                        <GenreIcon genre={genre.slug} />
                      </span>
                      <span className="min-w-0 flex-1 break-words font-display text-[16px] font-bold leading-snug text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                        {tagLabel(genre, lang)}
                      </span>
                      <span aria-hidden="true" className="shrink-0 font-bold text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-white/30 dark:group-hover:text-ice-bright">{" →"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Reveal>
          )}

          {top10.length > 0 && (
            <Reveal ariaLabel={t.top10Ranking} className="mt-10 sm:mt-14">
              <SectionHeading title={t.top10Ranking} viewAllHref="/?browse=1" />
              <div className="aks-stagger mt-4 grid gap-x-10 border-y border-ice-deep/15 py-2 dark:border-white/10 lg:grid-cols-2">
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
          className="mt-12 border-y-2 border-ice-deep/70 py-7 dark:border-ice-bright/60 sm:mt-16 sm:py-10"
        >
          <div className="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
            <div className="min-w-0">
              <h2 className="max-w-xl font-reader text-[28px] font-semibold leading-tight text-balance text-ink dark:text-white sm:text-[32px]">
                {t.marketplaceCtaTitle}
              </h2>
              <p className="mt-3 max-w-2xl leading-relaxed text-ink/75 dark:text-white/75">
                {t.marketplaceCtaBody}
              </p>
              {/* Mobile: full-width stacked buttons — side by side
                  squeezed both labels into narrow wrapped columns. */}
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                <Link
                  href="/marketplace"
                  className="aks-btn-primary w-full text-center leading-snug sm:w-auto"
                >
                  {`${t.marketplaceCtaButton} →`}
                </Link>
                <Link
                  href="/marketplace/new"
                  className="aks-btn-secondary min-h-[44px] w-full text-center leading-snug sm:w-auto"
                >
                  {t.mpPostJob}
                </Link>
              </div>
            </div>
            <ul className="divide-y divide-ice-deep/15 border-t border-ice-deep/15 dark:divide-white/10 dark:border-white/10 lg:border-t-0">
              {[
                { label: t.mpTranslator, desc: t.studioRoleTranslatorDesc, href: "/studio/translator" },
                { label: t.mpTypeEditor, desc: t.studioRoleEditorDesc, href: "/studio/editor" },
                { label: t.studioRoleIllustrator, desc: t.studioRoleIllustratorDesc, href: "/studio/illustrator" },
                { label: t.studioRoleVoice, desc: t.studioRoleVoiceDesc, href: "/studio/voice" },
              ].map((role, i) => (
                <li key={role.label}>
                  <Link href={role.href} className="group flex min-h-[56px] items-center gap-3.5 py-3">
                    <span
                      aria-hidden="true"
                      className="w-7 shrink-0 font-display text-sm font-extrabold tabular-nums text-ice-deep dark:text-ice-bright"
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[16px] font-bold leading-snug text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                        {role.label}
                      </span>{" "}
                      <span className="mt-0.5 block break-words text-[13.5px] font-medium leading-relaxed text-ink/60 dark:text-white/60">
                        {role.desc}
                      </span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 font-bold text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-white/30 dark:group-hover:text-ice-bright">{" →"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      )}
    </div>
  );
}
