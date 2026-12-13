// frontend/lib/formatChapter.tsx — shared chapter body format.
//
// Chapter body storage format (writing editor, 2026-12-13): markdown-ish
// plain text, ONE paragraph per line. Blank lines are ignored by the
// backend (chunkBody), and the paragraph index used by paragraph
// comments is the order of non-empty lines — so every construct below
// occupies exactly one line and never merges/splits paragraphs.
//
// Block prefixes (line start):
//   "# "           Judul Bagian — the ONE section-heading style
//                  (any # level maps to it; centered small caps)
//   "> "           quote
//   "***"          scene divider  (whole line)
//   "::center:: "  legacy centered paragraph — alignment options were
//                  removed (Maulana, 2026-12-13); renders standardized
//                  as a normal novel paragraph, prefix stripped.
//   (none)         normal paragraph
//
// Inline markup:
//   **bold**  *italic*  ***bold italic***  __underline__  ~~strike~~
//   [[bible:ID|Name]]  story-bible mention token — readers see only
//                       the plain Name; the ID links the editor token
//                       back to its bible entry.
//
// This module is the single parser used by the reader, the editor
// preview, and (via parseInline) the editor's DOM serializer, so what
// the author writes is exactly what the reader renders. Plain legacy
// chapters (no markup) render unchanged.

import type { ReactNode } from "react";

// ---------------------------------------------------------------------------
// Chapter naming (Maulana, 2026-12-13): the author picks a free label
// (default "Bab"; suggestions Ch, Chapter, Episode, Part, Prolog,
// Epilog) and every chapter displays as "{label} {number} - {title}".
// Only the title part is stored in the backend `title` field; the label
// is stored separately (chapter_label) and shown as-is in both UI
// languages (never translated). Prolog/Epilog labels display without
// the number, though the number is still stored.
// ---------------------------------------------------------------------------

export const CHAPTER_LABEL_SUGGESTIONS = [
  "Bab",
  "Ch",
  "Chapter",
  "Episode",
  "Part",
  "Prolog",
  "Epilog",
] as const;

export const DEFAULT_CHAPTER_LABEL = "Bab";

const CHAPTER_TITLE_PREFIX =
  /^\s*(?:bab|chapter|ch|episode|part|prolog|prologue|epilog|epilogue)\s*\d*\s*[-–—:]\s*/i;

const NUMBERLESS_LABELS = new Set(["prolog", "prologue", "epilog", "epilogue"]);

/** Strip a stored known-label prefix ("Bab 3 -", "Prolog -", …). */
export function stripChapterTitlePrefix(title: string): string {
  return title.replace(CHAPTER_TITLE_PREFIX, "").trim();
}

/**
 * Canonical display title: "Bab 3 - Senja Terakhir", "Episode 3 - …",
 * "Prolog - Awal Mula" (number omitted for Prolog/Epilog). A stored
 * title that already carries a known-label prefix is normalized first,
 * so the prefix never doubles. Empty title part → just "Bab 3".
 */
export function formatChapterTitle(
  label: string | null | undefined,
  number: number,
  title: string | null | undefined,
): string {
  const cleanLabel = (label ?? "").trim() || DEFAULT_CHAPTER_LABEL;
  const part = stripChapterTitlePrefix(title ?? "");
  const head = NUMBERLESS_LABELS.has(cleanLabel.toLowerCase())
    ? cleanLabel
    : `${cleanLabel} ${number}`;
  return part ? `${head} - ${part}` : head;
}

export type BlockKind = "paragraph" | "heading" | "quote" | "divider" | "center";

export interface ParsedBlock {
  kind: BlockKind;
  /** Line content with the block prefix removed ("" for a divider). */
  text: string;
}

export const CENTER_PREFIX = "::center:: ";
export const HEADING_PREFIX = "# ";
export const QUOTE_PREFIX = "> ";
export const DIVIDER_LINE = "***";

/** Backend chunkBody splits lines longer than this many runes. */
export const MAX_PARAGRAPH_CHARS = 1000;

export function parseBlock(line: string): ParsedBlock {
  const trimmed = line.trim();
  if (trimmed === DIVIDER_LINE) return { kind: "divider", text: "" };
  if (trimmed.startsWith("::center::")) {
    // Legacy alignment standardized away: plain novel paragraph.
    return { kind: "paragraph", text: trimmed.slice("::center::".length).trimStart() };
  }
  const heading = trimmed.match(/^#{1,6}\s+(.*)$/);
  if (heading) return { kind: "heading", text: heading[1] };
  if (trimmed.startsWith("> ")) return { kind: "quote", text: trimmed.slice(2) };
  if (trimmed === ">") return { kind: "quote", text: "" };
  return { kind: "paragraph", text: trimmed };
}

export function blockPrefix(kind: BlockKind): string {
  switch (kind) {
    case "heading":
      return HEADING_PREFIX;
    case "quote":
      return QUOTE_PREFIX;
    case "center":
      return ""; // legacy kind, never re-emitted
    case "divider":
      return DIVIDER_LINE;
    default:
      return "";
  }
}

// ---------------------------------------------------------------------------
// Inline parsing
// ---------------------------------------------------------------------------

export type InlineNode =
  | { type: "text"; text: string }
  | { type: "bold" | "italic" | "underline" | "strike"; children: InlineNode[] }
  | { type: "bible"; id: string; name: string };

interface InlinePattern {
  type: "boldItalic" | "bold" | "italic" | "underline" | "strike" | "bible";
  regex: RegExp;
}

// Ordered by priority when several patterns start at the same index.
// Content may not start/end with whitespace, so arithmetic like
// "2 * 3 * 4" or a stray "**" in prose stays literal.
const INLINE_PATTERNS: InlinePattern[] = [
  { type: "bible", regex: /\[\[bible:([^\]|]+)\|([^\]]*)\]\]/ },
  { type: "boldItalic", regex: /\*\*\*([^\s*](?:[^*]*[^\s*])?)\*\*\*/ },
  { type: "bold", regex: /\*\*([^\s*](?:[^*]*[^\s*])?)\*\*/ },
  { type: "underline", regex: /__([^\s_](?:[^_]*[^\s_])?)__/ },
  { type: "strike", regex: /~~([^\s~](?:[^~]*[^\s~])?)~~/ },
  { type: "italic", regex: /\*([^\s*](?:[^*]*[^\s*])?)\*/ },
];

export function parseInline(text: string, depth = 0): InlineNode[] {
  if (!text) return [];
  if (depth > 6) return [{ type: "text", text }];
  const nodes: InlineNode[] = [];
  let rest = text;
  while (rest.length > 0) {
    let best: { pattern: InlinePattern; match: RegExpExecArray } | null = null;
    for (const pattern of INLINE_PATTERNS) {
      const match = pattern.regex.exec(rest);
      if (!match) continue;
      if (!best || match.index < best.match.index) {
        best = { pattern, match };
      }
    }
    if (!best) {
      nodes.push({ type: "text", text: rest });
      break;
    }
    const { pattern, match } = best;
    if (match.index > 0) {
      nodes.push({ type: "text", text: rest.slice(0, match.index) });
    }
    if (pattern.type === "bible") {
      nodes.push({ type: "bible", id: match[1], name: match[2] || match[1] });
    } else if (pattern.type === "boldItalic") {
      nodes.push({
        type: "bold",
        children: [{ type: "italic", children: parseInline(match[1], depth + 1) }],
      });
    } else {
      nodes.push({ type: pattern.type, children: parseInline(match[1], depth + 1) });
    }
    rest = rest.slice(match.index + match[0].length);
  }
  return nodes;
}

/** Plain text of an inline string: markup removed, bible tokens → name. */
export function inlinePlainText(text: string): string {
  const walk = (nodes: InlineNode[]): string =>
    nodes
      .map((node) => {
        if (node.type === "text") return node.text;
        if (node.type === "bible") return node.name;
        return walk(node.children);
      })
      .join("");
  return walk(parseInline(text));
}

/** Plain text of one stored line (block prefix + inline markup removed). */
export function stripMarkup(line: string): string {
  const block = parseBlock(line);
  if (block.kind === "divider") return "";
  return inlinePlainText(block.text);
}

/** Word count of a stored body (markup stripped, tokens count as names). */
export function countWords(body: string): number {
  let count = 0;
  for (const line of body.split("\n")) {
    const plain = stripMarkup(line).trim();
    if (plain) count += plain.split(/\s+/).length;
  }
  return count;
}

/** Longest stored line length — >MAX_PARAGRAPH_CHARS splits server-side. */
export function longestLineLength(body: string): number {
  return body.split("\n").reduce((max, line) => Math.max(max, line.trim().length), 0);
}

/**
 * Split any line longer than `max` chars into multiple lines at
 * sentence/space boundaries, mirroring the backend chunkBody split.
 * The editor runs this before saving so one stored line always equals
 * one reader paragraph (paragraph-comment indexes stay stable).
 * Bold/underline markers left unbalanced by a cut are closed on the
 * first part and reopened on the next; bible tokens are never cut.
 */
export function splitLongParagraphs(body: string, max = MAX_PARAGRAPH_CHARS): string {
  const out: string[] = [];
  for (const rawLine of body.split("\n")) {
    let line = rawLine.trim();
    if (!line) continue;
    while (line.length > max) {
      const window = line.slice(0, max);
      let cut = -1;
      for (let i = window.length - 1; i > max / 2; i--) {
        if (
          (window[i] === "." || window[i] === "!" || window[i] === "?") &&
          line[i + 1] === " "
        ) {
          cut = i + 1;
          break;
        }
      }
      if (cut < 0) cut = window.lastIndexOf(" ");
      if (cut <= 0) cut = max;
      // Never cut inside a bible token: back up to before it.
      const tokenStart = line.lastIndexOf("[[bible:", cut);
      if (tokenStart >= 0) {
        const tokenEnd = line.indexOf("]]", tokenStart);
        if (tokenEnd >= cut && tokenStart > 0) cut = tokenStart;
      }
      let head = line.slice(0, cut).trimEnd();
      let tail = line.slice(cut).trimStart();
      for (const marker of ["**", "__", "~~"]) {
        const occurrences = head.split(marker).length - 1;
        if (occurrences % 2 === 1) {
          head += marker;
          tail = marker + tail;
        }
      }
      out.push(head);
      line = tail;
    }
    if (line) out.push(line);
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// React rendering (reader + editor preview)
// ---------------------------------------------------------------------------

export function renderInline(text: string, keyPrefix = ""): ReactNode[] {
  const renderNodes = (nodes: InlineNode[], prefix: string): ReactNode[] =>
    nodes.map((node, i) => {
      const key = `${prefix}-${i}`;
      switch (node.type) {
        case "text":
          return <span key={key}>{node.text}</span>;
        case "bible":
          // Readers see the plain name — no token chrome, no link.
          return <span key={key}>{node.name}</span>;
        case "bold":
          return <strong key={key}>{renderNodes(node.children, key)}</strong>;
        case "italic":
          return <em key={key}>{renderNodes(node.children, key)}</em>;
        case "underline":
          return <u key={key}>{renderNodes(node.children, key)}</u>;
        case "strike":
          return <s key={key}>{renderNodes(node.children, key)}</s>;
      }
    });
  return renderNodes(parseInline(text), keyPrefix);
}

/**
 * Render one stored line as its block element. `className` is appended
 * to the block (the reader uses it for comment-icon padding).
 */
/**
 * Standard novel typesetting (Maulana, 2026-12-13): justified text,
 * first-line indent — except the first paragraph and paragraphs after
 * a heading, scene break, or quote. Dialogue indents like prose.
 */
export function shouldIndentParagraph(previousLine: string | null): boolean {
  if (previousLine === null) return false;
  const prev = parseBlock(previousLine).kind;
  return prev === "paragraph";
}

export function FormattedBlock({
  line,
  className = "",
  indent = false,
}: {
  line: string;
  className?: string;
  indent?: boolean;
}) {
  const block = parseBlock(line);
  switch (block.kind) {
    case "divider":
      return (
        <div
          aria-hidden="true"
          className={`select-none text-center font-reader text-ice-deep/70 dark:text-ice-bright/70 ${className}`}
        >
          ❦
        </div>
      );
    case "heading":
      return (
        <h2
          className={`text-center font-display text-lg font-bold uppercase leading-snug tracking-[0.18em] text-navy [font-variant-caps:small-caps] dark:text-white sm:text-xl ${className}`}
        >
          {renderInline(block.text, "h")}
        </h2>
      );
    case "quote":
      return (
        <blockquote
          className={`border-l-4 border-ice pl-5 italic text-ink/85 dark:text-white/85 ${className}`}
        >
          {renderInline(block.text, "q")}
        </blockquote>
      );
    default:
      return (
        <p
          className={`whitespace-pre-wrap text-justify [hyphens:auto] ${indent ? "[text-indent:1.5em]" : ""} ${className}`}
        >
          {renderInline(block.text, "p")}
        </p>
      );
  }
}

/**
 * Render one reader paragraph (one backend chunk). Real chunks are a
 * single stored line; legacy/mock paragraphs may contain single line
 * breaks, rendered as <br/> unless a line carries a block prefix.
 * Paragraph indexing is the caller's array — this never splits or
 * merges entries.
 */
export function FormattedParagraph({
  text,
  className = "",
  indent = false,
}: {
  text: string;
  className?: string;
  indent?: boolean;
}) {
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length <= 1) {
    return <FormattedBlock line={lines[0] ?? ""} className={className} indent={indent} />;
  }
  const hasBlockLine = lines.some((line) => parseBlock(line).kind !== "paragraph");
  if (hasBlockLine) {
    return (
      <div className={`space-y-4 ${className}`}>
        {lines.map((line, i) => (
          <FormattedBlock key={i} line={line} />
        ))}
      </div>
    );
  }
  return (
    <p className={`whitespace-pre-wrap text-justify [hyphens:auto] ${indent ? "[text-indent:1.5em]" : ""} ${className}`}>
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 && <br />}
          {renderInline(line.trim(), `l${i}`)}
        </span>
      ))}
    </p>
  );
}
