export const metadata = { title: "Manage Novel — Novelovia" };

import { StudioNovelManagerClient } from "@/components/StudioNovelManagerClient";

interface StudioNovelPageProps {
  params: Promise<{ slug: string }>;
}

export default async function StudioNovelPage({ params }: StudioNovelPageProps) {
  const { slug } = await params;
  return <StudioNovelManagerClient slug={slug} />;
}
