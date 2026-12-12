// Book-cover rendering: real cover art when cover_url exists (seed novels
// ship local art under /covers/), gradient placeholder otherwise so user
// novels without covers still look like books, never empty boxes.
// Title/author are rendered as overlay typography (the art itself is
// text-free), with a spine highlight + bottom scrim for a printed feel.

interface NovelCoverProps {
  title: string;
  author?: string;
  coverUrl: string | null;
  coverGradient: string;
  className?: string;
  alt?: string;
  /** Hide the title/author overlay (e.g. tiny thumbnails). */
  bare?: boolean;
}

export function NovelCover({
  title,
  author,
  coverUrl,
  coverGradient,
  className = "aspect-[3/4] w-full",
  alt,
  bare = false,
}: NovelCoverProps) {
  const initial = (title.trim().charAt(0) || "A").toUpperCase();

  return (
    <span
      className={`group/cover relative block overflow-hidden rounded-r-xl rounded-l-[4px] shadow-cover ring-1 ring-navy-deep/30 ${className}`}
    >
      {coverUrl ? (
        // Plain <img>: cover_url host is unknown ahead of time, so next/image
        // remotePatterns cannot be configured yet.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt={alt ?? title}
          className="absolute inset-0 h-full w-full object-cover transition duration-500 ease-out group-hover/cover:scale-[1.04]"
          loading="lazy"
        />
      ) : (
        <span
          role="img"
          aria-label={alt ?? title}
          className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br ${coverGradient}`}
        >
          <span
            aria-hidden="true"
            className="select-none font-display text-6xl font-black text-white/25"
          >
            {initial}
          </span>
          {/* faint ruled lines, like manuscript paper */}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_22px,rgba(255,255,255,0.07)_23px)]"
          />
        </span>
      )}

      {/* Spine highlight + edge shading */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r from-black/45 via-white/15 to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy-deeper/85 via-navy-deeper/10 to-transparent"
      />

      {!bare && (
        <span className="absolute inset-x-0 bottom-0 block p-3 pl-4 text-left">
          <span className="block font-display text-[15px] font-bold leading-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)] line-clamp-3">
            {title}
          </span>
          {author && (
            <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.18em] text-ember-bright drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
              {author}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
