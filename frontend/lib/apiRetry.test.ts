// Unit tests for lib/apiRetry.ts — run: node --test lib/apiRetry.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_READ_RETRIES,
  MAX_SAVE_RETRIES,
  isTransientApiError,
  retryDelayMs,
  saveRetryDelayMs,
  shouldRetryRead,
  shouldRetrySave,
} from "./apiRetry.ts";

const timeout = { status: 503, code: "timeout" };

test("transient: network, timeout, gateway statuses", () => {
  assert.equal(isTransientApiError(new TypeError("fetch failed")), true);
  assert.equal(isTransientApiError(timeout), true);
  assert.equal(isTransientApiError({ status: 502 }), true);
  assert.equal(isTransientApiError({ status: 503 }), true);
  assert.equal(isTransientApiError({ status: 504 }), true);
});

test("definitive answers are not transient (401/403/404/409/429/500)", () => {
  for (const status of [400, 401, 403, 404, 409, 429, 500]) {
    assert.equal(isTransientApiError({ status }), false, `status ${status}`);
  }
  assert.equal(isTransientApiError(null), false);
  assert.equal(isTransientApiError("boom"), false);
  assert.equal(isTransientApiError(new Error("boom")), false);
});

test("only GET/HEAD reads retry, and only up to the cap", () => {
  assert.equal(shouldRetryRead("GET", timeout, 0), true);
  assert.equal(shouldRetryRead(undefined, timeout, 0), true);
  assert.equal(shouldRetryRead("HEAD", timeout, 1), true);
  assert.equal(shouldRetryRead("GET", timeout, MAX_READ_RETRIES), false);
  // Mutations are never blindly replayed (coins, create, refresh).
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    assert.equal(shouldRetryRead(method, timeout, 0), false, method);
  }
  assert.equal(shouldRetryRead("GET", { status: 404 }, 0), false);
});

test("editor save: PATCH retries transient, create/definitive never", () => {
  // API dies briefly while typing, then returns: autosave PATCH
  // must recover on its own instead of stranding the text.
  assert.equal(shouldRetrySave(new TypeError("fetch failed"), 0, "patch"), true);
  assert.equal(shouldRetrySave(timeout, 1, "patch"), true);
  assert.equal(shouldRetrySave(timeout, MAX_SAVE_RETRIES, "patch"), false);
  // Create POST: lost response may mean the row exists — no replay.
  assert.equal(shouldRetrySave(timeout, 0, "create"), false);
  // Definitive answers (conflict, validation, auth) never retry.
  for (const status of [401, 403, 404, 409, 422]) {
    assert.equal(shouldRetrySave({ status }, 0, "patch"), false, `${status}`);
  }
  assert.ok(saveRetryDelayMs(1) > saveRetryDelayMs(0));
});

test("backoff grows and stays bounded", () => {
  assert.ok(retryDelayMs(0) > 0);
  assert.ok(retryDelayMs(1) > retryDelayMs(0));
  assert.equal(retryDelayMs(99), retryDelayMs(1));
});
