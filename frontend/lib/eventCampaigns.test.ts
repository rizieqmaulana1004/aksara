// Campaign reusable admin (000079): query audiens, payload
// admin, dan card campaign gaya disetujui Rizieq.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildCoinEventsQuery } from "./coinEvents.ts";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("query carries audience for reader/creator split", () => {
  const params = new URLSearchParams(
    buildCoinEventsQuery({ audience: "reader", status: "ongoing" }),
  );
  assert.equal(params.get("audience"), "reader");
});

test("admin payload carries campaign config", () => {
  const api = read("lib/adminConsoleApi.ts");
  for (const field of [
    "audience",
    "template",
    "recurrence",
    "max_participants",
    "max_claims",
    "contest_metric",
    "contest_novel_id",
    "winner_count",
  ]) {
    assert.ok(api.includes(`payload.${field}`), field);
  }
  assert.ok(api.includes("adminDeleteCoinEvent"));
  assert.ok(api.includes("adminPayContestWinners"));
  assert.ok(api.includes("RATE_TOGGLE_FIELDS"));
});

test("event page renders approved campaign cards", () => {
  const page = read("components/EventsClient.tsx");
  // Undang Teman: kode putus-putus + Bagikan + teman bergabung.
  assert.ok(page.includes("border-dashed"));
  assert.ok(page.includes('t["ev.share"]'));
  assert.ok(page.includes('t["ev.inviteJoined"]'));
  // Login Harian: grid 7 hari, hari 7 emas, Klaim Hari Ini.
  assert.ok(page.includes("grid-cols-7"));
  assert.ok(page.includes("#f5b301"));
  assert.ok(page.includes('t["ev.claimToday"]'));
  // Kontes Fansart banner blur + Lihat Peringkat + podium.
  assert.ok(page.includes('t["ev.contestFansart"]'));
  assert.ok(page.includes('t["ev.viewRanking"]'));
  assert.ok(page.includes("blur-md"));
  assert.ok(page.includes("contestEntries[1]"));
  // Tantangan Baca baris progres + template A/B/C admin.
  assert.ok(page.includes("progressBar(event)"));
  assert.ok(page.includes('event.template === "banner"'));
  assert.ok(page.includes('event.template === "row"'));
  assert.ok(page.includes('audience: "reader"'));
});

test("admin dashboard can rerun, delete, and pay contest winners", () => {
  const admin = read("components/AdminDashboardClient.tsx");
  for (const key of [
    "admx.eventAudience",
    "admx.eventTemplate",
    "admx.eventRecurrence",
    "admx.eventContestMetric",
    "admx.eventDuplicate",
    "admx.eventDelete",
    "admx.eventPayWinners",
    "admx.rateCheckinEnabled",
    "admx.rateReferralEnabled",
    "admx.rateStreakEnabled",
  ]) {
    assert.ok(admin.includes(key), key);
  }
  for (const type of [
    "streak_days",
    "give_likes",
    "write_comments",
    "post_fanwork",
    "fansart_contest",
  ]) {
    assert.ok(admin.includes(`value="${type}"`), type);
  }
});
