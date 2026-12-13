// Book-cover rendering: real cover art when cover_url exists (seed novels
// ship embedded art, lib/covers.ts), a designed flat ice-blue placeholder
// otherwise (genre chip, title, author, ring pattern) so user novels
// without covers still look like intentional books, never empty boxes or
// a heavy black band over dead space. Title/author overlay typography sits
// on real art only, over a flat dark band at the bottom. No gradients.

interface NovelCoverProps {
  title: string;
  author?: string;
  /** Display label for the genre (already localized by the caller). */
  genre?: string;
  coverUrl: string | null;
  coverTone: string;
  className?: string;
  alt?: string;
  /** Hide the title/author overlay on real art (e.g. cards add their own). */
  bare?: boolean;
  /** Tiny thumbnail: placeholder shows pattern + initial only, no text. */
  compact?: boolean;
}

export function NovelCover({
  title,
  author,
  genre,
  coverUrl,
  coverTone,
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
          className="absolute inset-0 block bg-ice-soft text-navy dark:bg-graphite-raised dark:text-white"
        >
          {/* Flat ice-blue pattern: rings, a solid disc, manuscript lines.
              Solid colors only — no gradients. */}
          <span
            aria-hidden="true"
            className="absolute -right-8 -top-8 h-28 w-28 rounded-full border-[14px] border-ice/35 dark:border-ice/25"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-10 -left-6 h-28 w-28 rounded-full border-[12px] border-ice/25 dark:border-ice/15"
          />
          <span
            aria-hidden="true"
            className={`absolute right-4 top-[38%] h-3 w-3 rotate-45 ${coverTone}`}
          />
          <span aria-hidden="true" className="aks-manuscript-lines absolute inset-0" />
          <span
            aria-hidden="true"
            className="absolute -right-1 bottom-6 select-none font-display text-[88px] font-extrabold leading-none text-ice/25 dark:text-ice/20"
          >
            {initial}
          </span>

          {compact ? (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center font-display text-xl font-extrabold text-ice-deep dark:text-ice-bright"
            >
              {initial}
            </span>
          ) : (
            <span className="absolute inset-0 flex flex-col justify-between p-3.5 pl-5 sm:p-4 sm:pl-6">
              <span className="flex items-start justify-between gap-2">
                {genre ? (
                  <span className="rounded-full bg-ice px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-navy-deeper">
                    {genre}
                  </span>
                ) : (
                  <span aria-hidden="true" className="h-1.5 w-8 rounded-full bg-ice" />
                )}
              </span>
              <span className="block">
                <span aria-hidden="true" className="mb-2 block h-1 w-10 rounded-full bg-ice" />
                <span className="line-clamp-3 break-words font-display text-[15px] font-extrabold leading-snug text-navy [overflow-wrap:anywhere] dark:text-white sm:text-[17px]">
                  {title}
                </span>
                {author && (
                  <span className="mt-1.5 line-clamp-2 break-words text-[10px] font-extrabold uppercase leading-snug tracking-[0.14em] text-ice-deep dark:text-ice-bright">
                    {author}
                  </span>
                )}
              </span>
            </span>
          )}
        </span>
      )}

      {/* Flat spine strip */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[7%] border-r border-white/15 bg-black/20"
      />

      {/* Real art only: placeholder already carries its own typography,
          so no dark band is stacked on top of it. */}
      {coverUrl && !bare && (
        <span className="absolute inset-x-0 bottom-0 block bg-navy-deeper/65 p-3 pb-3.5 pl-4 text-left">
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
