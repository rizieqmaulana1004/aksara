// Unit tests: node --test lib/dialogueTags.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectDialogueContext,
  filterDialogueTags,
  tagInsertText,
} from "./dialogueTags.ts";

test("triggers right after ,\" and .\" (straight + smart)", () => {
  assert.equal(detectDialogueContext('"Pergi,"', "id")?.stage, "tag");
  assert.equal(detectDialogueContext("“Pergi,”", "id")?.stage, "tag");
  assert.equal(detectDialogueContext('"Pergi."', "id")?.stage, "tag");
  assert.equal(detectDialogueContext('"Pergi," ', "id")?.query, "");
});

test("filters by partial tag word", () => {
  const ctx = detectDialogueContext('"Pergi," ta', "id");
  assert.equal(ctx?.stage, "tag");
  assert.equal(ctx?.query, "ta");
  assert.ok(filterDialogueTags("id", "ta").includes("tanya"));
  assert.ok(filterDialogueTags("id", "").includes("bisik"));
  assert.ok(filterDialogueTags("en", "whis").includes("whispered"));
});

test("no character-name suggestion after a tag", () => {
  assert.equal(detectDialogueContext('"Pergi," tanya Ra', "id"), null);
  assert.equal(detectDialogueContext('"Go," asked ', "en"), null);
});

test("no trigger in normal prose", () => {
  assert.equal(detectDialogueContext("Dia pergi ke pasar", "id"), null);
  assert.equal(detectDialogueContext('"Halo," kata dia sambil', "id"), null);
  assert.equal(detectDialogueContext("Harga 1,5 juta", "id"), null);
});

test("insert text follows convention", () => {
  assert.equal(tagInsertText("tanya", false), " tanya ");
  assert.equal(tagInsertText("tanya", true), "tanya ");
});

test("planDialogueTagInsert ready-made format", async () => {
  const { planDialogueTagInsert } = await import("./dialogueTags.ts");
  // empty/start: template, caret inside quotes
  assert.deepEqual(planDialogueTagInsert("", "teriak", false), {
    deleteBefore: 0, text: '"," teriak ', caretOffset: 1,
  });
  assert.equal(planDialogueTagInsert("  ", "asked", true).text, "“,” asked ");
  // after dialogue text without closing
  assert.deepEqual(planDialogueTagInsert('"Pergi sana', "teriak", false), {
    deleteBefore: 0, text: '," teriak ', caretOffset: 10,
  });
  // already closed ,"
  assert.equal(planDialogueTagInsert('"Pergi,"', "tanya", false).text, " tanya ");
  assert.equal(planDialogueTagInsert('"Pergi," ', "tanya", false).text, "tanya ");
  // closed quote without comma: quote replaced by ,"
  assert.deepEqual(planDialogueTagInsert('"Pergi"', "teriak", false), {
    deleteBefore: 1, text: '," teriak ', caretOffset: 10,
  });
  // trailing space removed
  assert.equal(planDialogueTagInsert('"Pergi sana ', "teriak", false).deleteBefore, 1);
});
