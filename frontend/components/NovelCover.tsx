// Book-cover rendering: real cover art when cover_url exists (seed novels
// ship embedded art, lib/covers.ts), flat tonal placeholder otherwise
// (navy/ice in light mode, graphite gray in dark) so
// user novels without covers still look like books, never empty boxes.
// Title/author are rendered as overlay typography (the art itself is
// text-free), over a flat dark band at the bottom. No gradients.

interface NovelCoverProps {
  title: string;
  author?: string;
  coverUrl: string | null;
  coverTone: string;
  className?: string;
  alt?: string;
  /** Hide the title/author overlay (e.g. tiny thumbnails). */
  bare?: boolean;
}

export function NovelCover({
  title,
  author,
  coverUrl,
  coverTone,
  className = "aspect-[3/4] w-full",
  alt,
  bare = false,
}: NovelCoverProps) {
  const initial = (title.trim().charAt(0) || "A").toUpperCase();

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
          className={`absolute inset-0 flex items-center justify-center dark:!bg-graphite-raised ${coverTone}`}
        >
          <span
            aria-hidden="true"
            className="select-none font-display text-6xl font-extrabold text-white/25 dark:text-white/25"
          >
            {initial}
          </span>
          {/* faint ruled lines, like manuscript paper */}
          <span
            aria-hidden="true"
            className="aks-manuscript-lines absolute inset-0"
          />
        </span>
      )}

      {/* Flat spine strip */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[7%] border-r border-white/15 bg-black/30"
      />

      {!bare && (
        <span className="absolute inset-x-0 bottom-0 block bg-navy-deeper/65 p-3 pl-4 text-left">
          <span className="block font-display text-[15px] font-bold leading-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)] line-clamp-3">
            {title}
          </span>
          {author && (
            <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.18em] text-ice-bright drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
              {author}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
