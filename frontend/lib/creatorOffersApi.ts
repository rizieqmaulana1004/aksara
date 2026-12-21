import { authFetch } from "./api";
import type { CreatorOffer } from "./creatorStudio";

interface ApiOffer {
  id: string;
  job_id: string;
  status: string;
  created_at: string;
  updated_at?: string;
  novel: { id: string; slug: string; title: string };
}

const map = (o: ApiOffer): CreatorOffer => ({
  id: o.id,
  jobId: o.job_id,
  status: o.status,
  createdAt: o.created_at,
  updatedAt: o.updated_at ?? o.created_at,
  novel: o.novel,
});

export async function fetchMyCoverOffers(): Promise<CreatorOffer[]> {
  const data = await authFetch<{ offers: ApiOffer[] }>("/api/v1/me/cover-bids");
  return (data.offers ?? []).map(map);
}

export async function fetchMyVoiceOffers(): Promise<CreatorOffer[]> {
  const data = await authFetch<{ offers: ApiOffer[] }>(
    "/api/v1/me/audiobook-applications",
  );
  return (data.offers ?? []).map(map);
}
