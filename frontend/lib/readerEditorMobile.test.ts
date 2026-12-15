// HP defects from Maulana's screenshots (2026-12-16):
// 1. Reader: novel/chapter title squeezed into a narrow vertical
//    column beside the chapter text. The header must stack —
//    title full-width above the text, controls in their own row —
//    never a flex row where the title is the only shrinkable item
//    between the chapter-list pill and the font-size control.
// 2. Editor ⋯ menu covered by the Struktur Konflik rail: the menu
//    lives in the header's stacking context (was z-30), while the
//    rail is z-30 later in the DOM and the floating pinned-doc
//    (Outline) button is z-40, so both painted over the open menu.
//    Header is z-[45] (drawers z-50+ still above), the menu is
//    capped to the phone viewport, and the pinned button is
//    normal menu-item size instead of a 48px/70vw floating pill.
// Run: node --test lib/readerEditorMobile.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const reader = read("components/ReaderClient.tsx");
const preview = read("components/ChapterPreviewClient.tsx");
const editor = read("components/WriteEditorClient.tsx");
const graph = read("components/ConflictGraphEditor.tsx");

test("reader title is full-width above the chapter text on phones", () => {
  assert.ok(reader.includes('<header className="w-full min-w-0">'));
  assert.ok(
    reader.includes(
      "block w-full min-w-0 break-words px-2 text-center font-reader",
    ),
    "novel title must be a full-width block",
  );
  // Meta row stacks on phones; the chapter title gets the whole
  // row instead of shrinking between pill + font controls.
  assert.ok(
    reader.includes(
      "flex w-full min-w-0 flex-col items-center gap-2 sm:flex-row",
    ),
  );
  assert.ok(
    reader.includes(
      "aks-meta w-full min-w-0 break-words text-center sm:w-auto",
    ),
  );
  assert.ok(
    !reader.includes("aks-meta min-w-0 truncate"),
    "squeezed truncate title row must not come back",
  );
  // Chapter heading + segment also state full width explicitly.
  assert.ok(reader.includes("block w-full min-w-0 break-words px-1 text-center"));
  assert.ok(reader.includes('className="w-full min-w-0"\n            aria-label={formatChapterTitle('));
  // Preview page (reader-like) titles likewise.
  assert.ok(preview.includes("aks-kicker block w-full min-w-0 break-words text-center"));
  assert.ok(preview.includes("block w-full min-w-0 break-words text-center font-reader"));
});

test("editor header stacking outranks rail and floating pin button", () => {
  assert.ok(
    editor.includes('<header className="relative z-[45] flex h-12'),
    "header (menu's stacking context) must be z-[45]",
  );
  // The things it must beat, pinned so a bump there reopens this:
  assert.ok(graph.includes('className="z-30 flex w-16 shrink-0'), "graph rail z-30");
  assert.ok(editor.includes("fixed right-4 z-40 inline-flex min-h-[44px]"), "pin button z-40");
  // Drawers stay above the header menu.
  assert.ok(editor.includes("fixed inset-0 z-50 ${sidebarOpen"));
});

test("editor ⋯ menu fits the phone viewport", () => {
  assert.ok(
    editor.includes(
      "fixed inset-x-3 top-[52px] z-50 max-h-[calc(100dvh-64px)] w-auto max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain",
    ),
  );
});

test("pinned Outline button is normal menu-item size, not a huge pill", () => {
  assert.ok(
    editor.includes(
      "min-h-[44px] max-w-[min(60vw,220px)] items-center gap-1.5 rounded-full bg-ice-calm px-3.5 text-sm",
    ),
  );
  assert.ok(editor.includes("[&_svg]:h-[18px] [&_svg]:w-[18px]"));
  assert.ok(
    !editor.includes("min-h-[48px] max-w-[70vw]"),
    "oversized floating pill must not come back",
  );
  // Struktur canvas has no mobile symbol bar: hug the corner.
  assert.ok(editor.includes("bottom-[max(1rem,env(safe-area-inset-bottom))]"));
});
