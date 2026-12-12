import { HomeClient } from "@/components/HomeClient";
import { fetchHeroSlides, fetchHomeFeed } from "@/lib/api";
import { GENRES, type Genre, type Language } from "@/lib/mock";

// Always re-query the API per request (filters come from searchParams);
// fetchHomeFeed falls back to mock data and fetchHeroSlides to the
// built-in PROMO_SLIDES when the API is unreachable, so this page also
// builds/renders with no backend running.
export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ genre?: string; language?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const genre = GENRES.includes(params.genre as Genre) ? (params.genre as Genre) : undefined;
  const language: Language | undefined =
    params.language === "id" || params.language === "en" ? params.language : undefined;
  const [feed, promoSlides] = await Promise.all([
    fetchHomeFeed({ genre, language }),
    fetchHeroSlides(),
  ]);
  return <HomeClient feed={feed} genre={genre} language={language} promoSlides={promoSlides} />;
}
