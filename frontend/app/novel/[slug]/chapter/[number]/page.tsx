import { ReaderClient } from "@/components/ReaderClient";

interface ChapterPageProps {
  params: Promise<{ slug: string; number: string }>;
}

export default async function ChapterPage({ params }: ChapterPageProps) {
  const { slug, number } = await params;
  const parsed = Number.parseInt(number, 10);
  return <ReaderClient slug={slug} number={Number.isFinite(parsed) && parsed > 0 ? parsed : 1} />;
}
