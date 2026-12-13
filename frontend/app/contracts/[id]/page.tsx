export const metadata = { title: "Contract — Novelovia" };

import { ContractDetailClient } from "@/components/ContractDetailClient";

interface ContractPageProps {
  params: Promise<{ id: string }>;
}

export default async function ContractPage({ params }: ContractPageProps) {
  const { id } = await params;
  return <ContractDetailClient contractId={id} />;
}
