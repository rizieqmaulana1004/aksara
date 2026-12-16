// Publish word floor (Maulana, lowered 1,000 -> 700 on
// 2026-12-16): a published chapter needs at least 700 words —
// prolog/epilog included. That covers publishing/scheduling and
// every later edit of a live or scheduled chapter (direct edit,
// editor suggestion, find & replace, version restore, bulk,
// translator milestone): shrinking it under 700 is rejected.
// Drafts may be shorter. The backend enforces the floor
// (chapter_too_short, with word_count/min_words/missing_words);
// this module only drives the editor UI (counts, hints, and
// formatting those server counts into error messages).

export const MIN_CHAPTER_WORDS = 700;

/** Words still needed before publish/schedule unlocks (0 = ready). */
export function missingChapterWords(wordCount: number): number {
  return Math.max(0, MIN_CHAPTER_WORDS - wordCount);
}

export function chapterMeetsPublishFloor(wordCount: number): boolean {
  return missingChapterWords(wordCount) === 0;
}

/**
 * "(640/700, -60)" from a chapter_too_short error (ApiError-like
 * with a `data` payload, or the payload itself, e.g. an accept-all
 * skipped result). Null when the server sent no usable counts, so
 * callers fall back to the plain localized message.
 */
export function chapterTooShortDetail(err: unknown): string | null {
  const data =
    err !== null && typeof err === "object"
      ? ((err as { data?: unknown }).data ?? err)
      : null;
  if (data === null || typeof data !== "object") return null;
  const fields = data as Record<string, unknown>;
  const words =
    typeof fields.word_count === "number" ? fields.word_count : null;
  if (words === null) return null;
  const min =
    typeof fields.min_words === "number"
      ? fields.min_words
      : MIN_CHAPTER_WORDS;
  const missing =
    typeof fields.missing_words === "number"
      ? fields.missing_words
      : Math.max(0, min - words);
  return `(${words}/${min}, -${missing})`;
}
