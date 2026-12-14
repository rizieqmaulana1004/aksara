import { NovelNotFound } from "@/components/NovelDetailClient";

// Real 404 (status + branded UI) for an unknown novel slug,
// instead of a 200 page that merely says "not found".
export default function NovelDetailNotFound() {
  return <NovelNotFound />;
}
