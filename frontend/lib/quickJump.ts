// frontend/lib/quickJump.ts — fuzzy matching for the Ctrl/Cmd+P
// quick-jump switcher (chapters + documents + novels + actions).
// Pure functions, unit tested in lib/quickJump.test.ts.
//
// Scoring: subsequence match over diacritic-stripped lowercase text.
// Bonuses for a match at the very start, at a word boundary, and for
// contiguous runs; small penalty for gaps and for long targets, so
// "bab12" prefers "Bab 12 - ..." over a long title that merely
// contains those letters scattered around.

/** Lowercase + strip diacritics + collapse whitespace. */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fuzzy score of `query` against `target`, or null when the query is
 * not a subsequence of the target. Empty query scores 0 (matches
 * everything, original order preserved by the ranker).
 */
export function fuzzyScore(query: string, target: string): number | null {
  const q = normalizeForSearch(query).replace(/\s/g, "");
  if (!q) return 0;
  const t = normalizeForSearch(target);
  if (!t) return null;

  let score = 0;
  let ti = 0;
  let prevMatched = false;
  for (let qi = 0; qi < q.length; qi += 1) {
    const ch = q[qi];
    let found = -1;
    for (let i = ti; i < t.length; i += 1) {
      if (t[i] === ch) {
        found = i;
        break;
      }
    }
    if (found === -1) return null;
    score += 10;
    if (found === 0) score += 25; // starts the target
    else if (/[\s\-–—:·/]/.test(t[found - 1])) score += 15; // word start
    if (prevMatched && found === ti) score += 12; // contiguous run
    score -= Math.min(10, found - ti); // gap penalty, capped
    prevMatched = true;
    ti = found + 1;
  }
  // Prefer shorter targets when scores are otherwise close.
  score -= Math.min(20, Math.floor(t.length / 8));
  return score;
}

export interface RankedItem<T> {
  item: T;
  score: number;
}

/**
 * Filter + rank items by fuzzy score against the text `getText`
 * returns (label + keywords). Stable for ties and for empty query,
 * so the switcher opens in its natural grouped order.
 */
export function rankQuickJump<T>(
  items: readonly T[],
  query: string,
  getText: (item: T) => string,
  limit = 40,
): RankedItem<T>[] {
  const scored: (RankedItem<T> & { index: number })[] = [];
  items.forEach((item, index) => {
    const score = fuzzyScore(query, getText(item));
    if (score !== null) scored.push({ item, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, Math.max(0, limit)).map(({ item, score }) => ({
    item,
    score,
  }));
}
