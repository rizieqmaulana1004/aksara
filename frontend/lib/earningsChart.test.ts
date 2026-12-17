// Universal earnings chart categories (Maulana, 2026-12-17):
// default view is Total (all categories stacked); each category
// (writer/editor/translator/illustrator/voice/gift/...) is a
// filter. Run: node --test lib/earningsChart.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import {
  EARNINGS_CATEGORIES,
  earningsPointValue,
  earningsRangeTotal,
  earningsSegments,
  earningsTodayValue,
  type EarningsSeries,
} from "./earningsChart.ts";

const zero = {
  writer: 0, editor: 0, translator: 0, illustrator: 0,
  voice_over: 0, gift: 0, original_author: 0, other: 0,
};
const series: EarningsSeries = {
  range: 30,
  granularity: "day",
  timezone: "Asia/Jakarta",
  total: 100,
  today: 30,
  todayByCategory: { ...zero, writer: 20, gift: 10 },
  categoryTotals: { ...zero, writer: 60, editor: 15, voice_over: 5, gift: 20 },
  points: [
    {
      date: "2026-12-17",
      coins: 30,
      byCategory: { ...zero, writer: 20, gift: 10 },
    },
    { date: "2026-12-16", coins: 0, byCategory: { ...zero } },
  ],
};

test("total is the default: all categories stacked", () => {
  assert.equal(earningsPointValue(series.points[0], "total"), 30);
  assert.equal(earningsRangeTotal(series, "total"), 100);
  assert.equal(earningsTodayValue(series, "total"), 30);
  assert.deepEqual(earningsSegments(series.points[0], "total"), [
    { category: "writer", coins: 20 },
    { category: "gift", coins: 10 },
  ]);
});

test("category filter isolates one source", () => {
  assert.equal(earningsPointValue(series.points[0], "gift"), 10);
  assert.equal(earningsRangeTotal(series, "gift"), 20);
  assert.equal(earningsTodayValue(series, "editor"), 0);
  assert.deepEqual(earningsSegments(series.points[0], "gift"), [
    { category: "gift", coins: 10 },
  ]);
  assert.deepEqual(earningsSegments(series.points[1], "total"), []);
});

test("category set covers every job plus gift", () => {
  for (const cat of [
    "writer", "editor", "translator", "illustrator", "voice_over", "gift",
  ] as const) {
    assert.ok(EARNINGS_CATEGORIES.includes(cat), cat);
  }
});
