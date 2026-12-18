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
