import { redirect } from "next/navigation";
import { HomeClient } from "@/components/HomeClient";
import {
  fetchBrowseNovels,
  fetchHeroSlidesWithSource,
  fetchHomeFeed,
  fetchTagsWithSource,
} from "@/lib/api";
import {
  browseFiltersToHref,
  hasBrowseParams,
  parseBrowseFilters,
  type BrowseSearchParams,
} from "@/lib/browseParams";

// Slim home (audit 2026-12-16): Hero + Peringkat 10 + Genre + CTA.
// The catalogue + classification filters live on /jelajahi; legacy
// browse URLs (/?genre=…, /?q=…, /?browse=1, old view-all links)
// redirect there with their filters intact instead of rendering a
// dead filter zone on the home page.
export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<BrowseSearchParams>;
}) {
  const params = await searchParams;
  if (hasBrowseParams(params)) {
    redirect(browseFiltersToHref(parseBrowseFilters(params)));
  }
  const [feed, catalog, tags, hero] = await Promise.all([
    fetchHomeFeed(),
    fetchBrowseNovels({ sort: "popular" }),
    fetchTagsWithSource(),
    fetchHeroSlidesWithSource(),
  ]);
  return (
    <HomeClient
      feed={feed}
      catalog={catalog.novels}
      facets={tags.facets}
      promoSlides={hero.slides}
      mockParts={{
        catalog: catalog.source === "mock",
        tags: tags.source === "mock",
        hero: hero.source === "fallback",
      }}
    />
  );
}
