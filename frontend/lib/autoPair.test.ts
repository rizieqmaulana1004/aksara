// Unit tests for lib/autoPair.ts — run: node --test lib/autoPair.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPairDecision } from "./autoPair.ts";

const base = { before: "", after: "", hasSelection: false, smartQuotes: false };

test("openers insert pair", () => {
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]] as const) {
    assert.deepEqual(autoPairDecision({ ...base, key: open }), {
      kind: "insert-pair",
      open,
      close,
    });
  }
});

test("quotes insert pair, smart when enabled", () => {
  assert.deepEqual(autoPairDecision({ ...base, key: '"' }), {
    kind: "insert-pair",
    open: '"',
    close: '"',
  });
  assert.deepEqual(autoPairDecision({ ...base, key: '"', smartQuotes: true }), {
    kind: "insert-pair",
    open: "“",
    close: "”",
  });
  assert.deepEqual(autoPairDecision({ ...base, key: "'", smartQuotes: true }), {
    kind: "insert-pair",
    open: "‘",
    close: "’",
  });
});

test("apostrophe inside word is not paired", () => {
  assert.equal(
    autoPairDecision({ ...base, key: "'", before: "n", smartQuotes: true }).kind,
    "none",
  );
});

test("closing char overtypes auto-closed one", () => {
  assert.equal(autoPairDecision({ ...base, key: ")", before: "(", after: ")" }).kind, "overtype");
  assert.equal(autoPairDecision({ ...base, key: "]", before: "x", after: "]" }).kind, "overtype");
  assert.equal(
    autoPairDecision({ ...base, key: '"', before: "“", after: "”", smartQuotes: true }).kind,
    "overtype",
  );
});

test("backspace between pair deletes both", () => {
  assert.equal(autoPairDecision({ ...base, key: "Backspace", before: "(", after: ")" }).kind, "delete-pair");
  assert.equal(autoPairDecision({ ...base, key: "Backspace", before: "“", after: "”" }).kind, "delete-pair");
  assert.equal(autoPairDecision({ ...base, key: "Backspace", before: "a", after: ")" }).kind, "none");
  assert.equal(
    autoPairDecision({ ...base, key: "Backspace", before: "(", after: ")", hasSelection: true }).kind,
    "none",
  );
});

test("selection wraps", () => {
  assert.deepEqual(autoPairDecision({ ...base, key: "(", hasSelection: true }), {
    kind: "wrap",
    open: "(",
    close: ")",
  });
  assert.deepEqual(
    autoPairDecision({ ...base, key: '"', hasSelection: true, smartQuotes: true }),
    { kind: "wrap", open: "“", close: "”" },
  );
  assert.equal(autoPairDecision({ ...base, key: ")", hasSelection: true }).kind, "none");
});

test("ordinary keys untouched", () => {
  assert.equal(autoPairDecision({ ...base, key: "a" }).kind, "none");
  assert.equal(autoPairDecision({ ...base, key: "Enter" }).kind, "none");
});

test("closing dialogue quote is not paired", () => {
  assert.equal(
    autoPairDecision({ ...base, key: '"', before: ",", unmatchedQuote: true }).kind,
    "none",
  );
  assert.equal(
    autoPairDecision({ ...base, key: '"', before: ",", unmatchedQuote: false }).kind,
    "insert-pair",
  );
});
