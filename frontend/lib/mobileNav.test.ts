// Unit tests for lib/mobileNav.ts — run: node --test lib/mobileNav.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isReaderChapterPath, shouldShowMobileBottomNav } from "./mobileNav.ts";

test("main destinations show the bottom nav for ordinary accounts", () => {
  for (const path of ["/", "/komunitas", "/acara", "/marketplace", "/studio", "/novel/slug", "/library", "/coins"]) {
    assert.equal(shouldShowMobileBottomNav(path, false), true, path);
  }
});

test("staff never get the ordinary bottom nav (console-only)", () => {
  for (const path of ["/", "/komunitas", "/admin", "/pengaturan"]) {
    assert.equal(shouldShowMobileBottomNav(path, true), false, path);
  }
});

test("admin routes hide it even before the session resolves", () => {
  assert.equal(shouldShowMobileBottomNav("/admin", false), false);
  assert.equal(shouldShowMobileBottomNav("/admin/users", false), false);
});

test("reader chapters keep their own sticky bar, no double bar", () => {
  assert.equal(shouldShowMobileBottomNav("/novel/abc/chapter/3", false), false);
  assert.equal(isReaderChapterPath("/novel/abc/chapter/3"), true);
  assert.equal(isReaderChapterPath("/novel/abc"), false);
  assert.equal(isReaderChapterPath("/novel/abc/chapter"), false);
});

test("chat and auth screens stay focused without the bar", () => {
  assert.equal(shouldShowMobileBottomNav("/chat", false), false);
  assert.equal(shouldShowMobileBottomNav("/login", false), false);
  assert.equal(shouldShowMobileBottomNav("/register", false), false);
  assert.equal(shouldShowMobileBottomNav(null, false), false);
  assert.equal(shouldShowMobileBottomNav(undefined, false), false);
});
