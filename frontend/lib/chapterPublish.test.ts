import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MIN_CHAPTER_WORDS,
  chapterMeetsPublishFloor,
  missingChapterWords,
} from "./chapterPublish.ts";

test("publish floor is 1000 words", () => {
  assert.equal(MIN_CHAPTER_WORDS, 1000);
  assert.equal(missingChapterWords(0), 1000);
  assert.equal(missingChapterWords(640), 360);
  assert.equal(missingChapterWords(999), 1);
  assert.equal(missingChapterWords(1000), 0);
  assert.equal(missingChapterWords(2500), 0);
  assert.equal(chapterMeetsPublishFloor(999), false);
  assert.equal(chapterMeetsPublishFloor(1000), true);
});
