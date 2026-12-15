// Mobile layout guards (Melfisa HP audit, head 69572c8, 390x844).
//
// Root causes pinned here so the class cannot regress silently:
// 1. Overflow: `grid lg:grid-cols-[220px_1fr]` has one implicit
//    column on phones; implicit tracks size to max-content, so the
//    role-studio nav row stretched the column to 486-959px and every
//    action button landed off-screen (overflow-x: clip hid it).
//    globals.css gives .grid a minmax(0,1fr) base column and lets
//    grid items shrink; utilities still override.
// 2. Glued/split words: "Belumada rating", "AbsenHarian",
//    "15Des2026,19.20" are single text nodes — the space exists in
//    the DOM but Plus Jakarta's narrow space (plus negative heading
//    tracking) reads as glued; conversely uppercase labels at
//    tracking >= 0.1em split into fake words ("RAT ING",
//    "MARKET PLACE"). Body word-spacing + calmer label tracking.
// 3. Touch targets under 40px were systematic in the shared button
//    sizing system itself (secondary/ghost 38, small/pill 34).
// Run: node --test lib/mobileLayout.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { likeRatingOf } from "./mock.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const globals = read("app/globals.css");

// Surfaces this audit owned: layout shell, role studios, coins
// referral, hero/detail/cover. (Editor/reader/admin have their own
// streams; the shared globals rules above cover them at the root.)
const FOCUS = [
  "components/AppShell.tsx",
  "components/CoinsClient.tsx",
  "components/HeroCarousel.tsx",
  "components/NovelDetailClient.tsx",
  "components/NovelCover.tsx",
  "components/StudioRolePanels.tsx",
  "components/EditorStudioClient.tsx",
  "components/StudioVoiceClient.tsx",
  "components/StudioIllustratorClient.tsx",
  "components/TranslatorWorkbench.tsx",
  "components/SuggestionModePanel.tsx",
  "components/EditorWorkspace.tsx",
  "components/ThemeToggle.tsx",
  "components/LegalPage.tsx",
  "components/ReportButton.tsx",
  "components/PlagiarismClaim.tsx",
];

test("grid base column cannot size to max-content (role-studio overflow)", () => {
  assert.match(globals, /\.grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(globals, /\.grid > \*\s*\{\s*min-width:\s*0;/);
  // The three role-studio shells also state it explicitly, with a
  // shrinkable nav, so a globals refactor cannot reopen the P1.
  for (const file of [
    "components/EditorStudioClient.tsx",
    "components/StudioVoiceClient.tsx",
    "components/StudioIllustratorClient.tsx",
  ]) {
    const src = read(file);
    assert.ok(
      src.includes("grid grid-cols-[minmax(0,1fr)]"),
      `${file}: missing explicit phone column`,
    );
    assert.ok(src.includes("min-w-0 lg:sticky"), `${file}: nav must shrink`);
  }
  // Coins referral: the long link code sized the implicit column
  // and pushed the Salin button to right=500px.
  assert.ok(
    read("components/CoinsClient.tsx").includes(
      "grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2",
    ),
  );
});

test("word spacing root fix present; label tracking stays calm", () => {
  // Re-audit 2026-12-16: 0.03em was not enough — Jakarta's space
  // advance is 0.17em (measured from the shipped woff2), so the
  // body correction is 0.09em (effective ~0.26em) and Newsreader
  // text (0.229em space) opts back down to 0.01em.
  assert.match(globals, /word-spacing:\s*0\.09em;/);
  assert.match(globals, /\.font-reader,[\s\S]*?word-spacing:\s*0\.01em;/);
  // Touch floor: coarse pointers never render a button/select/
  // tab/text input under 40px, whatever utility it carries.
  assert.match(globals, /@media \(pointer: coarse\) \{[\s\S]*?min-height:\s*40px !important;/);
  for (const cls of ["aks-kicker", "aks-stat-label"]) {
    const m = globals.match(
      new RegExp(`\\.${cls} \\{[^}]*tracking-\\[([0-9.]+)em\\]`),
    );
    assert.ok(m, `${cls} tracking not found`);
    assert.ok(Number(m[1]) <= 0.07, `${cls} tracking ${m[1]}em splits words`);
  }
  // No wide-tracking uppercase labels in the audited surfaces
  // (cover imprint at 0.14em/9px is the one deliberate exception).
  for (const file of FOCUS) {
    const src = read(file);
    const wide = [...src.matchAll(/tracking-\[(0\.\d+)em\]/g)]
      .map((m) => Number(m[1]))
      .filter((v) => v >= 0.16);
    assert.deepEqual(wide, [], `${file}: tracking ${wide} splits words`);
    assert.ok(!/tracking-(widest|wider)/.test(src), `${file}: tracking-widest`);
  }
});

test("shared button system and audited surfaces keep >=40px targets", () => {
  for (const cls of [
    "aks-btn-primary",
    "aks-btn-secondary",
    "aks-btn-ghost",
    "aks-btn-danger",
    "aks-btn-sm",
    "aks-pill",
  ]) {
    const m = globals.match(
      new RegExp(`\\.${cls} \\{[^}]*min-h-\\[(\\d+)px\\]`),
    );
    assert.ok(m, `${cls} min-h not found`);
    assert.ok(Number(m[1]) >= 40, `${cls} is ${m[1]}px`);
  }
  for (const file of FOCUS) {
    const small = [...read(file).matchAll(/min-h-\[(\d+)px\]/g)]
      .map((m) => Number(m[1]))
      .filter((v) => v >= 28 && v < 40); // badges (18px) are not targets
    assert.deepEqual(small, [], `${file}: min-h ${small} under 40px`);
  }
});

test("hero/detail phones: cover beside title, stats not truncated", () => {
  const hero = read("components/HeroCarousel.tsx");
  assert.ok(hero.includes("grid-cols-[104px_minmax(0,1fr)]"));
  assert.ok(hero.includes("grid-cols-2"), "hero stats 2-col on phones");
  assert.ok(!hero.includes('<span className="truncate">{stat.value}</span>'));
  const detail = read("components/NovelDetailClient.tsx");
  assert.ok(detail.includes("grid-cols-[104px_minmax(0,1fr)]"));
});

test("zero rating means no rating, never 0,0", () => {
  assert.equal(likeRatingOf({ likeRating: 0, ratingPercent: 0 }), null);
  assert.equal(likeRatingOf({ likeRating: null, ratingPercent: null }), null);
  assert.equal(likeRatingOf({ likeRating: 4.6, ratingPercent: null }), 4.6);
  assert.equal(likeRatingOf({ likeRating: null, ratingPercent: 92 }), 4.6);
});
