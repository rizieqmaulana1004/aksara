// frontend/lib/writeEditor.ts — DOM ⇄ stored-body conversion for the
// dedicated writing editor. Storage format lives in lib/formatChapter.tsx
// (one paragraph per line; ## heading, > quote, *** divider,
// ::center:: centered, **bold**, *italic*, __underline__, ~~strike~~,
// [[bible:ID|Name]] tokens).
//
// Editor DOM shape: the contentEditable root holds one block element per
// paragraph — <p data-kind="paragraph">, <h2 data-kind="heading">,
// <blockquote data-kind="quote">, <p data-kind="center">, and
// <div data-kind="divider" contenteditable="false">❦</div>. Inline:
// <strong>/<em>/<u> and bible token spans
// <span class="nv-bible-token" contenteditable="false"
//       data-bible-id="…" data-bible-name="…">Name</span>.
//
// All author text is HTML-escaped on the way into the DOM; the stored
// text itself is never interpreted as HTML.

import {
  blockPrefix,
  parseBlock,
  parseInline,
  type BlockKind,
  type InlineNode,
} from "./formatChapter";

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Bible token span HTML (editor-only chrome; readers see plain name). */
export function bibleTokenHtml(id: string, name: string): string {
  return (
    `<span class="nv-bible-token" contenteditable="false" ` +
    `data-bible-id="${escapeHtml(id)}" data-bible-name="${escapeHtml(name)}">` +
    `${escapeHtml(name)}</span>`
  );
}

function inlineNodesToHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return escapeHtml(node.text);
        case "bible":
          return bibleTokenHtml(node.id, node.name);
        case "bold":
          return `<strong>${inlineNodesToHtml(node.children)}</strong>`;
        case "italic":
          return `<em>${inlineNodesToHtml(node.children)}</em>`;
        case "underline":
          return `<u>${inlineNodesToHtml(node.children)}</u>`;
        case "strike":
          return `<s>${inlineNodesToHtml(node.children)}</s>`;
      }
    })
    .join("");
}

/** Inline stored markup → editor HTML (escaped). */
export function inlineToHtml(text: string): string {
  return inlineNodesToHtml(parseInline(text));
}

export const EMPTY_BLOCK_HTML = '<p data-kind="paragraph"><br></p>';

export function blockToHtml(line: string): string {
  const block = parseBlock(line);
  if (block.kind === "divider") {
    return '<div data-kind="divider" contenteditable="false" class="nv-divider" aria-hidden="true">❦</div>';
  }
  const inner = inlineToHtml(block.text) || "<br>";
  switch (block.kind) {
    case "heading":
      return `<h2 data-kind="heading">${inner}</h2>`;
    case "quote":
      return `<blockquote data-kind="quote">${inner}</blockquote>`;
    case "center":
      return `<p data-kind="center" class="nv-center">${inner}</p>`;
    default:
      return `<p data-kind="paragraph">${inner}</p>`;
  }
}

/**
 * Stored body → editor HTML. Blank lines are dropped (the backend
 * ignores them too, so paragraph indexes are unchanged). An empty body
 * yields one empty paragraph block to type into.
 */
export function bodyToHtml(body: string): string {
  const lines = body.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length === 0) return EMPTY_BLOCK_HTML;
  return lines.map(blockToHtml).join("");
}

// ---------------------------------------------------------------------------
// Serialize editor DOM → stored body
// ---------------------------------------------------------------------------

/** Structural node shape so the serializer is testable without a DOM. */
export interface DomNodeLike {
  nodeType: number;
  textContent?: string | null;
  tagName?: string;
  dataset?: Record<string, string | undefined>;
  childNodes?: ArrayLike<DomNodeLike>;
  getAttribute?: (name: string) => string | null;
}

interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

type Run =
  | { kind: "text"; text: string; marks: Marks }
  | { kind: "bible"; id: string; name: string; marks: Marks };

function styleMarks(node: DomNodeLike, marks: Marks): Marks {
  // execCommand with styleWithCSS=false emits <strong>/<em>/<u>, but
  // pasted/restored fragments may carry inline styles instead.
  const style = node.getAttribute?.("style") ?? "";
  if (!style) return marks;
  return {
    bold: marks.bold || /font-weight\s*:\s*(bold|[6-9]00)/i.test(style),
    italic: marks.italic || /font-style\s*:\s*italic/i.test(style),
    underline: marks.underline || /text-decoration[^;]*underline/i.test(style),
    strike: marks.strike || /text-decoration[^;]*line-through/i.test(style),
  };
}

function collectRuns(node: DomNodeLike, marks: Marks, runs: Run[]): void {
  if (node.nodeType === 3) {
    const text = (node.textContent ?? "").replace(/\u00a0/g, " ");
    if (text) runs.push({ kind: "text", text, marks });
    return;
  }
  if (node.nodeType !== 1) return;
  const tag = (node.tagName ?? "").toUpperCase();
  if (tag === "BR") {
    // A line break inside a paragraph (Shift+Enter / empty-block filler)
    // becomes a space: storage is one paragraph per line.
    runs.push({ kind: "text", text: " ", marks });
    return;
  }
  const bibleId = node.dataset?.bibleId ?? node.getAttribute?.("data-bible-id");
  if (bibleId) {
    const name =
      node.dataset?.bibleName ??
      node.getAttribute?.("data-bible-name") ??
      node.textContent ??
      bibleId;
    runs.push({ kind: "bible", id: bibleId, name: name.trim() || bibleId, marks });
    return;
  }
  const next: Marks = styleMarks(node, {
    bold: marks.bold || tag === "STRONG" || tag === "B",
    italic: marks.italic || tag === "EM" || tag === "I",
    underline: marks.underline || tag === "U",
    strike: marks.strike || tag === "S" || tag === "DEL" || tag === "STRIKE",
  });
  const children = node.childNodes ?? [];
  for (let i = 0; i < children.length; i++) {
    collectRuns(children[i], next, runs);
  }
}

function sameMarks(a: Marks, b: Marks): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strike === b.strike
  );
}

function emitRun(run: Run): string {
  const core =
    run.kind === "bible"
      ? `[[bible:${run.id}|${run.name.replace(/[|\]]/g, "")}]]`
      : run.text;
  if (!core.trim() && run.kind === "text") return core;
  let out = core;
  if (run.marks.bold && run.marks.italic) out = `***${out}***`;
  else if (run.marks.bold) out = `**${out}**`;
  else if (run.marks.italic) out = `*${out}*`;
  if (run.marks.underline) out = `__${out}__`;
  if (run.marks.strike) out = `~~${out}~~`;
  return out;
}

function serializeBlockInline(block: DomNodeLike): string {
  const runs: Run[] = [];
  const children = block.childNodes ?? [];
  const base: Marks = { bold: false, italic: false, underline: false, strike: false };
  for (let i = 0; i < children.length; i++) {
    collectRuns(children[i], base, runs);
  }
  // Merge adjacent text runs with identical marks.
  const merged: Run[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.kind === "text" &&
      run.kind === "text" &&
      sameMarks(last.marks, run.marks)
    ) {
      last.text += run.text;
    } else {
      merged.push(run.kind === "text" ? { ...run } : run);
    }
  }
  return merged.map(emitRun).join("").trim();
}

function blockKindOf(node: DomNodeLike): BlockKind {
  const declared = node.dataset?.kind;
  if (
    declared === "heading" ||
    declared === "quote" ||
    declared === "divider" ||
    declared === "center" ||
    declared === "paragraph"
  ) {
    return declared;
  }
  const tag = (node.tagName ?? "").toUpperCase();
  if (tag === "H1" || tag === "H2" || tag === "H3") return "heading";
  if (tag === "BLOCKQUOTE") return "quote";
  const style = node.getAttribute?.("style") ?? "";
  const className = node.getAttribute?.("class") ?? "";
  if (/text-align\s*:\s*center/i.test(style) || className.includes("nv-center")) {
    return "center";
  }
  if (className.includes("nv-divider")) return "divider";
  return "paragraph";
}

/**
 * Editor root → stored body (one paragraph per line, empty blocks
 * dropped). Bare text nodes at the root (browser quirks) become their
 * own paragraph lines.
 */
export function serializeEditor(root: {
  childNodes: ArrayLike<DomNodeLike>;
}): string {
  const lines: string[] = [];
  const children = root.childNodes;
  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    if (node.nodeType === 3) {
      const text = (node.textContent ?? "").replace(/\u00a0/g, " ").trim();
      if (text) lines.push(text);
      continue;
    }
    if (node.nodeType !== 1) continue;
    const tag = (node.tagName ?? "").toUpperCase();
    if (tag === "BR") continue;
    const kind = blockKindOf(node);
    if (kind === "divider") {
      lines.push("***");
      continue;
    }
    const inline = serializeBlockInline(node);
    if (!inline) continue;
    lines.push(blockPrefix(kind) + inline);
  }
  return lines.join("\n");
}
