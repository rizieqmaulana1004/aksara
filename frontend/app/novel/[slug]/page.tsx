import { NovelDetailClient, NovelNotFound } from "@/components/NovelDetailClient";
import { fetchNovelDetail } from "@/lib/api";

export const dynamic = "force-dynamic";

interface NovelPageProps {
  params: Promise<{ slug: string }>;
}

export default async function NovelPage({ params }: NovelPageProps) {
  const { slug } = await params;
  let detail = null;
  try {
    detail = await fetchNovelDetail(slug);
  } catch {
    // Unexpected API error (non-404 4xx): show the graceful not-found state
    // rather than crashing the page.
    detail = null;
  }
  if (!detail) return <NovelNotFound />;
  return <NovelDetailClient detail={detail} />;
}
