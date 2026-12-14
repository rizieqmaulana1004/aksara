// Book-cover rendering: real cover art when cover_url exists, a calm
// typographic placeholder otherwise. The placeholder is set like a real
// printed cover — genre in small caps at the top, title in the middle
// third, author at the foot, one thin rule — on one of four flat
// ice/graphite grounds chosen deterministically from the title, so a
// shelf of user novels reads as varied books instead of identical
// template tiles. No giant initial, no rings/circles, no gradients.
// Title/author overlay typography sits on real art only, over a flat
// graphite band at the bottom. Generated SVG placeholder covers
// still stored in older databases (gradient, pink/purple bubble, or
// flat seed variants) are detected (lib/coverArt) and rendered as
// this typographic placeholder instead of the old art.

import { usableCoverUrl } from "@/lib/coverArt";

interface NovelCoverProps {
  title: string;
  author?: string;
  /** Display label for the genre (already localized by the caller). */
  genre?: string;
  coverUrl: string | null;
  /**
   * Legacy per-genre tone class from the API/mock data. Intentionally
   * unused: the placeholder stays in the flat ice/graphite family for
   * every genre instead of picking up a saturated tone accent.
   */
  coverTone: string;
  className?: string;
  alt?: string;
  /** Hide the title/author overlay on real art (e.g. cards add their own). */
  bare?: boolean;
  /** Tiny thumbnail: placeholder shows a miniature title setting. */
  compact?: boolean;
}

interface CoverVariant {
  ground: string;
  title: string;
  meta: string;
  rule: string;
  hinge: string;
}

// Four flat grounds, all inside the ice/graphite/white family. Dark
// mode keeps the same identity per book (a graphite cover stays
// graphite, an ice cover stays ice) instead of collapsing every
// placeholder to one surface.
const VARIANTS: CoverVariant[] = [
  {
    // Ice-soft ground, ink type (the quiet default).
    ground: "bg-ice-soft dark:bg-graphite-raised",
    title: "text-ink dark:text-white",
    meta: "text-ice-deep dark:text-ice-bright/90",
    rule: "bg-ice-deep/60 dark:bg-ice-bright/70",
    hinge: "bg-ice-deep/20 dark:bg-ice-bright/20",
  },
  {
    // Graphite ground, white type — like a clothbound edition.
    ground: "bg-graphite-raised dark:bg-graphite-surface",
    title: "text-white",
    meta: "text-ice-bright/90",
    rule: "bg-ice/80",
    hinge: "bg-white/20",
  },
  {
    // White ground, deep-ice type, hairline frame feel.
    ground: "bg-white ring-1 ring-inset ring-ice-deep/20 dark:bg-graphite-raised dark:ring-white/15",
    title: "text-ice-deep dark:text-white",
    meta: "text-ink/55 dark:text-ice-bright/90",
    rule: "bg-ice-deep/50 dark:bg-ice-bright/70",
    hinge: "bg-ice-deep/15 dark:bg-ice-bright/20",
  },
  {
    // Deep ice ground, white type.
    ground: "bg-ice-calm dark:bg-ice-calmHover",
    title: "text-white",
    meta: "text-ice-bright",
    rule: "bg-white/70",
    hinge: "bg-white/25",
  },
];

function variantFor(title: string): CoverVariant {
  // Small stable hash (djb2-ish) so the same book always gets the
  // same ground, on every page and every render.
  let hash = 5381;
  for (let i = 0; i < title.length; i += 1) {
    hash = ((hash << 5) + hash + title.charCodeAt(i)) >>> 0;
  }
  return VARIANTS[hash % VARIANTS.length];
}

export function NovelCover({
  title,
  author,
  genre,
  coverUrl,
  className = "aspect-[3/4] w-full",
  alt,
  bare = false,
  compact = false,
}: NovelCoverProps) {
  const variant = variantFor(title);
  const artUrl = usableCoverUrl(coverUrl);

  return (
    <span
      className={`group/cover relative block overflow-hidden rounded-r-md rounded-l-[3px] shadow-cover ring-1 ring-black/10 transition-shadow duration-300 group-hover:shadow-lift dark:ring-white/10 ${className}`}
    >
      {artUrl ? (
        // Plain <img>: cover_url host is unknown ahead of time, so next/image
        // remotePatterns cannot be configured yet.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={artUrl}
          alt={alt ?? title}
          className="absolute inset-0 h-full w-full object-cover transition duration-500 ease-out group-hover/cover:scale-[1.04]"
          loading="lazy"
        />
      ) : (
        <span
          role="img"
          aria-label={alt ?? title}
          className={`absolute inset-0 block ${variant.ground}`}
        >
          {/* Hinge line next to the spine: the one structural detail. */}
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-[11%] w-px ${variant.hinge}`}
          />
          {compact ? (
            // Miniature of the same setting: genre line, rule, title,
            // author. Never a single giant letter or initial.
            <span className="absolute inset-0 flex flex-col justify-between py-2 pl-[19%] pr-1.5">
              {genre ? (
                <span
                  className={`line-clamp-1 text-[6px] font-bold uppercase leading-tight tracking-[0.18em] ${variant.meta}`}
                >
                  {genre}
                </span>
              ) : (
                <span aria-hidden="true" />
              )}{" "}
              <span className="block">
                <span
                  aria-hidden="true"
                  className={`mb-1 block h-px w-3.5 ${variant.rule}`}
                />
                <span
                  className={`line-clamp-3 break-words font-reader text-[10px] font-semibold leading-tight [overflow-wrap:anywhere] ${variant.title}`}
                >
                  {title}
                </span>{" "}
                {author && (
                  <span
                    className={`mt-1 line-clamp-2 break-words text-[6px] font-bold uppercase leading-tight tracking-[0.14em] ${variant.meta}`}
                  >
                    {author}
                  </span>
                )}
              </span>
            </span>
          ) : (
            <span className="absolute inset-0 flex flex-col justify-between py-4 pl-[19%] pr-4 sm:py-5">
              {genre ? (
                <span
                  className={`line-clamp-2 text-[10px] font-bold uppercase leading-snug tracking-[0.22em] ${variant.meta}`}
                >
                  {genre}
                </span>
              ) : (
                <span aria-hidden="true" />
              )}{" "}
              <span className="block">
                <span
                  aria-hidden="true"
                  className={`mb-2.5 block h-px w-8 ${variant.rule}`}
                />
                <span
                  className={`line-clamp-4 break-words font-reader text-[17px] font-semibold leading-snug [overflow-wrap:anywhere] sm:text-[19px] ${variant.title}`}
                >
                  {title}
                </span>{" "}
                {author && (
                  <span
                    className={`mt-2 line-clamp-2 break-words text-[10px] font-bold uppercase leading-snug tracking-[0.18em] ${variant.meta}`}
                  >
                    {author}
                  </span>
                )}
              </span>
            </span>
          )}
        </span>
      )}

      {/* Thin flat spine strip */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[5%] border-r border-white/10 bg-black/15"
      />

      {/* Real art only: placeholder already carries its own typography,
          so no dark band is stacked on top of it. */}
      {artUrl && !bare && (
        <span className="absolute inset-x-0 bottom-0 block bg-graphite/70 py-3 pl-[12%] pr-3 text-left">
          <span className="line-clamp-2 break-words font-reader text-[16px] font-semibold leading-snug text-white [overflow-wrap:anywhere]">
            {title}
          </span>{" "}
          {author && (
            <span className="mt-1 line-clamp-1 break-words text-[10px] font-bold uppercase leading-snug tracking-[0.14em] text-ice-bright">
              {author}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
