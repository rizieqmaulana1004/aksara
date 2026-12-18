// Audit klik user (Melfisa): guest chapter gate must not claim a
// session ended and must offer Daftar; quick view needs a real
// tap target; register shows one chooser, not a dialog over it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => readFileSync(join(root, p), "utf8");

test("guest gate copy is honest and offers register", () => {
  const dict = read("lib/dictionaries.ts");
  assert.doesNotMatch(dict, /Sesi mungkin sudah berakhir/);
  assert.doesNotMatch(dict, /Your session may have ended/);
  assert.match(read("components/ReaderClient.tsx"), /\/register\?next=/);
});

test("quick view opens via a 44px tap button, provider mounted", () => {
  const card = read("components/NovelCard.tsx");
  assert.match(card, /useQuickView/);
  assert.match(card, /h-11 w-11/);
  assert.match(card, /aria-haspopup="dialog"/);
  assert.match(read("app/layout.tsx"), /<QuickViewProvider>/);
});

test("rating badge reserve keeps author name clear", () => {
  assert.match(read("components/NovelCover.tsx"), /pr-14/);
});

test("register chooser is inline only, no stacked dialog", () => {
  const auth = read("components/AuthForm.tsx");
  assert.doesNotMatch(auth, /chooserOpen/);
  assert.match(auth, /onClick=\{\(\) => setAccountType\(null\)\}/);
});

test("studio/event gates explain before login, no silent redirect", () => {
  assert.match(read("components/EventsClient.tsx"), /gateEventTitle/);
  assert.match(read("components/StudioHubClient.tsx"), /gateStudioTitle/);
  assert.doesNotMatch(read("components/EventsClient.tsx"), /LoginPrompt redirect/);
  assert.doesNotMatch(read("components/StudioHubClient.tsx"), /LoginPrompt redirect/);
});

test("filter sections start closed and compact on phones", () => {
  const bar = read("components/FilterBar.tsx");
  assert.match(bar, /useState<string \| null>\(null\)/);
  assert.match(bar, /min-h-\[44px\]/);
});

test("bible token keeps brackets in character names", () => {
  assert.match(read("lib/formatChapter.tsx"), /\\]\\(?!\\]\\]\\)/);
  assert.doesNotMatch(read("lib/microHelpers.ts"), /replace\(\/\[\\|\\\]\]\/g/);
});

test("chart axis slices to chosen range; private novel has no public link", () => {
  assert.match(read("components/StudioHubClient.tsx"), /visiblePoints/);
  assert.match(read("components/StudioNovelManagerClient.tsx"), /novel\.isPublic/);
});

test("guest Studio/Event nav lands on gate explanation, sub-routes still protected", () => {
  const shell = read("components/AppShell.tsx");
  assert.ok(!shell.includes('"/login?next=%2Facara"'), "nav Event must not skip gate");
  assert.ok(!shell.includes('"/login?next=%2Fstudio"'), "nav Studio must not skip gate");
  const guard = read("lib/staffGuard.ts");
  assert.ok(!guard.includes('pathname === "/acara"'));
  assert.ok(!guard.includes('pathname === "/studio"'));
  assert.ok(guard.includes('pathname.startsWith("/studio/")'));
});

test("chapter count label consistent and mention chips heal from bible entries", () => {
  const dict = read("lib/dictionaries.ts");
  assert.ok(dict.includes('wr2ColChapters: "Bab terbit (+draf)"'));
  assert.ok(dict.includes('wr2ColChapters: "Published (+draft)"'));
  const studio = read("components/WriterStudio.tsx");
  assert.ok((studio.match(/chapterCountLabel\(/g) ?? []).length >= 5);
  assert.ok(!studio.includes("formatCount(novel.totalChapters"));
  const editor = read("components/WriteEditorClient.tsx");
  assert.ok(editor.includes("Heal mention chips"));
  assert.ok(editor.includes('querySelectorAll<HTMLElement>(".nv-bible-token[data-bible-id]")'));
});

test("every novel cover shows rating, reads, and likes", () => {
  const card = read("components/NovelCard.tsx");
  assert.ok(card.includes("formatCount(novel.readsCount, lang)"));
  assert.ok(card.includes("formatCount(novel.likesCount, lang)"));
  assert.ok(card.includes("HeartIcon"));
  assert.ok(!card.includes("absolute right-2 top-2"), "rating pill moved into stats row");
});

test("novel detail stats align in four columns on mobile", () => {
  const detail = read("components/NovelDetailClient.tsx");
  assert.ok(detail.includes("grid grid-cols-4 gap-x-3"));
  assert.ok(detail.includes("aks-stat-label whitespace-nowrap"));
});
