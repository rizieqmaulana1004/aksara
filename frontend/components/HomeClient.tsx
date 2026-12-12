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
import type { PromoSlide } from "@/lib/heroSlides";
import { formatCount, genreLabel, relativeTime, useI18n } from "@/lib/i18n";
import { GENRES, type HomeFeed, type Novel } from "@/lib/mock";
import { tagLabel, type TagFacet } from "@/lib/tags";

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

function RailSection({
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
    <section id={id} aria-label={title} className="mt-14 scroll-mt-28">
      <SectionHeading title={title} viewAllHref={viewAllHref} />
      <div className="aks-rail -mx-4 mt-6 flex gap-4 overflow-x-auto px-4 pb-3 pt-2 sm:-mx-6 sm:gap-6 sm:px-6 lg:-mx-8 lg:px-8">
        {novels.map((novel, i) => (
          <NovelCard
            key={novel.id}
            novel={novel}
            rank={ranked ? i + 1 : undefined}
            rail
          />
        ))}
      </div>
    </section>
  );
}

function NovelCard({ novel, rank, rail = false }: { novel: Novel; rank?: number; rail?: boolean }) {
  const { t, lang } = useI18n();
  return (
    <article className={`group ${rail ? "w-36 shrink-0 snap-start sm:w-48" : "min-w-0"}`}>
      <Link href={`/novel/${novel.slug}`} className="block">
        <span className="relative block transition duration-300 ease-out group-hover:-translate-y-0.5">
          <NovelCover
            title={novel.title}
            author={novel.author.displayName}
            coverUrl={novel.coverUrl}
            coverTone={novel.coverTone}
            className="aspect-[3/4] w-full"
          />
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className="absolute -left-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ice font-display text-sm font-extrabold text-navy-deeper shadow-accent ring-2 ring-white dark:ring-graphite"
            >
              {rank}
            </span>
          )}
          <span className="absolute right-2 top-2 rounded-full bg-navy-deeper/75 px-2 py-0.5 text-[11px] font-extrabold text-ice-bright backdrop-blur">
            ★ {novel.ratingAvg.toFixed(1)}
          </span>
        </span>
        <h3 className="mt-3 line-clamp-2 font-display text-[17px] font-bold leading-snug text-navy dark:text-white transition group-hover:text-ice-deep dark:group-hover:text-ice-bright">
          {novel.title}
        </h3>
      </Link>
      <p className="mt-0.5 truncate text-sm font-semibold text-ink/65 dark:text-white/65">
        {t.by} {novel.author.displayName}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-ink/55 dark:text-white/55">
        <span className="rounded-full bg-ice-soft dark:bg-white/10 px-2 py-0.5 text-navy dark:text-white">
          {genreLabel(t, novel.genre)}
        </span>
        <span>{novel.language.toUpperCase()}</span>
        <span aria-hidden="true">·</span>
        <span>
          {formatCount(novel.readsCount, lang)} {t.reads}
        </span>
      </p>
      {novel.tags.length > 0 && (
        <p className="mt-1.5 flex flex-wrap gap-1">
          {novel.tags.slice(0, 3).map((tag) => (
            <span
              key={tag.slug}
              className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold text-ink/55 ring-1 ring-ice-deep/15 dark:text-white/55 dark:ring-white/15"
            >
              {tagLabel(tag, lang)}
            </span>
          ))}
        </p>
      )}
      {novel.latestChapterNumber !== null && (
        <p className="mt-1.5 truncate text-xs font-bold text-ice-deep dark:text-ice-bright">
          {t.chapter} {novel.latestChapterNumber}
          {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""}
        </p>
      )}
    </article>
  );
}

export function HomeClient({ feed, browse, catalog, filters, facets, promoSlides }: HomeClientProps) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const featured = feed.featured;
  const filtering = activeFilterCount(filters) > 0 || filters.sort !== "popular";

  // Homepage sections derived from the unfiltered catalog.
  const editorPicks = [...catalog]
    .filter((n) => n.ratingAvg >= 4.8)
    .sort((a, b) => b.readsCount - a.readsCount)
    .slice(0, 8);
  const completedPicks = catalog
    .filter((n) => n.status === "completed")
    .sort((a, b) => b.ratingAvg - a.ratingAvg || b.readsCount - a.readsCount)
    .slice(0, 8);
  const topRated = [...catalog]
    .sort((a, b) => b.ratingAvg - a.ratingAvg || b.readsCount - a.readsCount)
    .slice(0, 8);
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
    <div className="animate-fade-up pb-4">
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
      <section aria-label={t.browseTitle} className="mt-12">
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
            <div className="aks-card mt-8 px-6 py-16 text-center">
              <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
                ❦
              </p>
              <p className="mt-3 font-semibold text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
              {browse.map((novel) => (
                <NovelCard key={novel.id} novel={novel} />
              ))}
            </div>
          ))}
      </section>

      {!filtering && (
        <>
          <RailSection
            id="popular"
            title={t.popular}
            viewAllHref="/?sort=popular"
            novels={feed.popular}
            ranked
          />
          <RailSection title={t.editorPick} viewAllHref="/?sort=rating" novels={editorPicks} />
          <RailSection
            title={t.completedPicks}
            viewAllHref="/?status=completed&sort=rating"
            novels={completedPicks}
          />
          <RailSection title={t.topRated} viewAllHref="/?sort=rating" novels={topRated} />

          {genreCounts.length > 0 && (
            <section aria-label={t.exploreGenres} className="mt-14">
              <SectionHeading title={t.exploreGenres} />
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {genreCounts.map(({ genre, count }) => (
                  <Link
                    key={genre}
                    href={`/?genre=${genre}`}
                    className="group flex min-h-[72px] flex-col justify-center rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 transition hover:bg-ice/25 hover:ring-ice/40 active:scale-[0.99] dark:bg-graphite-surface dark:ring-white/10 dark:hover:bg-ice/15"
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
            </section>
          )}

          {top10.length > 0 && (
            <section aria-label={t.top10Ranking} className="mt-14">
              <SectionHeading title={t.top10Ranking} viewAllHref="/?sort=popular" />
              <ol className="aks-card mt-6 grid gap-x-8 p-2 sm:p-3 lg:grid-cols-2">
                {top10.map((novel, i) => (
                  <li key={novel.id}>
                    <Link
                      href={`/novel/${novel.slug}`}
                      className="group flex min-h-[64px] items-center gap-3.5 rounded-2xl px-3 py-2 transition hover:bg-ice-soft/70 dark:hover:bg-white/5"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-8 shrink-0 text-center font-display text-2xl font-extrabold ${
                          i < 3
                            ? "text-ice-deep dark:text-ice-bright"
                            : "text-ink/30 dark:text-white/30"
                        }`}
                      >
                        {i + 1}
                      </span>
                      <NovelCover
                        title={novel.title}
                        coverUrl={novel.coverUrl}
                        coverTone={novel.coverTone}
                        bare
                        className="aspect-[3/4] w-10 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-[16px] font-bold text-navy transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                          {novel.title}
                        </span>
                        <span className="block truncate text-[13px] font-semibold text-ink/55 dark:text-white/55">
                          {novel.author.displayName} · {genreLabel(t, novel.genre)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-extrabold text-ice-deep dark:text-ice-bright">
                          ★ {novel.ratingAvg.toFixed(1)}
                        </span>
                        <span className="block text-xs font-semibold text-ink/50 dark:text-white/50">
                          {formatCount(novel.readsCount, lang)} {t.reads}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}

      {!filtering && feed.recentlyUpdated.length > 0 && (
        <section id="updated" aria-label={t.recentlyUpdated} className="mt-12 scroll-mt-28">
          <SectionHeading title={t.recentlyUpdated} />
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {feed.recentlyUpdated.map((novel) => (
              <li
                key={novel.id}
                className="aks-card group p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex gap-4">
                  <Link
                    href={`/novel/${novel.slug}`}
                    className="w-[4.5rem] shrink-0 transition duration-300 group-hover:-translate-y-0.5"
                  >
                    <NovelCover
                      title={novel.title}
                      coverUrl={novel.coverUrl}
                      coverTone={novel.coverTone}
                      className="aspect-[3/4] w-full"
                      bare
                    />
                  </Link>
                  <div className="min-w-0 py-0.5">
                    <Link href={`/novel/${novel.slug}`}>
                      <h3 className="line-clamp-1 font-display text-lg font-bold text-navy dark:text-white transition group-hover:text-ice-deep dark:group-hover:text-ice-bright">
                        {novel.title}
                      </h3>
                    </Link>
                    <p className="mt-0.5 truncate text-sm font-semibold text-ink/65 dark:text-white/65">
                      {t.by} {novel.author.displayName} · {genreLabel(t, novel.genre)}
                    </p>
                    {novel.latestChapterNumber !== null && (
                      <Link
                        href={`/novel/${novel.slug}/chapter/${novel.latestChapterNumber}`}
                        className="mt-2 block truncate text-sm font-extrabold text-ice-deep dark:text-ice-bright hover:underline"
                      >
                        {t.chapter} {novel.latestChapterNumber}
                        {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""}
                      </Link>
                    )}
                    <p className="mt-1 text-xs font-semibold text-ink/50 dark:text-white/50">
                      {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!filtering && (
        <section
          aria-label={t.marketplaceCtaTitle}
          className="mt-16 overflow-hidden rounded-3xl bg-ice-soft px-6 py-10 ring-1 ring-ice-deep/10 dark:bg-graphite-surface dark:ring-white/10 sm:px-10"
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
        </section>
      )}
    </div>
  );
}
