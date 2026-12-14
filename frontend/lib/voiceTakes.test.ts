import assert from "node:assert/strict";
import test from "node:test";
import {
  chapterWorkStatus,
  chosenTake,
  extensionForMime,
  formatDuration,
  levelFromTimeDomain,
  nextChapterToRecord,
  pickRecorderMime,
  searchParagraphs,
  splitParagraphs,
  takeFileName,
} from "./voiceTakes.ts";

test("chapter status: delivery wins, draft next, else none", () => {
  const deliveries = [
    { chapterNumber: 1, status: "accepted" as const },
    { chapterNumber: 2, status: "revision" as const },
    { chapterNumber: 3, status: "submitted" as const },
  ];
  const drafts = new Set([2, 4]);
  assert.equal(chapterWorkStatus(1, deliveries, drafts), "accepted");
  assert.equal(chapterWorkStatus(2, deliveries, drafts), "revision");
  assert.equal(chapterWorkStatus(3, deliveries, drafts), "submitted");
  assert.equal(chapterWorkStatus(4, deliveries, drafts), "draft");
  assert.equal(chapterWorkStatus(5, deliveries, drafts), "none");
});

test("next chapter skips accepted/submitted, stops at revision", () => {
  const deliveries = [
    { chapterNumber: 1, status: "accepted" as const },
    { chapterNumber: 2, status: "submitted" as const },
  ];
  assert.equal(nextChapterToRecord(4, deliveries, new Set()), 3);
  assert.equal(
    nextChapterToRecord(2, deliveries, new Set()),
    null,
  );
});

test("duration formatting", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(65), "1:05");
  assert.equal(formatDuration(3661), "1:01:01");
});

test("recorder mime prefers webm/opus, falls back mp4", () => {
  assert.equal(
    pickRecorderMime((m) => m === "audio/mp4"),
    "audio/mp4",
  );
  assert.equal(
    pickRecorderMime(() => true),
    "audio/webm;codecs=opus",
  );
  assert.equal(pickRecorderMime(() => false), null);
  assert.equal(extensionForMime("audio/webm;codecs=opus"), "webm");
  assert.equal(extensionForMime("audio/mp4"), "m4a");
  assert.equal(takeFileName(3, 2, "audio/webm;codecs=opus"), "bab-3-take-2.webm");
});

test("level meter RMS", () => {
  assert.equal(levelFromTimeDomain(new Uint8Array([128, 128, 128])), 0);
  assert.ok(levelFromTimeDomain(new Uint8Array([255, 0, 255, 0])) > 0.9);
  assert.equal(levelFromTimeDomain(new Uint8Array()), 0);
});

test("paragraph split + search", () => {
  const ps = splitParagraphs("Satu.\n\nDua kata.\n\n\nTiga.");
  assert.deepEqual(ps, ["Satu.", "Dua kata.", "Tiga."]);
  assert.deepEqual(searchParagraphs(ps, "KATA"), [1]);
  assert.deepEqual(searchParagraphs(ps, "  "), []);
});

test("chosen take: explicit > best > latest", () => {
  const takes = [
    { id: "a", best: false, createdAt: 1 },
    { id: "b", best: true, createdAt: 2 },
    { id: "c", best: false, createdAt: 3 },
  ];
  assert.equal(chosenTake(takes, "a")?.id, "a");
  assert.equal(chosenTake(takes, null)?.id, "b");
  assert.equal(
    chosenTake(takes.map((t) => ({ ...t, best: false })), null)?.id,
    "c",
  );
  assert.equal(chosenTake([], null), null);
});
