// Regression tests for the "+true coins" check-in toast bug.
// Run: node --test lib/checkInToast.test.ts
// Verify manually with a NEW account: register, open the profile
// menu, tap Check-in — toast must read "Check-in berhasil: +10
// koin" (amount from the server), never "+true koin"; tapping again
// the same day shows the already-checked-in message, button disabled.
import assert from "node:assert/strict";
import test from "node:test";
import { checkInToast } from "./checkInToast.ts";

const id = { done: "Check-in berhasil", already: "Sudah check-in hari ini", coins: "koin" };
const en = { done: "Check-in successful", already: "Already checked in today", coins: "coins" };

test("granted amount renders as a number, both languages", () => {
  assert.equal(checkInToast(10, id), "Check-in berhasil: +10 koin");
  assert.equal(checkInToast(10, en), "Check-in successful: +10 coins");
});

test("boolean granted (old backend shape) never renders +true", () => {
  // This is the exact value that produced "+true coins" before the
  // normalization fix; the toast must degrade to the already text.
  assert.equal(checkInToast(true, en), "Already checked in today");
  assert.equal(checkInToast(true, id), "Sudah check-in hari ini");
  assert.ok(!checkInToast(true, en).includes("true"));
});

test("zero / junk granted means already checked in", () => {
  for (const v of [0, -5, NaN, undefined, null, "10", {}]) {
    assert.equal(checkInToast(v, id), id.already, String(v));
  }
});
