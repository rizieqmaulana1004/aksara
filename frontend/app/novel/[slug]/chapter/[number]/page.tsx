import { notFound } from "next/navigation";
import { ReaderClient } from "@/components/ReaderClient";

interface ChapterPageProps {
  params: Promise<{ slug: string; number: string }>;
}

export default async function ChapterPage({ params }: ChapterPageProps) {
  const { slug, number } = await params;
  // Strict chapter numbers only: "abc", "0", "-1", "1.5", "1x" are a
  // 404, not a silent redirect to chapter 1.
  if (!/^[1-9]\d*$/.test(number)) notFound();
  return <ReaderClient slug={slug} number={Number.parseInt(number, 10)} />;
}
