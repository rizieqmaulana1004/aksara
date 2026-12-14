// Cover-art classification for rendering.
//
// Older dev-seed rows still carry a generated SVG data URI with a
// saturated gradient + giant initial as cover_url. Those rows live in
// the user's database, so re-seeding is the only way to rewrite them —
// the UI must not depend on that. Any SVG data URI whose markup uses a
// gradient fill is treated as "no cover" and the typographic
// NovelCover placeholder renders instead (title + author + genre on a
// flat ice/graphite ground). Real uploaded art (http(s), /uploads/…)
// and the current flat typographic seed SVGs pass through untouched.

const SVG_DATA_URI = /^data:image\/svg\+xml(?:;[^,]*)?,/i;

/** Decode an SVG data URI payload enough to inspect its markup. */
function decodeSvgPayload(url: string): string {
  const comma = url.indexOf(",");
  if (comma === -1) return "";
  const meta = url.slice(0, comma);
  const payload = url.slice(comma + 1);
  try {
    if (/;base64/i.test(meta)) {
      // atob exists in browsers and Node >= 16; payload is ASCII SVG.
      return atob(payload.replace(/\s/g, ""));
    }
    return decodeURIComponent(payload);
  } catch {
    // Malformed escape/base64: fall back to the raw payload so plain
    // (unescaped) markup is still inspected.
    return payload;
  }
}

/**
 * True when `url` is a legacy generated cover: an SVG data URI that
 * paints with a linear/radial gradient. Flat SVG covers (the current
 * seed design) return false.
 */
export function isLegacyGradientCover(url: string | null | undefined): boolean {
  if (!url || !SVG_DATA_URI.test(url.trim())) return false;
  const markup = decodeSvgPayload(url.trim());
  return /<(?:linear|radial)Gradient[\s>]/i.test(markup);
}

/**
 * The cover URL that may actually render, or null when the stored
 * value is a legacy gradient placeholder (render typographic instead).
 */
export function usableCoverUrl(
  url: string | null | undefined,
): string | null {
  if (!url || isLegacyGradientCover(url)) return null;
  return url;
}
