import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationHref } from "./notificationHref.ts";

test("legacy suggestion notification rewrites to suggestion mode", () => {
  assert.equal(
    notificationHref({
      kind: "suggestion_new",
      href: "/studio?view=comments",
      payload: { novel_slug: "hujan-di-pelabuhan", chapter_number: 2 },
    }),
    "/studio/write/hujan-di-pelabuhan/2?panel=suggestions",
  );
});

test("other notifications keep their href; empty falls back", () => {
  assert.equal(
    notificationHref({ kind: "comment_new", href: "/studio?view=comments", payload: {} }),
    "/studio?view=comments",
  );
  assert.equal(
    notificationHref({ kind: "suggestion_new", href: "", payload: {} }),
    "/studio",
  );
});
