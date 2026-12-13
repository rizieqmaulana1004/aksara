// Unit tests for lib/quickJump.ts — run: node --test lib/quickJump.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fuzzyScore, normalizeForSearch, rankQuickJump } from "./quickJump.ts";

test("normalize strips diacritics, case, extra space", () => {
  assert.equal(normalizeForSearch("  Café   DÉJÀ "), "cafe deja");
});

test("empty query matches everything with score 0", () => {
  assert.equal(fuzzyScore("", "Bab 1"), 0);
  assert.equal(fuzzyScore("   ", "Bab 1"), 0);
});

test("non-subsequence does not match", () => {
  assert.equal(fuzzyScore("xyz", "Bab 1 - Awal"), null);
  assert.equal(fuzzyScore("bab", ""), null);
});

test("prefix and word-start matches outrank scattered ones", () => {
  const prefix = fuzzyScore("bab12", "Bab 12 - Pedang Patah") ?? -Infinity;
  const scattered = fuzzyScore("bab12", "Kebangkitan 1 dari 2 dunia") ?? -Infinity;
  assert.ok(prefix > scattered, `${prefix} > ${scattered}`);
  const wordStart = fuzzyScore("pedang", "Bab 3 - Pedang Patah") ?? -Infinity;
  const midWord = fuzzyScore("pedang", "Sepedangan") ?? -Infinity;
  assert.ok(wordStart > midWord);
});

test("rank filters, orders by score, stable on ties and empty query", () => {
  const items = [
    { label: "Catatan riset" },
    { label: "Bab 12 - Pedang Patah" },
    { label: "Bab 1 - Awal" },
    { label: "Outline utama" },
  ];
  const ranked = rankQuickJump(items, "bab12", (i) => i.label);
  assert.equal(ranked[0].item.label, "Bab 12 - Pedang Patah");
  assert.ok(!ranked.some((r) => r.item.label === "Outline utama"));

  const all = rankQuickJump(items, "", (i) => i.label);
  assert.deepEqual(
    all.map((r) => r.item.label),
    items.map((i) => i.label),
  );
});

test("rank respects limit and searches keywords too", () => {
  const items = Array.from({ length: 60 }, (_, i) => ({
    label: `Bab ${i + 1}`,
    keywords: "chapter",
  }));
  assert.equal(rankQuickJump(items, "bab", (i) => i.label).length, 40);
  assert.equal(
    rankQuickJump(items, "chapter", (i) => `${i.label} ${i.keywords}`, 5).length,
    5,
  );
});
