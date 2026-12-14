// Homepage section allocation with cross-section de-duplication.
//
// Each section arrives as its own ranked candidate list (popularity,
// rating, recency, …). Allocating them independently repeats the same
// handful of titles in every row — the page reads as one list pasted
// six times. Instead sections claim titles in a fixed order and later
// sections only take titles no earlier section (or the hero) showed.
//
// Claim order is deliberate:
//   1. Top 10 ranking — claims first so ranks stay honest (the true
//      top 10 by reads, hero titles included: a featured book may
//      also rank, that is one repeat in a reference list, not a row).
//   2. Popular, Editor's Picks, Completed, Top Rated, Recently
//      Updated — each takes the best still-unseen titles from its
//      own ranking, so every row shows different books.
//
// A section with fewer than MIN_SECTION unseen titles is dropped
// (empty array) rather than padded with repeats — on a small catalog
// the homepage simply has fewer, fuller rows. Popular and Recently
// Updated are navigation anchors, so they backfill from their own
// ranking to MIN_SECTION instead of disappearing.

export const SECTION_SIZE = 10;
export const MIN_SECTION = 4;

interface HasId {
  id: string;
}

export interface HomeSectionCandidates<T extends HasId> {
  /** True top-10 by reads; claims first, ranks stay honest. */
  top10: T[];
  /** Hero carousel novels: claimed after Top 10, before the rows. */
  hero: T[];
  popular: T[];
  editorPicks: T[];
  completed: T[];
  topRated: T[];
  recentlyUpdated: T[];
}

export interface HomeSections<T extends HasId> {
  top10: T[];
  popular: T[];
  editorPicks: T[];
  completed: T[];
  topRated: T[];
  recentlyUpdated: T[];
}

export function allocateHomeSections<T extends HasId>(
  candidates: HomeSectionCandidates<T>,
): HomeSections<T> {
  const seen = new Set<string>();

  const claim = (ranked: T[], size = SECTION_SIZE): T[] => {
    const picked: T[] = [];
    for (const novel of ranked) {
      if (picked.length >= size) break;
      if (seen.has(novel.id)) continue;
      seen.add(novel.id);
      picked.push(novel);
    }
    return picked;
  };

  // Row sections: unseen only; too few unseen → drop the row and
  // release its claims so later sections can still use those titles.
  const claimRow = (ranked: T[], anchor = false): T[] => {
    const picked = claim(ranked);
    if (picked.length >= MIN_SECTION) return picked;
    if (!anchor) {
      for (const novel of picked) seen.delete(novel.id);
      return [];
    }
    // Anchor row: backfill from its own ranking (repeats allowed
    // here only, and only up to the minimum row length).
    for (const novel of ranked) {
      if (picked.length >= Math.min(MIN_SECTION, ranked.length)) break;
      if (!picked.some((n) => n.id === novel.id)) picked.push(novel);
    }
    return picked;
  };

  const top10 = claim(candidates.top10, SECTION_SIZE);
  for (const novel of candidates.hero) seen.add(novel.id);

  return {
    top10,
    popular: claimRow(candidates.popular, true),
    editorPicks: claimRow(candidates.editorPicks),
    completed: claimRow(candidates.completed),
    topRated: claimRow(candidates.topRated),
    recentlyUpdated: claimRow(candidates.recentlyUpdated, true),
  };
}
