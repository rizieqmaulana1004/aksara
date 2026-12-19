// Studio subdomain routing (Rizieq, 2026-12-19):
// studio.domain.com/writer|editor|translator|illustrator|voice,
// /jobs for Pekerjaan, gateway at /. Root keeps /studio/*.
// Run: node --test lib/studioHost.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import {
  creatorHref,
  internalPathForStudioHost,
  isStudioHostname,
  rootHostname,
  shortPathForInternal,
  studioHostAction,
} from "./studioHost.ts";

test("studio hostname detection", () => {
  assert.equal(isStudioHostname("studio.dunianaskah.my.id"), true);
  assert.equal(isStudioHostname("studio.novelovia.com"), true);
  assert.equal(isStudioHostname("studio.localhost"), true);
  assert.equal(isStudioHostname("dunianaskah.my.id"), false);
  assert.equal(isStudioHostname("localhost"), false);
  assert.equal(isStudioHostname("studios.example.com"), false);
  assert.equal(rootHostname("studio.dunianaskah.my.id"), "dunianaskah.my.id");
  assert.equal(rootHostname("studio.localhost"), "localhost");
});

test("short paths rewrite onto existing routes", () => {
  assert.equal(internalPathForStudioHost("/"), "/studio");
  for (const role of ["writer", "editor", "translator", "illustrator", "voice"]) {
    assert.equal(internalPathForStudioHost(`/${role}`), `/studio/${role}`);
  }
  assert.equal(
    internalPathForStudioHost("/write/abc/3"),
    "/studio/write/abc/3",
  );
  assert.equal(internalPathForStudioHost("/novels/new"), "/studio/novels/new");
  assert.equal(internalPathForStudioHost("/jobs"), "/marketplace");
  assert.equal(internalPathForStudioHost("/jobs/new"), "/marketplace/new");
  assert.equal(internalPathForStudioHost("/jobs/xyz"), "/marketplace/jobs/xyz");
  assert.equal(internalPathForStudioHost("/komunitas"), null);
  assert.equal(internalPathForStudioHost("/login"), null);
});

test("long creator URLs canonicalize to short on studio host", () => {
  assert.deepEqual(studioHostAction("/studio"), {
    kind: "redirect-short",
    to: "/",
  });
  assert.deepEqual(studioHostAction("/studio/writer"), {
    kind: "redirect-short",
    to: "/writer",
  });
  assert.deepEqual(studioHostAction("/marketplace"), {
    kind: "redirect-short",
    to: "/jobs",
  });
  assert.deepEqual(studioHostAction("/marketplace/jobs/xyz"), {
    kind: "redirect-short",
    to: "/jobs/xyz",
  });
  assert.deepEqual(studioHostAction("/writer"), {
    kind: "rewrite",
    to: "/studio/writer",
  });
  assert.deepEqual(studioHostAction("/"), {
    kind: "rewrite",
    to: "/studio",
  });
});

test("reader surfaces go to root, work surfaces stay", () => {
  for (const p of ["/jelajahi", "/komunitas", "/acara", "/library", "/novel/abc", "/users/u1", "/lists/l1"]) {
    assert.deepEqual(studioHostAction(p), { kind: "redirect-root", to: p });
  }
  for (const p of ["/login", "/register", "/chat", "/coins", "/contracts", "/contracts/c1", "/pengaturan", "/panduan"]) {
    assert.deepEqual(studioHostAction(p), { kind: "next" });
  }
});

test("creatorHref is short only on the studio host", () => {
  assert.equal(creatorHref("/studio", "studio.novelovia.com"), "/");
  assert.equal(
    creatorHref("/studio/writer?tab=works", "studio.novelovia.com"),
    "/writer?tab=works",
  );
  assert.equal(creatorHref("/marketplace", "studio.localhost"), "/jobs");
  assert.equal(creatorHref("/studio/writer", "novelovia.com"), "/studio/writer");
  assert.equal(creatorHref("/contracts", "studio.novelovia.com"), "/contracts");
  assert.equal(shortPathForInternal("/studio/write/a/1"), "/write/a/1");
});
