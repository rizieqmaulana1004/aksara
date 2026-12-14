// Spacing regression lint (Melfisa re-audit): joined words like
// "olehDev Tan", "Baca Sekarang→", "©2026Novelovia",
// "yourNovelovia", "Marketplace→", "Novelovia.Seluruh…" came from
// JSX text/expression adjacency, where whitespace at expression
// boundaries (or inside flex containers) is dropped from
// textContent even though the visual gap looks fine. Joined copy
// must be ONE template string (or an explicit {" "} / leading-space
// glyph) so the space is part of the text node itself.
// Run: node --test lib/spacing.test.ts
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

// Every surface counts, ReaderClient included (it was excluded
// while another fix stream owned it; its adjacency is clean now).
const files = [...tsxFiles(join(root, "app")), ...tsxFiles(join(root, "components"))];

const BAD: { name: string; re: RegExp }[] = [
  // {t.by}{" "} / {t.by} <span> — byline joins (use `${t.by} ${name}`)
  { name: "byline adjacency", re: /\{t\.by\}(\{" "\}|\s*<)/ },
  // {t.readNow} → — label + arrow as separate JSX children
  { name: "label-arrow adjacency", re: /\{[^{}]+\} →(?=\s*\n|\s*<\/)/ },
  // {"© "}{year} — copyright joins
  { name: "copyright adjacency", re: /\{"© ?"\}\{/ },
  // {`© ${year} Novelovia. `} + next expression on the following
  // line — the footer must be one template string.
  { name: "footer split template", re: /Novelovia\. `\}\s*\n\s*\{/ },
  // Separator/arrow glyph spans glued to the preceding word:
  // <span>·</span> / <span>→</span> / <span>↓</span> render as
  // "Fantasy·Romance" / "Marketplace→" in textContent. The glyph
  // must carry its space: {" · "} / {" →"} / {" ↓"}.
  { name: "glyph span without leading space", re: />[·→↓↑]</ },
  // Arrow alone on its own JSX line inside a span (same join).
  { name: "arrow-only JSX line", re: /^\s*→\s*$/m },
  // {expr}{expr} on one line in JSX text (attributes use = first)
  // {expr}{expr} with no explicit {" "} between them
  { name: "expression-expression adjacency", re: /^\s*\{(?!"[^"]*"\})[^{}]+\}\{(?!" "\})[^{}]+\}\s*$/m },
];

test("no JSX word-join adjacency patterns in app/components", () => {
  const hits: string[] = [];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const { name, re } of BAD) {
      const m = src.match(re);
      if (m) hits.push(`${file.replace(root, "")}: ${name}: ${m[0].trim()}`);
    }
  }
  assert.deepEqual(hits, []);
});

test("i18n copy never glues a word onto Novelovia", () => {
  const src = readFileSync(join(root, "lib/dictionaries.ts"), "utf8");
  const glued = src.match(/[a-z]Novelovia/g) ?? [];
  assert.deepEqual(glued, []);
  // The exact strings behind "yourNovelovia" / "toNovelovia".
  assert.ok(src.includes('"Create your Novelovia account"'));
  assert.ok(src.includes('"Log in to Novelovia"'));
});
