// Publish word floor (Maulana, lowered 1,000 -> 700 on
// 2026-12-16): a chapter needs at least 700 words before it can
// be published or scheduled — prolog/epilog included. Drafts may
// be shorter; chapters already live are never pulled back. The
// backend enforces the same floor (chapter_too_short); this module
// only drives the editor UI (counts, disabled buttons, hints).

export const MIN_CHAPTER_WORDS = 700;

/** Words still needed before publish/schedule unlocks (0 = ready). */
export function missingChapterWords(wordCount: number): number {
  return Math.max(0, MIN_CHAPTER_WORDS - wordCount);
}

export function chapterMeetsPublishFloor(wordCount: number): boolean {
  return missingChapterWords(wordCount) === 0;
}
