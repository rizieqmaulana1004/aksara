// frontend/lib/dialogueTags.ts — dialogue-tag suggestions for the
// writing editor. After a closing dialogue quote with comma/period
// (," or ." — straight or smart quotes) the editor offers dialogue
// tags (tanya, bisik, teriak… / asked, whispered…):
// "Pergi sana," teriak Raka. No character-name suggestion follows —
// the author calls a character themselves via @ mention if wanted.
// Pure functions, unit tested in lib/dialogueTags.test.ts.

export const DIALOGUE_TAGS_ID = [
  "kata",
  "tanya",
  "jawab",
  "sapa",
  "seru",
  "teriak",
  "bisik",
  "gumam",
  "desah",
  "bentak",
  "panggil",
  "sahut",
  "ujar",
  "celetuk",
  "keluh",
  "hardik",
  "tegur",
  "protes",
  "sindir",
  "bujuk",
] as const;

export const DIALOGUE_TAGS_EN = [
  "said",
  "asked",
  "answered",
  "greeted",
  "exclaimed",
  "shouted",
  "whispered",
  "murmured",
  "sighed",
  "snapped",
  "called",
  "replied",
  "muttered",
  "hissed",
  "growled",
  "pleaded",
  "teased",
  "warned",
  "added",
  "continued",
] as const;

export type DialogueStage = "tag";

export interface DialogueContext {
  stage: DialogueStage;
  /** Partial word typed so far (filter query), may be "". */
  query: string;
  /** Offset in the before-caret text where the query starts. */
  replaceStart: number;
}

export function dialogueTags(lang: string): readonly string[] {
  return lang === "en" ? DIALOGUE_TAGS_EN : DIALOGUE_TAGS_ID;
}

/**
 * Inspect text before the caret. Returns a context when the caret is
 * right after `,"` / `."` (+ optional space + partial tag word).
 * Once a tag is chosen the flow ends — no name suggestion.
 */
export function detectDialogueContext(
  before: string,
  lang: string,
): DialogueContext | null {
  void lang;
  // Tag stage: ,"|  ," |  ," ta|
  const tagMatch = before.match(/[,.]["”](\s+)([\p{L}-]*)$/u);
  if (tagMatch) {
    return {
      stage: "tag",
      query: tagMatch[2],
      replaceStart: before.length - tagMatch[2].length,
    };
  }
  // Just typed the closing quote, no space yet: ,"|
  if (/[,.]["”]$/.test(before)) {
    return { stage: "tag", query: "", replaceStart: before.length };
  }
  return null;
}

export function filterDialogueTags(lang: string, query: string): string[] {
  const q = query.toLowerCase();
  const tags = dialogueTags(lang);
  if (!q) return [...tags];
  const starts = tags.filter((tag) => tag.startsWith(q));
  const contains = tags.filter((tag) => !tag.startsWith(q) && tag.includes(q));
  return [...starts, ...contains];
}

/** Text inserted when a tag is chosen (replaces the query). */
export function tagInsertText(tag: string, hadSpaceBefore: boolean): string {
  return `${hadSpaceBefore ? "" : " "}${tag} `;
}

export interface DialogueTagInsertPlan {
  /** Chars immediately before the caret to remove first. */
  deleteBefore: number;
  /** Text to insert. */
  text: string;
  /** Caret offset inside the inserted text after insertion. */
  caretOffset: number;
}

/**
 * Ready-made `," {tag} ` insertion for lazy writers (Maulana).
 * - Empty/start: full template `"," {tag} ` (smart: `“,” {tag} `),
 *   caret inside the quotes so the author just types the dialogue.
 * - After dialogue text: appends `," {tag} `, caret at the end,
 *   ready for the author to type/@mention a name themselves.
 * - Already closed `,"` / `."`: only ` {tag} ` is added.
 */
export function planDialogueTagInsert(
  before: string,
  tag: string,
  smartQuotes: boolean,
): DialogueTagInsertPlan {
  const open = smartQuotes ? "“" : '"';
  const close = smartQuotes ? "”" : '"';
  if (before.trim().length === 0) {
    const text = `${open},${close} ${tag} `;
    return { deleteBefore: 0, text, caretOffset: 1 };
  }
  const closed = before.match(/[,]["”](\s*)$/);
  if (closed) {
    const spaces = closed[1].length;
    const text = spaces > 0 ? `${tag} ` : ` ${tag} `;
    return { deleteBefore: 0, text, caretOffset: text.length };
  }
  if (/["”]$/.test(before)) {
    const text = `,${close} ${tag} `;
    return { deleteBefore: 1, text, caretOffset: text.length };
  }
  if (/,$/.test(before)) {
    const text = `${close} ${tag} `;
    return { deleteBefore: 0, text, caretOffset: text.length };
  }
  const trailingSpaces = before.match(/\s+$/)?.[0].length ?? 0;
  const text = `,${close} ${tag} `;
  return { deleteBefore: trailingSpaces, text, caretOffset: text.length };
}
