// Gerbang Studio A+B+C (Rizieq, 2026-12-20): greeting, month
// earnings card + Tarik, continue writing, active role boxes
// only + Peran lain + Pekerjaan (writer-only = 3 boxes), desktop
// sidebar, phone 2-column cards.
// Run: node --test lib/studioHubCards.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const hub = readFileSync(join(root, "components/StudioHubClient.tsx"), "utf8");
const section = hub.slice(
  hub.indexOf("aria-label={t.studioRolesTitle}"),
  hub.indexOf("{earningsBlockFor(true)}"),
);

test("gateway boxes: active roles only + Peran lain + Pekerjaan", () => {
  assert.ok(section.includes("aspect-[16/10]"), "boxes are 16:10, not too tall");
  // Rizieq 2026-12-20: isi kotak peran rata tengah.
  assert.equal(
    (section.match(/flex-col items-center justify-center/g) ?? []).length,
    3,
    "all three gateway boxes center their content",
  );
  assert.ok(!section.includes("text-left"), "no left-aligned gateway box");
  assert.ok(section.includes("grid-cols-2"), "phones get two columns");
  assert.ok(section.includes("sm:grid-cols-3"), "wider gets three columns");
  assert.ok(hub.includes("activeRoles.map"), "only active roles get boxes");
  assert.ok(hub.includes("hubOtherRoles"), "Peran lain box");
  assert.ok(hub.includes("inactiveRoles.map"), "inactive roles behind Peran lain");
  assert.ok(section.includes('creatorHrefForHost("/jobs")'), "Pekerjaan box in Studio");
  assert.ok(!section.includes("sortedHubRoles"), "no all-roles door grid");
  for (const banned of ["role.description", "t.marketplaceCtaBody"]) {
    assert.ok(!section.includes(banned), `box must not render ${banned}`);
  }
});

test("writer stats/performance live in writer studio, not hub", () => {
  const summary = hub.slice(
    hub.indexOf("const summaryContent"),
    hub.indexOf("const commentsContent"),
  );
  for (const banned of ["{todayBlock}", "{novelPerfBlock}", "{contractsBlock}"]) {
    assert.ok(!summary.includes(banned), `hub must not render ${banned}`);
  }
  // Maulana (2026-12-17): tab Karya hanya tombol, Kelola Karya,
  // Jadwal Rilis, Analisis Karya (Fanshub ke Chat 2026-12-18) — Antrean/Lowongan/Ruang Kerja lama
  // dihapus dari Studio Penulis.
  for (const gone of ["const queueContent", "const jobsContent", "const workspaceContent"]) {
    assert.ok(!hub.includes(gone), `${gone} removed`);
  }
  // Profil & Portofolio removed 2026-12-18; Performa novel is
  // passed to WriterStudio tab Karya as blocks.performance.
  assert.ok(!hub.includes("const profileContent"), "profile section removed");
  assert.ok(hub.includes("performance: novelPerfBlock"), "performance in tab Karya");
});

test("continue-writing is the gateway primary action; create lives in writer studio", () => {
  const writer = hub.slice(
    hub.indexOf("if (isWriterStudio)"),
    hub.indexOf("// Hub: cards + earnings chart only"),
  );
  // Redesign 2026-12-17: actions live in WriterStudio Beranda.
  const writerStudio = readFileSync(join(root, "components/WriterStudio.tsx"), "utf8");
  assert.ok(writerStudio.includes("t.wr2Create"), "create novel in writer studio");
  assert.ok(
    writerStudio.includes("t.wr2Continue"),
    "continue writing in writer studio",
  );
  // Gateway B (Rizieq, 2026-12-20): Lanjutkan Menulis card when
  // the author has works.
  assert.ok(hub.includes("hubContinueLabel"), "continue writing card");
  assert.ok(hub.includes("continueTarget.novel.coverUrl"), "cover utuh");
  const hubReturn = hub.slice(hub.indexOf("// Hub: creator gateway"));
  assert.ok(!hubReturn.includes("t.studioWriteNew"), "no legacy write-new");
  assert.ok(!hubReturn.includes("t.hubContinueWriting"), "no legacy continue");
});

test("hub is the creator gateway: greeting, doors, attention, chart", () => {
  const summary = hub.slice(
    hub.indexOf("const penName"),
    hub.indexOf("const commentsContent"),
  );
  assert.ok(summary.includes("aria-label={t.studioRolesTitle}"));
  assert.ok(summary.includes("{earningsBlockFor(true)}"));
  // A: greeting + earnings card + Tarik.
  assert.ok(summary.includes("hubGreeting"), "greeting");
  assert.ok(summary.includes("{ name: penName }"), "greeting uses pen name");
  assert.ok(summary.includes("t.yourBalance"), "balance at a glance");
  assert.ok(summary.includes("hubEarningsThisMonth"), "month earnings");
  assert.ok(summary.includes("/coins?section=payout"), "Tarik to payout");
  // C: desktop sidebar, hidden on phone.
  assert.ok(summary.includes("lg:grid-cols-[232px_minmax(0,1fr)]"), "desktop sidebar grid");
  assert.ok(summary.includes("sticky top-28 mt-10 hidden lg:block"), "sidebar desktop only");
  assert.ok(summary.includes("{stat}"), "role stat line");
  // Attention blocks only with content.
  for (const block of [
    "hubIncomingApplications",
    "hubFanficOffers",
    "hubScheduledSoon",
    "attentionBlocks.length > 0",
    "xl:grid-cols-2",
  ]) {
    assert.ok(summary.includes(block), `attention ${block}`);
  }
  for (const banned of ["{todayBlock}", "{novelPerfBlock}", "PayoutLinkCard"]) {
    assert.ok(!summary.includes(banned), `hub must not render ${banned}`);
  }
  // Hub earnings branch is chart-only; full block stays for writer.
  const hubEarnings = hub.slice(
    hub.indexOf("if (hubLayout) {"),
    hub.indexOf("return (\n    <section", hub.indexOf("if (hubLayout) {")),
  );
  assert.ok(hubEarnings.includes("{earningsChart}"));
  assert.ok(hubEarnings.includes("{earningsRangeToggle}"));
  for (const banned of ["PayoutLinkCard", "byRole", "earnings.entries", "export.csv"]) {
    assert.ok(!hubEarnings.includes(banned), `hub chart must not render ${banned}`);
  }
  const writerEarnings = hub.slice(hub.indexOf("return (\n    <section"));
  assert.ok(writerEarnings.includes("PayoutLinkCard"), "writer keeps payout card");
  assert.ok(writerEarnings.includes("earnings.entries"), "writer keeps entries");
  const hubReturn = hub.slice(hub.indexOf("// Hub: creator gateway"));
  assert.ok(!hubReturn.includes("{importModal}"), "hub has no import modal");
});

test("earnings chart: ranges 7/14/30/90/365/all, Total default, category filter", () => {
  for (const label of [
    "t.hubEarningsRange7",
    "t.hubEarningsRange14",
    "t.hubEarningsRange30",
    "t.hubEarningsRange90",
    "t.hubEarningsRange365",
    "t.hubEarningsRangeAll",
  ]) {
    assert.ok(hub.includes(label), `range option ${label}`);
  }
  assert.ok(
    hub.includes('useState<EarningsCategoryFilter>("total")'),
    "category filter defaults to Total",
  );
  assert.ok(hub.includes("EARNINGS_CATEGORIES"), "category chips render");
  assert.ok(hub.includes("earningsSegments"), "bars are stacked by category");
});
