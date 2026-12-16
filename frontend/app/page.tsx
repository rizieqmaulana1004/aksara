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

// Rich home: Hero + Peringkat 10 + Populer + Pilihan Editor +
// Tamat + Rating + Baru Diperbarui + Genre + Pasar Kerja CTA,
// de-duplicated across sections in HomeClient. Each row fetches
// its own sort/filter candidate list below. The catalogue +
// classification filters live on /jelajahi; legacy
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
  const [feed, catalog, completed, topRated, recentlyUpdated, tags, hero] =
    await Promise.all([
      fetchHomeFeed(),
      fetchBrowseNovels({ sort: "popular" }),
      fetchBrowseNovels({ status: "completed", sort: "popular" }),
      fetchBrowseNovels({ sort: "rating" }),
      fetchBrowseNovels({ sort: "updated" }),
      fetchTagsWithSource(),
      fetchHeroSlidesWithSource(),
    ]);
  return (
    <HomeClient
      feed={feed}
      catalog={catalog.novels}
      candidates={{
        completed: completed.novels,
        topRated: topRated.novels,
        recentlyUpdated: recentlyUpdated.novels,
      }}
      facets={tags.facets}
      promoSlides={hero.slides}
      mockParts={{
        catalog: [catalog, completed, topRated, recentlyUpdated].some(
          (part) => part.source === "mock",
        ),
        tags: tags.source === "mock",
        hero: hero.source === "fallback",
      }}
    />
  );
}
