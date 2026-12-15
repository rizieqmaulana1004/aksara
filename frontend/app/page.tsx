import type { BrowseFilters } from "@/components/FilterBar";
import { HomeClient } from "@/components/HomeClient";
import type { NovelSort } from "@/lib/api";
import {
  fetchBrowseNovels,
  fetchHeroSlidesWithSource,
  fetchHomeFeed,
  fetchTagsWithSource,
} from "@/lib/api";
import type { Language } from "@/lib/mock";

// Always re-query the API per request (classification filters come from
// searchParams, so filtered views are shareable URLs). Every fetch falls
// back to mock data when the API is unreachable, so this page also
// builds/renders with no backend running.
export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{
    q?: string;
    genre?: string;
    language?: string;
    status?: string;
    country?: string;
    tags?: string;
    sort?: string;
    browse?: string;
  }>;
}

function parseFilters(params: Awaited<HomePageProps["searchParams"]>): BrowseFilters {
  // NOTE: do not spread EMPTY_FILTERS here — FilterBar is a client
  // component, so its exports are client references on the server and
  // spreading one yields {} (sort undefined => homepage stuck filtering).
  const filters: BrowseFilters = { tags: [], sort: "popular" };
  const q = params.q?.trim().slice(0, 80);
  if (q) filters.q = q;
  // Genres are admin-managed taxonomy; accept any well-formed slug.
  if (params.genre && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(params.genre)) {
    filters.genre = params.genre;
  }
  if (params.language === "id" || params.language === "en") {
    filters.language = params.language as Language;
  }
  if (
    params.status === "ongoing" ||
    params.status === "completed" ||
    params.status === "hiatus"
  ) {
    filters.status = params.status;
  }
  if (params.country && /^[A-Za-z]{2}$/.test(params.country)) {
    filters.country = params.country.toUpperCase();
  }
  if (params.tags) {
    filters.tags = params.tags
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))
      .slice(0, 30);
  }
  if (params.browse === "1") filters.browseAll = true;
  if (
    params.sort === "popular" ||
    params.sort === "latest" ||
    params.sort === "rating" ||
    params.sort === "updated"
  ) {
    filters.sort = params.sort as NovelSort;
  }
  return filters;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const filters = parseFilters(await searchParams);
  // Default view: browse IS the unfiltered popular catalog — one
  // fetch serves both instead of two identical API round-trips
  // (browseAll only changes layout, not the query). Everything
  // still starts in parallel; nothing waits on anything else.
  const isDefaultBrowse =
    !filters.q &&
    !filters.genre &&
    !filters.language &&
    !filters.status &&
    !filters.country &&
    filters.tags.length === 0 &&
    filters.sort === "popular";
  const browsePromise = fetchBrowseNovels(filters);
  const [feed, browse, catalog, tags, hero] = await Promise.all([
    fetchHomeFeed(),
    browsePromise,
    isDefaultBrowse ? browsePromise : fetchBrowseNovels({ sort: "popular" }),
    fetchTagsWithSource(),
    fetchHeroSlidesWithSource(),
  ]);
  return (
    <HomeClient
      feed={feed}
      browse={browse.novels}
      catalog={catalog.novels}
      filters={filters}
      facets={tags.facets}
      promoSlides={hero.slides}
      mockParts={{
        browse: browse.source === "mock",
        catalog: catalog.source === "mock",
        tags: tags.source === "mock",
        hero: hero.source === "fallback",
      }}
    />
  );
}
