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
import { GENRES, likeRatingOf, type HomeFeed, type Novel } from "@/lib/mock";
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
          className="mb-0.5 inline-flex min-h-[40px] shrink-0 items-center text-sm font-bold text-ice-deep transition hover:underline dark:text-ice-bright"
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

/** Top-10 row: rank + cover + title only; click opens quick view. */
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
        coverUrl={novel.coverUrl}
        coverTone={novel.coverTone}
        bare
        alt=""
        className="aspect-[3/4] w-10 shrink-0"
      />
      <span className="line-clamp-2 min-w-0 flex-1 font-display text-[16px] font-bold leading-snug text-navy transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
        {novel.title}
      </span>
    </button>
  );
}

export function HomeClient({ feed, browse, catalog, filters, facets, promoSlides }: HomeClientProps) {
  const { t } = useI18n();
  const router = useRouter();
  const featured = feed.featured;
  const filtering = activeFilterCount(filters) > 0 || filters.sort !== "popular";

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
  const genreCounts = GENRES.map((genre) => ({
    genre,
    count: catalog.filter((n) => n.genre === genre).length,
  })).filter((g) => g.count > 0);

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
            viewAllHref="/?sort=popular"
            novels={popularPicks}
            ranked
          />
          <CategorySection title={t.editorPick} viewAllHref="/?sort=rating" novels={editorPicks} />
          <CategorySection
            title={t.completedPicks}
            viewAllHref="/?status=completed&sort=rating"
            novels={completedPicks}
          />
          <CategorySection title={t.topRated} viewAllHref="/?sort=rating" novels={topRated} />

          {genreCounts.length > 0 && (
            <Reveal ariaLabel={t.exploreGenres} className="mt-14">
              <SectionHeading title={t.exploreGenres} />
              <div className="aks-stagger mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5 lg:gap-6">
                {genreCounts.map(({ genre, count }) => (
                  <Link
                    key={genre}
                    href={`/?genre=${genre}`}
                    className="group flex min-h-[72px] flex-col justify-center rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 transition duration-300 hover:-translate-y-1 hover:bg-ice/25 hover:shadow-lift hover:ring-ice/40 active:scale-[0.99] dark:bg-graphite-surface dark:ring-white/10 dark:hover:bg-ice/15"
                  >
                    <span className="font-display text-[17px] font-bold text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                      {genreLabel(t, genre)}
                    </span>
                    <span className="mt-0.5 text-[13px] font-semibold text-ink/55 dark:text-white/55">
                      {t.genreNovelCount.replace("{count}", String(count))}
                    </span>
                  </Link>
                ))}
              </div>
            </Reveal>
          )}

          {top10.length > 0 && (
            <Reveal ariaLabel={t.top10Ranking} className="mt-14">
              <SectionHeading title={t.top10Ranking} viewAllHref="/?sort=popular" />
              <ol className="aks-card aks-stagger mt-6 grid gap-x-8 p-2 sm:p-3 lg:grid-cols-2">
                {top10.map((novel, i) => (
                  <li key={novel.id}>
                    <RankingRow novel={novel} rank={i + 1} />
                  </li>
                ))}
              </ol>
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
          className="mt-14 overflow-hidden rounded-3xl bg-ice-soft px-6 py-10 ring-1 ring-ice-deep/10 dark:bg-graphite-surface dark:ring-white/10 sm:px-10"
        >
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink dark:text-white sm:text-3xl">
                {t.marketplaceCtaTitle}
              </h2>
              <p className="mt-2 leading-relaxed text-ink/75 dark:text-white/75">
                {t.marketplaceCtaBody}
              </p>
            </div>
            <Link
              href="/marketplace"
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-full bg-ice px-6 font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
            >
              {t.marketplaceCtaButton} →
            </Link>
          </div>
        </Reveal>
      )}
    </div>
  );
}
