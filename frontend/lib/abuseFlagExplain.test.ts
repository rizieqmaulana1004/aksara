// Run: node --test lib/abuseFlagExplain.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { explainAbuseFlag, toDeviceDetail } from "./abuseFlagExplain.ts";

test("multi_account shared IP reads as human Indonesian, no JSON/UUID", () => {
  const ex = explainAbuseFlag(
    "multi_account",
    JSON.stringify({
      detector: "shared_signals",
      shared_signals: { ip: 6 },
      related_user_ids: ["74174ab0-dd0a-4125-858f-a77f020a2d05"],
    }),
    45,
    "id",
  );
  assert.equal(ex.label, "Akun ganda");
  assert.ok(ex.lines.some((l) => l.includes("6 akun berbagi IP yang sama")));
  assert.equal(ex.severity, "low");
  assert.ok(ex.recommendation.includes("satu rumah/kampus/kantor"));
  assert.deepEqual(ex.relatedIds, ["74174ab0-dd0a-4125-858f-a77f020a2d05"]);
  assert.ok(!JSON.stringify(ex.lines).includes("74174ab0"));
});

test("every known reason gets an Indonesian label + severity + recommendation", () => {
  for (const reason of [
    "multi_account","device_sharing","identity_match","account_cluster",
    "coin_farming","referral_farming","behavior","impossible_reading",
    "scraper_bot","bot_activity","like_manipulation","rating_manipulation",
    "plagiarism",
  ]) {
    const ex = explainAbuseFlag(reason, "{}", 85, "id");
    assert.ok(!ex.label.includes("_"), reason);
    assert.equal(ex.severityLabel, "Tinggi");
    assert.ok(ex.recommendation.startsWith("Saran:"));
    assert.ok(ex.lines.length > 0);
  }
});

test("scraper / farming / plagiarism evidence numbers are explained", () => {
  const scraper = explainAbuseFlag("scraper_bot",
    JSON.stringify({ detector: "chapter_access_velocity", distinct_chapters_1h: 150, hits_1h: 200, bot_ua_hits: 90, ip_hash: "abc" }), 95, "id");
  assert.ok(scraper.lines.some((l) => l.includes("150 bab berbeda")));
  assert.ok(!scraper.lines.join(" ").includes("abc"));
  const farm = explainAbuseFlag("coin_farming",
    JSON.stringify({ detector: "event_claim_device_chain", cluster_accounts: 4, cluster_reward_coins: 300 }), 75, "id");
  assert.ok(farm.lines.some((l) => l.includes("4 akun") && l.includes("300")));
  const plag = explainAbuseFlag("plagiarism",
    JSON.stringify({ detector: "shingle_similarity", similarity: 0.82, source_novel: "asli", source_chapter: 3 }), 90, "id");
  assert.ok(plag.lines.some((l) => l.includes("82%")));
});

test("toDeviceDetail maps staff device detail", () => {
  const d = toDeviceDetail({ raw_available: true, ip: "203.0.113.7", device: "SM-A145F (HP)", browser: "Chrome 131", user_agent: "Mozilla/5.0", fingerprint: "fp123" });
  assert.equal(d?.ip, "203.0.113.7");
  assert.equal(d?.device, "SM-A145F (HP)");
  assert.equal(toDeviceDetail(null), null);
});
