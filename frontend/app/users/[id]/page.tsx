import { PublicProfileClient } from "@/components/PublicProfileClient";

// Public profile route. TalentSearch cards and novel detail author
// names link here. The profile API is public (public-only payload),
// so logged-out visitors read the profile; only the hire CTA asks
// them to log in.
export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PublicProfileClient userId={id} />;
}
