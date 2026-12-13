// frontend/lib/dialogueTags.ts — dialogue-tag suggestions for the
// writing editor. After a closing dialogue quote with comma/period
// (," or ." — straight or smart quotes) the editor offers dialogue
// tags (tanya, bisik, teriak… / asked, whispered…), then character
// names from the story bible:  "Pergi!" ," tanya Raka.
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

export type DialogueStage = "tag" | "character";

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
 * right after `,"` / `."` (+ optional space + partial tag word), or
 * after a completed known tag + space + partial character name.
 */
export function detectDialogueContext(
  before: string,
  lang: string,
): DialogueContext | null {
  const tags = dialogueTags(lang);
  // Character stage: ," tanya Ra|
  const charMatch = before.match(/[,.]["”]\s+([\p{L}-]+)\s+([\p{L}]*)$/u);
  if (charMatch && tags.includes(charMatch[1].toLowerCase() as never)) {
    return {
      stage: "character",
      query: charMatch[2],
      replaceStart: before.length - charMatch[2].length,
    };
  }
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

/** Text inserted when a character is chosen (replaces the query). */
export function characterInsertText(name: string): string {
  return `${name}.`;
}
