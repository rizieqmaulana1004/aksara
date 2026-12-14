// Canonical site origin for SEO (sitemap, robots, canonical URLs,
// JSON-LD). Set NEXT_PUBLIC_SITE_URL in production (e.g.
// https://novelovia.example); the localhost fallback keeps local dev
// honest instead of emitting canonicals for a domain we do not own.

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

export function siteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
