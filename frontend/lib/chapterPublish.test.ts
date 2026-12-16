import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MIN_CHAPTER_WORDS,
  chapterMeetsPublishFloor,
  chapterTooShortDetail,
  missingChapterWords,
} from "./chapterPublish.ts";

test("publish floor is 700 words", () => {
  assert.equal(MIN_CHAPTER_WORDS, 700);
  assert.equal(missingChapterWords(0), 700);
  assert.equal(missingChapterWords(640), 60);
  assert.equal(missingChapterWords(699), 1);
  assert.equal(missingChapterWords(700), 0);
  assert.equal(missingChapterWords(2500), 0);
  assert.equal(chapterMeetsPublishFloor(699), false);
  assert.equal(chapterMeetsPublishFloor(700), true);
});

test("chapter_too_short detail carries the server counts", () => {
  // ApiError-like wrapper and bare payload (accept-all result).
  assert.equal(
    chapterTooShortDetail({
      data: { error: "chapter_too_short", word_count: 640, min_words: 700, missing_words: 60 },
    }),
    "(640/700, -60)",
  );
  assert.equal(
    chapterTooShortDetail({ word_count: 696, min_words: 700, missing_words: 4 }),
    "(696/700, -4)",
  );
  // Missing fields derive from the floor; no counts -> null.
  assert.equal(chapterTooShortDetail({ data: { word_count: 100 } }), "(100/700, -600)");
  assert.equal(chapterTooShortDetail({ data: { error: "chapter_too_short" } }), null);
  assert.equal(chapterTooShortDetail(null), null);
  assert.equal(chapterTooShortDetail(new Error("x")), null);
});
