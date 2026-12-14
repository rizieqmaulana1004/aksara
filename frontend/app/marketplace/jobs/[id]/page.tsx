export const metadata = { title: "Lowongan Marketplace — Novelovia" };

import { JobDetailClient } from "@/components/JobDetailClient";

interface JobPageProps {
  params: Promise<{ id: string }>;
}

export default async function JobPage({ params }: JobPageProps) {
  const { id } = await params;
  return <JobDetailClient jobId={id} />;
}
