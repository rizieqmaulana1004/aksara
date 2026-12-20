// Ranking design (Rizieq 2026-12-20): variant A framed rows on
// Beranda, variant B podium 2-1-3 for contest/event ranking.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => readFileSync(join(root, p), "utf8");

test("row A: framed, medal numerals, honest readers metric", () => {
  const list = read("components/RankingList.tsx");
  assert.ok(list.includes("rounded-2xl border border-ink/10"));
  assert.ok(list.includes("dark:border-white/10"));
  assert.ok(list.includes("#d99a00"), "gold 1");
  assert.ok(list.includes("#8b98a5"), "silver 2");
  assert.ok(list.includes("#b06a35"), "bronze 3");
  assert.ok(list.includes("novel.readsCount"), "real metric");
  assert.ok(list.includes("t.readersLabel"), "honest label");
  assert.ok(list.includes("aspect-[2/3] w-11"), "small whole cover");
});

test("podium B: 2-1-3 order, rows 4-10, click to detail", () => {
  const list = read("components/RankingList.tsx");
  assert.ok(list.includes("[top[1], top[0], top[2]]"));
  assert.ok(list.includes("top.slice(3)"));
  assert.ok(list.includes("rank={i + 4}"));
  assert.ok(list.includes("href={`/novel/${novel.id}`}"));
});

test("installed: Beranda rows + Jelajahi ranking podium", () => {
  const home = read("components/HomeClient.tsx");
  assert.ok(home.includes('from "@/components/RankingList"'));
  assert.ok(home.includes("<RankingRow novel={novel}"));
  const browse = read("components/BrowseClient.tsx");
  assert.ok(browse.includes("<RankingPodium novels={browse.slice(0, 10)}"));
  assert.ok(browse.includes("rank={i + 11}"), "rest stays ranked");
});
