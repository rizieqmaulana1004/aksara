// Reader login gate (Maulana): reading requires an account, so a
// guest / ended session opening a chapter must see a clear login
// prompt with a button back to the chapter — never a silent
// redirect and never "Bab tidak bisa dimuat" for a 401.
// Run: node --test lib/readerLoginGate.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const reader = readFileSync(join(root, "components/ReaderClient.tsx"), "utf8");

test("401 becomes the login state, initial and infinite-scroll alike", () => {
  assert.match(reader, /setInitial\(\{ kind: "login" \}\)/);
  assert.match(reader, /setTail\(\{ kind: "login", number: target \}\)/);
});

test("no silent redirect to /login from the reader", () => {
  assert.doesNotMatch(reader, /router\.replace\(`\/login/);
});

test("login prompt button returns to the chapter after login", () => {
  assert.match(reader, /href=\{`\/login\?next=\$\{encodeURIComponent\(next\)\}`\}/);
  assert.match(reader, /const next = `\/novel\/\$\{slug\}\/chapter\/\$\{chapterNumber\}`/);
  assert.match(reader, /t\.loginRequiredBody/);
});

test("guest / cleared session renders the prompt, not the loader", () => {
  assert.match(reader, /if \(!user \|\| initial\.kind === "login"\)/);
});

// Audit Melfisa #1: free chapters (Madame Bovary 1-2, Emma 1) in a
// signed-in session dead-ended on "Gagal memuat bab" + futile retry.
// Root: staff accounts are console-only, so the server answers
// chapter content with 403 staff_console_only — which the reader
// lumped into the generic load error. It must classify that (and
// the other definitive answers) into honest states instead.
test("staff_console_only becomes the staff card, never the generic error", () => {
  assert.match(reader, /isStaffConsoleOnlyError\(err\)\) return \{ kind: "staff" \}/);
  assert.match(reader, /setInitial\(\{ kind: "staff" \}\)/);
  assert.match(reader, /setTail\(\{ kind: "staff", number: target \}\)/);
  assert.match(reader, /href="\/admin"/);
});

test("404 and 429 are honest states, not the generic load error", () => {
  assert.match(reader, /err\.status === 404\) return \{ kind: "notfound" \}/);
  assert.match(reader, /err\.status === 429\) return \{ kind: "ratelimited" \}/);
  assert.match(reader, /setInitial\(\{ kind: "notfound" \}\)/);
  assert.match(reader, /setInitial\(\{ kind: "ratelimited" \}\)/);
});
