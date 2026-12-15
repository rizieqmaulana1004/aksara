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
  // Batch D leftovers: "Penulis:Audit Author·3bab" (label-colon +
  // separator + number-unit split across JSX children) and
  // "Semuajenis"-style joins. Joined copy must be ONE template
  // string everywhere, not just catalog/marketplace surfaces.
  { name: "separator-space adjacency", re: /·\{" "\}/ },
  { name: "colon-space adjacency", re: /:\{" "\}/ },
  { name: "number-unit adjacency", re: /\} \{t\.(coins|chapters|words)\}/ },
  { name: "label-colon adjacency", re: /^\s*\{t\.[A-Za-z]+\}: \{/m },
  // {expr}{expr} on one line in JSX text (attributes use = first)
  // {expr}{expr} with no explicit {" "} between them
  { name: "expression-expression adjacency", re: /^\s*\{(?!"[^"]*"\})[^{}]+\}\{(?!" "\})[^{}]+\}\s*$/m },
  // Stray closing brace inside a template literal: `${n} ${t.coins}}`
  // renders "15 koin}". The interpolation already closed; a second }
  // before the backtick is always literal garbage in copy.
  { name: "stray brace in template", re: /\}\}`/ },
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

// Audit 2026-12-14 (worker C): "10koin" / "1.000koin" (reader
// paywall), "Indonesia→ Inggris·3bab" (marketplace job card),
// "Misteri·Bahasa Indonesia" (hero/detail meta), "olehDev Nguyen"
// (byline), "Sedang Populer10 novel" (section heading) all came
// from the same family: a number/unit or separator split across
// JSX children. Joined copy in these surfaces must be ONE template
// string. Scoped to the catalog/marketplace/detail/reader files
// so other surfaces can adopt it file by file.
const JOINED_COPY_FILES = [
  "components/FilterBar.tsx",
  "components/HomeClient.tsx",
  "components/HeroCarousel.tsx",
  "components/ReaderClient.tsx",
  "components/NovelCover.tsx",
  "components/SearchCard.tsx",
  "components/MarketplaceClient.tsx",
  "components/TalentSearch.tsx",
  "components/NovelDetailClient.tsx",
];

const JOINED_COPY_BAD: { name: string; re: RegExp }[] = [
  // {cost} {t.coins} / {count} {t.chapters} / {words} {t.words}
  { name: "number-unit adjacency", re: /\} \{t\.(coins|chapters|words)\}/ },
  // {genre} ·{" "} next-line {language} — separator split from its words
  { name: "separator adjacency", re: /\} ·\{|·\{" "\}\s*$/m },
  // {`${t.by} `}<span>{name}</span> — byline split from the name
  { name: "byline-element adjacency", re: /\{`\$\{t\.by\} `\}</ },
];

test("catalog/marketplace/detail/reader copy is joined in one template", () => {
  const hits: string[] = [];
  for (const rel of JOINED_COPY_FILES) {
    const src = readFileSync(join(root, rel), "utf8");
    for (const { name, re } of JOINED_COPY_BAD) {
      const m = src.match(re);
      if (m) hits.push(`${rel}: ${name}: ${m[0].trim()}`);
    }
  }
  assert.deepEqual(hits, []);
});

test("writing-tools label is spelled Alat Tulis / Writing Tools", () => {
  const dict = readFileSync(join(root, "lib/dictionaries.ts"), "utf8");
  assert.ok(!dict.includes("Tulls"));
  assert.ok(dict.includes('fixWritingTools: "Alat Tulis"'));
  assert.ok(dict.includes('fixWritingTools: "Writing Tools"'));
  const editor = readFileSync(
    join(root, "components/WriteEditorClient.tsx"),
    "utf8",
  );
  assert.ok(!editor.includes("Tulls"));
  assert.ok(editor.includes("t.fixWritingTools"));
});

test("homepage filter dialog portals above the catalog cards", () => {
  // Regression: the filter panel was an absolutely-positioned
  // popover inside the browse section and the "Sedang Populer"
  // cards painted over it, so genre buttons were unclickable.
  // It must render through ModalShell (portal to body).
  const src = readFileSync(join(root, "components/FilterBar.tsx"), "utf8");
  assert.ok(src.includes("<ModalShell"));
  assert.ok(!src.includes("sm:absolute"));
});
