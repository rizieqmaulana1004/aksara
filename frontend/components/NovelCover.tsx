// Book-cover rendering: real cover art when cover_url exists (seed novels
// ship embedded art, lib/covers.ts), a calm typographic placeholder
// otherwise — flat ice-soft (light) / graphite (dark), a thin spine,
// genre in small caps, title, author, and one thin ice rule. No rings,
// circles, manuscript lines, or giant initial: a user novel without a
// cover should read as a quiet, intentional book. Title/author overlay
// typography sits on real art only, over a flat graphite band at the
// bottom. No gradients anywhere.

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
  /** Tiny thumbnail: placeholder shows the initial only, clean. */
  compact?: boolean;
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
  const initial = (title.trim().charAt(0) || "N").toUpperCase();

  return (
    <span
      className={`group/cover relative block overflow-hidden rounded-r-xl rounded-l-[4px] shadow-cover ring-1 ring-black/10 transition-shadow duration-300 group-hover:shadow-lift dark:ring-white/10 ${className}`}
    >
      {coverUrl ? (
        // Plain <img>: cover_url host is unknown ahead of time, so next/image
        // remotePatterns cannot be configured yet.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt={alt ?? title}
          className="absolute inset-0 h-full w-full object-cover transition duration-500 ease-out group-hover/cover:scale-[1.05]"
          loading="lazy"
        />
      ) : (
        <span
          role="img"
          aria-label={alt ?? title}
          className="absolute inset-0 block bg-ice-soft text-ink dark:bg-graphite-raised dark:text-white"
        >
          {/* Hinge line next to the spine: the one structural detail. */}
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-[11%] w-px bg-ice-deep/20 dark:bg-ice-bright/20"
          />
          {compact ? (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center pl-[8%] font-display text-lg font-bold text-ice-deep dark:text-ice-bright"
            >
              {initial}
            </span>
          ) : (
            <span className="absolute inset-0 flex flex-col justify-between py-4 pl-[19%] pr-4 sm:py-5">
              {genre ? (
                <span className="line-clamp-2 text-[10px] font-bold uppercase leading-snug tracking-[0.22em] text-ice-deep/85 dark:text-ice-bright/85">
                  {genre}
                </span>
              ) : (
                <span aria-hidden="true" />
              )}
              <span className="block">
                <span
                  aria-hidden="true"
                  className="mb-2.5 block h-px w-8 bg-ice-deep/60 dark:bg-ice-bright/70"
                />
                <span className="line-clamp-4 break-words font-display text-[15px] font-bold leading-snug text-ink [overflow-wrap:anywhere] dark:text-white sm:text-[17px]">
                  {title}
                </span>
                {author && (
                  <span className="mt-2 line-clamp-2 break-words text-[10px] font-bold uppercase leading-snug tracking-[0.18em] text-ice-deep dark:text-ice-bright/90">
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
      {coverUrl && !bare && (
        <span className="absolute inset-x-0 bottom-0 block bg-graphite/70 py-3 pl-[12%] pr-3 text-left">
          <span className="line-clamp-2 break-words font-display text-[15px] font-bold leading-snug text-white [overflow-wrap:anywhere] drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)]">
            {title}
          </span>
          {author && (
            <span className="mt-1 line-clamp-1 break-words text-[10px] font-bold uppercase leading-snug tracking-[0.14em] text-ice-bright drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
              {author}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
