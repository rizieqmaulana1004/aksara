// Run: node --test lib/achievements.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { toAchievementSummary, toMyAchievements } from "./achievements.ts";

test("summary badges beside name + frame", () => {
  const s = toAchievementSummary({
    frame_tier: 3,
    badges: [
      { code: "penulis", tier: 4, icon: "pen", title_id: "Penulis Profesional", title_en: "Professional Writer" },
    ],
  });
  assert.equal(s?.frameTier, 3);
  assert.equal(s?.badges[0]?.titleId, "Penulis Profesional");
});

test("rate limits + ad unlock honest unavailable", () => {
  const mine = toMyAchievements({
    summary: { frame_tier: 0, badges: [] },
    items: [],
    rate_limits: [
      { role: "editor", tier: 1, title_id: "Editor Pemula", title_en: "Beginner Editor", max_coins: 250, max_revenue_percent: 15 },
      { role: "voice", tier: 5, title_id: "Suara Legendaris", title_en: "Legendary Voice", max_coins: 0, max_revenue_percent: 0 },
    ],
    ad_unlock: { enabled: false, available: false, quota_percent: 20 },
  });
  assert.equal(mine.rateLimits[0]?.maxCoins, 250);
  assert.equal(mine.rateLimits[1]?.maxCoins, 0);
  assert.equal(mine.adUnlock.available, false);
});
