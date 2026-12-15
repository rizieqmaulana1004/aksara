import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MIN_CHAPTER_WORDS,
  chapterMeetsPublishFloor,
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
