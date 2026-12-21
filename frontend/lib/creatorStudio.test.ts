import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  acceptanceRate,
  analyzeByWork,
  offerSeries30,
  offerTotals,
  type CreatorOffer,
  type CreatorWork,
} from "./creatorStudio.ts";

const offer = (over: Partial<CreatorOffer>): CreatorOffer => ({
  id: "o1",
  jobId: "j1",
  status: "pending",
  createdAt: "2026-12-20T02:00:00Z",
  updatedAt: "2026-12-20T02:00:00Z",
  novel: { id: "n1", slug: "novel", title: "Novel" },
  ...over,
});
const work = (over: Partial<CreatorWork>): CreatorWork => ({
  novelId: "n1",
  title: "Novel",
  status: "active",
  earningsCoins: 100,
  createdAt: "2026-12-20T02:00:00Z",
  ...over,
});

test("offer totals + acceptance rate", () => {
  const totals = offerTotals(
    [
      offer({ status: "accepted" }),
      offer({ id: "o2", status: "rejected" }),
      offer({ id: "o3", status: "pending" }),
    ],
    [work({}), work({ novelId: "n2", status: "completed" })],
  );
  assert.deepEqual(totals, {
    offers: 3,
    pending: 1,
    accepted: 1,
    rejected: 1,
    withdrawn: 0,
    contractsActive: 1,
    contractsCompleted: 1,
  });
  assert.equal(acceptanceRate(totals), 50);
  assert.equal(acceptanceRate({ accepted: 0, rejected: 0 }), null);
});

test("offer series buckets by Jakarta day", () => {
  const rows = offerSeries30(
    [offer({ status: "accepted", updatedAt: "2026-12-20T18:00:00Z" })],
    ["2026-12-20", "2026-12-21"],
  );
  assert.deepEqual(rows, [
    { date: "2026-12-20", sent: 1, accepted: 0, rejected: 0 },
    { date: "2026-12-21", sent: 0, accepted: 1, rejected: 0 },
  ]);
});

test("analysis groups earnings and offers per work", () => {
  const rows = analyzeByWork(
    [offer({ status: "accepted" })],
    [work({ earningsCoins: 70 }), work({ earningsCoins: 30, status: "completed" })],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].earningsCoins, 100);
  assert.equal(rows[0].offers, 1);
  assert.equal(rows[0].contractsCompleted, 1);
});

test("illustrator + voice use creator frame, no shell/header rame", () => {
  for (const file of [
    "components/StudioIllustratorClient.tsx",
    "components/StudioVoiceClient.tsx",
  ]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(src, /CreatorStudioFrame/);
    assert.match(src, /CreatorWorkActions/);
    assert.match(src, /CreatorStats/);
    assert.match(src, /CreatorHomeDataSections/);
    assert.doesNotMatch(src, /Kontrak aktif", "Active contracts"\), value: formatCount\(active/);
    assert.doesNotMatch(src, /<StudioShell/);
    assert.doesNotMatch(src, /Buat Novel|Buat Fanfic|Import|Export/);
  }
  const frame = readFileSync(
    new URL("../components/CreatorStudioFrame.tsx", import.meta.url),
    "utf8",
  );
  assert.match(frame, /Terima Job Baru/);
  assert.match(frame, /Studio Kerja/);
  // Tombol Pekerjaan satu baris, teks tidak wrap/kepotong di HP.
  assert.match(frame, /whitespace-nowrap rounded-full px-2/);
  assert.match(frame, /Statistik Pendapatan/);
  assert.match(frame, /Statistik Tawaran & Penerimaan Job/);
  assert.doesNotMatch(frame, /Statistik Pembaca/);
});

test("beranda kreator = susunan penulis, tanpa kartu dobel", () => {
  const frame = readFileSync(
    new URL("../components/CreatorStudioFrame.tsx", import.meta.url),
    "utf8",
  );
  const order = [
    "Pekerjaan Terakhir",
    "Analisis Pendapatan",
    "Statistik Pendapatan",
    "Analisis Tawaran & Job",
    "Statistik Tawaran & Penerimaan Job",
  ].map((label) => frame.indexOf(`title={L("${label}"`));
  assert.ok(order.every((i) => i >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(frame, /lg:grid-cols-2/);
  for (const file of [
    "components/StudioIllustratorClient.tsx",
    "components/StudioVoiceClient.tsx",
  ]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    // Kartu Antrean = Kontrak aktif (nilai sama) sudah dihapus.
    assert.doesNotMatch(src, /label: L\("Antrean (cover|proyek)"/);
    assert.match(src, /setStatsTab\("analisis"\)/);
    assert.match(src, /setStatsTab\("statistik"\)/);
  }
});
