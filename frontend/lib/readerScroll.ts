// Pure infinite-scroll logic for the reader (Maulana, 2026-12-13):
// scrolling near the bottom auto-loads the next chapter instead of a
// "Bab Berikutnya" button. Kept DOM-free so it is unit-testable.

/** Start fetching the next chapter this many px before the sentinel. */
export const NEXT_CHAPTER_PREFETCH_PX = 900;

/** Max fully-rendered chapters kept in the DOM; older ones collapse. */
export const MAX_RENDERED_SEGMENTS = 6;

export interface LoadNextInput {
  /** Distance from viewport bottom to the sentinel, px (negative = past). */
  distanceToSentinelPx: number;
  /** A next-chapter fetch is already in flight. */
  loading: boolean;
  /** A next chapter exists in the chapter list. */
  hasNext: boolean;
  /** Next chapter is locked and waiting on unlock (stop auto-append). */
  locked: boolean;
  /** Last fetch failed; wait for an explicit retry tap. */
  failed: boolean;
  prefetchPx?: number;
}

export function shouldLoadNext(input: LoadNextInput): boolean {
  if (input.loading || !input.hasNext || input.locked || input.failed) {
    return false;
  }
  return input.distanceToSentinelPx <= (input.prefetchPx ?? NEXT_CHAPTER_PREFETCH_PX);
}

/** Next chapter number after `current` in an ascending list, or null. */
export function nextChapterNumber(
  numbers: readonly number[],
  current: number,
): number | null {
  let best: number | null = null;
  for (const n of numbers) {
    if (n > current && (best === null || n < best)) best = n;
  }
  return best;
}

/**
 * How far through one chapter segment the reader has scrolled, 0..100.
 * 0 while the segment top is at/below the viewport top (no pre-scroll
 * credit for the visible first screen), 100 once its end reaches the
 * viewport bottom.
 */
export function segmentScrollPercent(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  if (rectHeight <= 0) return 0;
  const scrollable = rectHeight - viewportHeight;
  if (scrollable <= 0) return rectTop < 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (-rectTop / scrollable) * 100));
}

/**
 * Index of the chapter currently being read: the last segment whose
 * top has passed the reading line just under the reader header, so the
 * URL/title only switch once the new chapter actually reaches the top
 * (not while the previous chapter still fills most of the screen).
 */
export function currentSegmentIndex(
  segmentTops: readonly number[],
  viewportHeight: number,
): number {
  const line = Math.min(160, viewportHeight / 4);
  let current = 0;
  for (let i = 0; i < segmentTops.length; i++) {
    if (segmentTops[i] <= line) current = i;
  }
  return current;
}

/** Numbers of segments to collapse so at most `max` stay rendered. */
export function segmentsToCollapse<T extends { number: number; collapsed?: boolean }>(
  segments: readonly T[],
  max: number = MAX_RENDERED_SEGMENTS,
): number[] {
  const rendered = segments.filter((s) => !s.collapsed);
  if (rendered.length <= max) return [];
  return rendered.slice(0, rendered.length - max).map((s) => s.number);
}

/** Saved reading position within one chapter (refresh restore). */
export interface ReaderPosition {
  number: number;
  /** 0..100 through the chapter segment (segmentScrollPercent). */
  percent: number;
}

/** Parse a stored position; anything malformed/absurd is dropped. */
export function parseReaderPosition(raw: string | null): ReaderPosition | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ReaderPosition>;
    if (
      typeof value.number !== "number" ||
      !Number.isInteger(value.number) ||
      value.number < 1 ||
      typeof value.percent !== "number" ||
      !Number.isFinite(value.percent)
    ) {
      return null;
    }
    return {
      number: value.number,
      percent: Math.min(100, Math.max(0, value.percent)),
    };
  } catch {
    return null;
  }
}

/**
 * Inverse of segmentScrollPercent: the window scrollY that puts
 * the reader `percent` through a segment whose absolute top is
 * `segmentTop` (document coordinates). Clamped to the segment.
 */
export function scrollTopForPercent(
  segmentTop: number,
  segmentHeight: number,
  viewportHeight: number,
  percent: number,
): number {
  const scrollable = Math.max(0, segmentHeight - viewportHeight);
  const clamped = Math.min(100, Math.max(0, percent));
  return segmentTop + (clamped / 100) * scrollable;
}

/**
 * Fail-closed paywall predicate, mirroring the backend: a chapter is
 * paywalled when it is flagged locked OR carries a positive price.
 * Free chapters carry price 0 (migration 000024), so a priced chapter
 * whose is_locked flag was lost (the Bab 2 / 5-coin bypass) is still
 * treated as locked everywhere in the reader.
 */
export function isPaywalledChapter(chapter: {
  isLocked: boolean;
  unlockCostCoins: number;
}): boolean {
  return chapter.isLocked || chapter.unlockCostCoins > 0;
}

/**
 * Whether fetched chapter content may be rendered. Paywalled content
 * renders only with the backend's explicit access grant (entitled,
 * author, or staff — the 200 response carries access_granted). If a
 * paywalled chapter's chunks ever arrive without that grant, the
 * reader drops them and shows the unlock card instead: locked text
 * is never rendered on the strength of a 200 alone.
 */
export function mayRenderChapterContent(chapter: {
  isLocked: boolean;
  unlockCostCoins: number;
  accessGranted?: boolean;
}): boolean {
  return !isPaywalledChapter(chapter) || chapter.accessGranted === true;
}
