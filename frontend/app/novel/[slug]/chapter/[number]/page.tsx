import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReaderClient } from "@/components/ReaderClient";
import { fetchNovelDetail } from "@/lib/api";

interface ChapterPageProps {
  params: Promise<{ slug: string; number: string }>;
}

export async function generateMetadata({
  params,
}: ChapterPageProps): Promise<Metadata> {
  const { slug, number } = await params;
  try {
    const detail = await fetchNovelDetail(slug);
    if (detail) {
      const chapter = detail.chapters.find((c) => c.number === Number(number));
      const label = chapter?.chapterLabel ?? "Bab";
      return {
        title: `${detail.novel.title} — ${label} ${number} — Novelovia`,
        description: detail.novel.synopsis.trim().slice(0, 200) || undefined,
      };
    }
  } catch {
    // Fall through to the generic title.
  }
  return { title: "Novelovia" };
}

export default async function ChapterPage({ params }: ChapterPageProps) {
  const { slug, number } = await params;
  // Strict chapter numbers only: "abc", "0", "-1", "1.5", "1x" are a
  // 404, not a silent redirect to chapter 1.
  if (!/^[1-9]\d*$/.test(number)) notFound();
  return <ReaderClient slug={slug} number={Number.parseInt(number, 10)} />;
}
