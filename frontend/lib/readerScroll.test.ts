// Unit tests for lib/readerScroll.ts — run: node --test lib/readerScroll.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  shouldLoadNext,
  nextChapterNumber,
  segmentScrollPercent,
  currentSegmentIndex,
  segmentsToCollapse,
  parseReaderPosition,
  scrollTopForPercent,
  isPaywalledChapter,
  mayRenderChapterContent,
  NEXT_CHAPTER_PREFETCH_PX,
} from "./readerScroll.ts";

const base = { loading: false, hasNext: true, locked: false, failed: false };

test("loads when sentinel within prefetch distance", () => {
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: NEXT_CHAPTER_PREFETCH_PX }), true);
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: -50 }), true);
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: NEXT_CHAPTER_PREFETCH_PX + 1 }), false);
});

test("never double-loads, loads locked, or auto-retries failures", () => {
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: 0, loading: true }), false);
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: 0, locked: true }), false);
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: 0, failed: true }), false);
  assert.equal(shouldLoadNext({ ...base, distanceToSentinelPx: 0, hasNext: false }), false);
});

test("next chapter skips gaps, null at the end", () => {
  assert.equal(nextChapterNumber([1, 2, 5, 9], 2), 5);
  assert.equal(nextChapterNumber([1, 2, 5], 5), null);
  assert.equal(nextChapterNumber([], 1), null);
});

test("segment scroll percent clamps 0..100", () => {
  assert.equal(segmentScrollPercent(900, 1000, 800), 0);
  assert.equal(segmentScrollPercent(0, 5000, 800), 0); // pre-scroll: no credit
  assert.equal(segmentScrollPercent(-200, 1000, 800), 100);
  assert.equal(segmentScrollPercent(-100, 1000, 800), 50);
  assert.equal(segmentScrollPercent(0, 0, 800), 0);
});

test("current segment follows the reading line", () => {
  assert.equal(currentSegmentIndex([100, 900, 2000], 900), 0);
  assert.equal(currentSegmentIndex([-800, 200, 1500], 900), 0); // next title not at top yet
  assert.equal(currentSegmentIndex([-800, 120, 1500], 900), 1);
  assert.equal(currentSegmentIndex([-2000, -900, 100], 900), 2);
  assert.equal(currentSegmentIndex([], 900), 0);
});

test("collapse keeps newest segments rendered", () => {
  const segs = [1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({ number }));
  assert.deepEqual(segmentsToCollapse(segs, 6), [1, 2]);
  assert.deepEqual(segmentsToCollapse(segs.slice(0, 6), 6), []);
  const mixed = [
    { number: 1, collapsed: true },
    ...[2, 3, 4, 5, 6, 7].map((number) => ({ number })),
  ];
  assert.deepEqual(segmentsToCollapse(mixed, 6), []);
});

test("reader position parse: valid kept+clamped, garbage dropped", () => {
  assert.deepEqual(parseReaderPosition('{"number":3,"percent":42}'), {
    number: 3,
    percent: 42,
  });
  assert.deepEqual(parseReaderPosition('{"number":3,"percent":250}'), {
    number: 3,
    percent: 100,
  });
  assert.equal(parseReaderPosition(null), null);
  assert.equal(parseReaderPosition("not json"), null);
  assert.equal(parseReaderPosition('{"number":0,"percent":10}'), null);
  assert.equal(parseReaderPosition('{"number":1.5,"percent":10}'), null);
  assert.equal(parseReaderPosition('{"percent":10}'), null);
});

test("scrollTopForPercent inverts segmentScrollPercent", () => {
  // Segment top at document y=1000, height 5000, viewport 800:
  // 50% through = 1000 + 0.5*(5000-800) = 3100, and reading that
  // position back (rectTop = 1000-3100) yields 50%.
  const y = scrollTopForPercent(1000, 5000, 800, 50);
  assert.equal(y, 3100);
  assert.equal(segmentScrollPercent(1000 - y, 5000, 800), 50);
  assert.equal(scrollTopForPercent(1000, 5000, 800, 0), 1000);
  assert.equal(scrollTopForPercent(1000, 5000, 800, 100), 5200);
  assert.equal(scrollTopForPercent(1000, 500, 800, 80), 1000); // short segment
});

test("paywall predicate is fail-closed: priced means locked", () => {
  // The bypass row: Bab 2 priced 5 coins with is_locked lost.
  assert.equal(isPaywalledChapter({ isLocked: false, unlockCostCoins: 5 }), true);
  assert.equal(isPaywalledChapter({ isLocked: true, unlockCostCoins: 5 }), true);
  assert.equal(isPaywalledChapter({ isLocked: true, unlockCostCoins: 0 }), true);
  assert.equal(isPaywalledChapter({ isLocked: false, unlockCostCoins: 0 }), false);
});

test("paywalled content renders only with an explicit access grant", () => {
  const priced = { isLocked: false, unlockCostCoins: 5 };
  assert.equal(mayRenderChapterContent(priced), false);
  assert.equal(mayRenderChapterContent({ ...priced, accessGranted: false }), false);
  assert.equal(mayRenderChapterContent({ ...priced, accessGranted: true }), true);
  assert.equal(
    mayRenderChapterContent({ isLocked: false, unlockCostCoins: 0 }),
    true,
  );
});
