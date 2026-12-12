// Adapted from aksara-seed/NovelCover.tsx: gradient placeholder when
// cover_url is null so cards never render as empty boxes, and no expiring
// external image URLs are baked in.

interface NovelCoverProps {
  title: string;
  coverUrl: string | null;
  coverGradient: string;
  className?: string;
  alt?: string;
}

export function NovelCover({
  title,
  coverUrl,
  coverGradient,
  className = "aspect-[3/4] w-full",
  alt,
}: NovelCoverProps) {
  const initial = (title.trim().charAt(0) || "A").toUpperCase();

  if (coverUrl) {
    return (
      // Plain <img>: cover_url host is unknown ahead of time, so next/image
      // remotePatterns cannot be configured yet.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt={alt ?? title}
        className={`${className} rounded-md object-cover`}
        loading="lazy"
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt ?? title}
      className={`${className} flex items-center justify-center overflow-hidden rounded-md bg-gradient-to-br ${coverGradient}`}
    >
      <span aria-hidden="true" className="select-none font-display text-5xl text-white/90">
        {initial}
      </span>
    </div>
  );
}
