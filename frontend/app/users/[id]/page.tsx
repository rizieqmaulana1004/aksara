import { PublicProfileClient } from "@/components/PublicProfileClient";

// Public profile route. TalentSearch cards link here (wired by the
// coordinator); novel detail author names already do. The profile
// API requires auth today, so the client shows a login prompt to
// logged-out visitors instead of a broken page.
export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PublicProfileClient userId={id} />;
}
