export const metadata = { title: "Contracts — Novelovia" };

import { ContractsClient } from "@/components/ContractsClient";

// Client component fetches after mount, so this renders/builds with the
// backend down (Fase 1 pattern).
export default function ContractsPage() {
  return <ContractsClient />;
}
