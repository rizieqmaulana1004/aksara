import type { Metadata } from "next";
import { cache } from "react";
import { NovelDetailClient, NovelNotFound } from "@/components/NovelDetailClient";
import { fetchNovelDetail } from "@/lib/api";

export const dynamic = "force-dynamic";

interface NovelPageProps {
  params: Promise<{ slug: string }>;
}

// Deduped per request so generateMetadata + page share one API round-trip.
const getDetail = cache(async (slug: string) => {
  try {
    return await fetchNovelDetail(slug);
  } catch {
    // Unexpected API error (non-404 4xx): show the graceful not-found state
    // rather than crashing the page.
    return null;
  }
});

export async function generateMetadata({
  params,
}: NovelPageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getDetail(slug);
  if (!detail) return { title: "Novelovia" };
  const { novel } = detail;
  const description = novel.synopsis.trim().slice(0, 200) || undefined;
  return {
    title: `${novel.title} — Novelovia`,
    description,
    openGraph: {
      title: `${novel.title} — Novelovia`,
      description,
      type: "book",
    },
  };
}

export default async function NovelPage({ params }: NovelPageProps) {
  const { slug } = await params;
  const detail = await getDetail(slug);
  if (!detail) return <NovelNotFound />;
  return <NovelDetailClient detail={detail} />;
}
