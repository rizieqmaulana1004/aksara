import { BrowseClient } from "@/components/BrowseClient";
import { fetchBrowseNovels, fetchTagsWithSource } from "@/lib/api";
import {
  parseBrowseFilters,
  type BrowseSearchParams,
} from "@/lib/browseParams";

// Full catalogue browse (audit 2026-12-16): classification filters
// come from searchParams, so filtered views are shareable URLs.
// Every fetch falls back to labeled mock data when the API is
// unreachable, so this page also builds/renders with no backend.
export const dynamic = "force-dynamic";

export default async function JelajahiPage({
  searchParams,
}: {
  searchParams: Promise<BrowseSearchParams>;
}) {
  const filters = parseBrowseFilters(await searchParams);
  const [browse, tags] = await Promise.all([
    fetchBrowseNovels(filters),
    fetchTagsWithSource(),
  ]);
  return (
    <BrowseClient
      browse={browse.novels}
      filters={filters}
      facets={tags.facets}
      mockParts={{
        browse: browse.source === "mock",
        tags: tags.source === "mock",
      }}
    />
  );
}
