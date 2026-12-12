import { StudioHubClient } from "@/components/StudioHubClient";

// Client component fetches after mount, so this renders/builds with the
// backend down (Fase 1 pattern); logged-out state is a login CTA.
export default function StudioPage() {
  return <StudioHubClient />;
}
