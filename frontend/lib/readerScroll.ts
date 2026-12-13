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
 * How far through one chapter segment the reader is, 0..100, from the
 * segment's viewport-relative rect. 0 before it enters, 100 once its
 * end reaches the viewport bottom.
 */
export function segmentScrollPercent(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  if (rectHeight <= 0) return 100;
  const read = viewportHeight - rectTop;
  return Math.min(100, Math.max(0, (read / rectHeight) * 100));
}

/**
 * Index of the chapter currently being read: the last segment whose
 * top has passed the reading line (1/3 down the viewport). Falls back
 * to the first segment.
 */
export function currentSegmentIndex(
  segmentTops: readonly number[],
  viewportHeight: number,
): number {
  const line = viewportHeight / 3;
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
