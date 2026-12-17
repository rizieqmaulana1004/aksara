// Regression: batch perbaikan 3 halaman (Maulana, 2026-12-17).
// Komunitas tanpa headline/pencarian + ikon saja; Event hanya
// tab Sedang Berlangsung/Mendatang/Berakhir dengan card banner +
// Detail/Bergabung; Pekerjaan (bukan Pasar Kerja) dengan toolbar
// ikon, card, dan modal detail berisi Lamar/Rekrut.
// Run: node --test lib/batchPages.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildCoinEventsQuery } from "./coinEvents.ts";
import { toCommunityPost } from "./posts.ts";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("komunitas: no headline, no feed search, icon-only composer", () => {
  const community = read("components/CommunityClient.tsx");
  assert.ok(!community.includes('t["post.title"]'), "headline gone");
  assert.ok(!community.includes('t["post.subtitle"]'), "subtitle gone");
  assert.ok(!community.includes("post.searchPlaceholder"), "search gone");
  assert.ok(community.includes('aria-label={t["post.addImage"]}'));
  assert.ok(community.includes('aria-label={t["post.attachNovel"]}'));
  assert.ok(!community.includes('{t["post.addImage"]}</span>'));
  assert.ok(!community.includes('{t["post.attachNovel"]}</span>'));
});

test("post card: icon-only like/comment/share with real counts", () => {
  const card = read("components/PostCard.tsx");
  assert.ok(!card.includes('{t["post.like"]}</span>'));
  assert.ok(!card.includes('{t["post.comment"]}</span>'));
  assert.ok(!card.includes('{t["post.share"]}</span>'));
  assert.ok(card.includes("post.likeCount"));
  assert.ok(card.includes("post.commentCount"));
  assert.ok(card.includes("post.shareCount"));
  assert.ok(card.includes("sharePostApi"), "share counted server-side");
  const post = toCommunityPost({ id: "p1", share_count: 7 });
  assert.equal(post?.shareCount, 7);
});

test("event page: three tabs, banner card, detail + join, no check-in UI", () => {
  const page = read("app/acara/page.tsx");
  assert.ok(page.includes("EventsClient"));
  assert.ok(!page.includes('variant="events"'));
  const events = read("components/EventsClient.tsx");
  for (const key of ["ev.tabOngoing", "ev.tabUpcoming", "ev.tabEnded"]) {
    assert.ok(events.includes(key), key);
  }
  assert.ok(events.includes("bannerUrl"), "banner on card");
  assert.ok(events.includes("participantsCount"), "participant count");
  assert.ok(events.includes('t["ev.detail"]'));
  assert.ok(events.includes("joinCoinEvent"));
  assert.ok(events.includes("claimCoinEvent"), "claim kept in detail modal");
  for (const banned of ["cn.tabStreak", "cn.tabReferral", "cn.checkInTitle", "ev.subtitle", "cn.balance"]) {
    assert.ok(!events.toLowerCase().includes(banned.toLowerCase()), banned);
  }
  assert.match(buildCoinEventsQuery({ status: "ended" }), /status=ended/);
});

test("pekerjaan: renamed, icon toolbar, cards with detail modal actions", () => {
  const dict = read("lib/dictionaries.ts");
  assert.ok(dict.includes('navMarketplace: "Pekerjaan"'));
  assert.ok(dict.includes('navMarketplace: "Jobs"'));
  assert.ok(!dict.includes("Pasar Kerja"), "no old name in dictionary");
  const shell = read("components/AppShell.tsx");
  assert.ok(shell.includes('shortLabel: "Job"'), "bottom nav Job");
  const market = read("components/MarketplaceClient.tsx");
  assert.ok(!market.includes("t.mpTitle"), "headline gone");
  assert.ok(!market.includes("t.mpSubtitle"), "description gone");
  assert.ok(!market.includes("studioBackToStudio"), "back button gone");
  assert.ok(market.includes('t["job.filter"]'));
  assert.ok(market.includes('t["job.search"]'));
  assert.ok(market.includes("JobCard"));
  assert.ok(market.includes('t["job.apply"]'), "apply inside modal");
  const talent = read("components/TalentSearch.tsx");
  assert.ok(talent.includes('t["job.filter"]'));
  assert.ok(talent.includes('t["job.search"]'));
  assert.ok(talent.includes('t["job.recruit"]'), "recruit inside modal");
  assert.ok(!talent.includes("aks-section-title"), "talent headline gone");
});
