// Unit tests for lib/payoutErrors.ts — run: node --test lib/payoutErrors.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fillPayoutError, payoutErrorInfo } from "./payoutErrors.ts";
import { dictionaries } from "./dictionaries.ts";

test("below_minimum carries the server minimum", () => {
  const info = payoutErrorInfo("below_minimum", { min_coins: 500 });
  assert.equal(info.key, "payout.errBelowMinimum");
  assert.deepEqual(info.params, { min: 500 });
});

test("insufficient_earned carries the available balance", () => {
  const info = payoutErrorInfo("insufficient_earned", {
    available_coins: 120,
    earned_balance: 900,
  });
  assert.equal(info.key, "payout.errInsufficient");
  assert.deepEqual(info.params, { available: 120 });
});

test("missing numbers fall back to the panel summary", () => {
  assert.deepEqual(
    payoutErrorInfo("below_minimum", {}, { minCoins: 250 }).params,
    { min: 250 },
  );
  assert.deepEqual(
    payoutErrorInfo("insufficient_earned", null, { availableCoins: 7 }).params,
    { available: 7 },
  );
});

test("other known codes stay specific, unknown stays generic", () => {
  assert.equal(payoutErrorInfo("invalid_destination", {}).key, "payout.errDestination");
  assert.equal(payoutErrorInfo("destination_required", {}).key, "payout.errDestination");
  assert.equal(payoutErrorInfo("email_verification_required", {}).key, "payout.errEmail");
  assert.equal(payoutErrorInfo("payout_disabled", {}).key, "payout.disabled");
  assert.equal(payoutErrorInfo("whatever", {}).key, "payout.errGeneric");
  assert.equal(payoutErrorInfo("", undefined).key, "payout.errGeneric");
});

test("ID and EN strings name the shortfall, never a bare generic", () => {
  for (const lang of ["id", "en"] as const) {
    const t = dictionaries[lang] as unknown as Record<string, string>;
    const below = fillPayoutError(t["payout.errBelowMinimum"], { min: 500 }, String);
    const insufficient = fillPayoutError(
      t["payout.errInsufficient"],
      { available: 120 },
      String,
    );
    assert.match(below, /500/, `${lang} below`);
    assert.match(insufficient, /120/, `${lang} insufficient`);
    assert.doesNotMatch(below, /\{min\}/);
    assert.doesNotMatch(insufficient, /\{available\}/);
  }
});
