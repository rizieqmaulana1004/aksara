// Unit tests: node --test lib/translatorWork.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  qaTranslation,
  translatorChapterQueue,
  translatorProgress,
} from "./translatorWork.ts";
import type { QueueMilestone } from "./editorQueue.ts";

const milestone = (
  chapterNumber: number,
  status: QueueMilestone["status"],
): QueueMilestone => ({
  id: `m${chapterNumber}`,
  chapterNumber,
  wordCount: 100,
  amountCoins: 10,
  status,
  deliveredAt: null,
  acceptedAt: null,
  rejectReason: status === "rejected" ? "Perbaiki istilah" : "",
  rejectCategory: status === "rejected" ? "terminology" : "",
  rejectedAt: null,
});

test("chapter queue + progress from milestones", () => {
  const milestones = [milestone(1, "accepted"), milestone(2, "rejected")];
  const rows = translatorChapterQueue(4, milestones);
  assert.deepEqual(
    rows.map((r) => r.state),
    ["accepted", "revision", "not-started", "not-started"],
  );
  assert.equal(rows[1].milestone?.rejectReason, "Perbaiki istilah");
  const progress = translatorProgress(4, milestones);
  assert.equal(progress.percent, 25);
  assert.equal(progress.revision, 1);
});

test("QA: missing term, numbers, untranslated paragraph", () => {
  const source = "Raka membawa 3 pedang Aether.\n\nIa pergi ke pasar pagi ini.";
  const target = "Raka carried two swords.\n\nIa pergi ke pasar pagi ini.";
  const qa = qaTranslation(source, target, [
    { sourceTerm: "Aether", targetTerm: "Aether" },
  ]);
  assert.equal(qa.missingTerms.length, 1);
  assert.deepEqual(qa.missingNumbers, ["3"]);
  assert.deepEqual(qa.untranslatedParagraphs, [1]);
  assert.equal(qa.sourceWords, 11);
});

test("QA: clean translation passes, ratio warning on truncation", () => {
  const clean = qaTranslation(
    "Raka membawa 3 pedang.",
    "Raka carried 3 swords.",
    [],
  );
  assert.equal(clean.missingNumbers.length, 0);
  assert.equal(clean.ratioWarning, false);
  const truncated = qaTranslation(
    "Satu dua tiga empat lima enam tujuh delapan sembilan sepuluh.",
    "One.",
    [],
  );
  assert.equal(truncated.ratioWarning, true);
});
