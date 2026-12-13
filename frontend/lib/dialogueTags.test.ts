// Unit tests: node --test lib/dialogueTags.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  characterInsertText,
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

test("character stage after known tag", () => {
  const ctx = detectDialogueContext('"Pergi," tanya Ra', "id");
  assert.equal(ctx?.stage, "character");
  assert.equal(ctx?.query, "Ra");
  assert.equal(detectDialogueContext('"Go," asked ', "en")?.stage, "character");
});

test("no trigger in normal prose", () => {
  assert.equal(detectDialogueContext("Dia pergi ke pasar", "id"), null);
  assert.equal(detectDialogueContext('"Halo," kata dia sambil', "id"), null);
  assert.equal(detectDialogueContext("Harga 1,5 juta", "id"), null);
});

test("insert text follows convention", () => {
  assert.equal(tagInsertText("tanya", false), " tanya ");
  assert.equal(tagInsertText("tanya", true), "tanya ");
  assert.equal(characterInsertText("Raka"), "Raka.");
});
