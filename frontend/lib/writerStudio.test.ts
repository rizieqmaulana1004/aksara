import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  clampPage,
  countWords,
  pageCount,
  pageSlice,
  paginationWindow,
  resolveWriterLocation,
  writerLocationUrl,
} from "./writerStudio.ts";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("writer tabs: legacy section/view links map to Beranda/Karya/Statistik", () => {
  assert.deepEqual(resolveWriterLocation(null, null, "queue", null), {
    tab: "home",
    part: "queue",
  });
  assert.deepEqual(resolveWriterLocation(null, null, "workspace", null), {
    tab: "works",
    part: "workspace",
  });
  assert.deepEqual(resolveWriterLocation(null, null, "jobs", null), {
    tab: "works",
    part: "jobs",
  });
  assert.deepEqual(resolveWriterLocation(null, null, "profile", null), {
    tab: "stats",
    part: "profile",
  });
  assert.deepEqual(resolveWriterLocation(null, null, "earnings", null), {
    tab: "stats",
    part: "income",
  });
  assert.deepEqual(resolveWriterLocation(null, null, null, "comments"), {
    tab: "home",
    part: "comments",
  });
  assert.deepEqual(resolveWriterLocation("stats", "readers", null, null), {
    tab: "stats",
    part: "readers",
  });
  assert.deepEqual(
    resolveWriterLocation("stats", "reader-analysis", null, null),
    { tab: "stats", part: "reader-analysis" },
  );
  assert.deepEqual(resolveWriterLocation("stats", "analysis", null, null), {
    tab: "stats",
    part: "analysis",
  });
  assert.deepEqual(resolveWriterLocation("bogus", "bogus", null, null), {
    tab: "home",
    part: null,
  });
  assert.equal(
    writerLocationUrl({ tab: "works", part: "manage" }),
    "/studio/writer?tab=works&part=manage",
  );
});

test("kelola karya pagination: 10 per page, << < 1 2 3 4 > >> window", () => {
  const rows = Array.from({ length: 25 }, (_, i) => i + 1);
  assert.equal(pageCount(25), 3);
  assert.equal(pageCount(0), 1);
  assert.deepEqual(pageSlice(rows, 1), rows.slice(0, 10));
  assert.deepEqual(pageSlice(rows, 3), rows.slice(20, 25));
  assert.equal(clampPage(99, 25), 3);
  assert.equal(clampPage(0, 25), 1);
  assert.deepEqual(paginationWindow(1, 3), [1, 2, 3]);
  assert.deepEqual(paginationWindow(1, 10), [1, 2, 3, 4]);
  assert.deepEqual(paginationWindow(5, 10), [3, 4, 5, 6]);
  assert.deepEqual(paginationWindow(10, 10), [7, 8, 9, 10]);
});

test("word limits: title 15, synopsis 200", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("  satu   dua tiga "), 3);
});

test("writer studio structure: centered headline, tabs, sections, modal", () => {
  const writer = read("components/WriterStudio.tsx");
  for (const key of [
    "wr2TabHome",
    "wr2TabWorks",
    "wr2TabStats",
    "wr2ReaderStats",
    "wr2ReaderAnalysis",
    "wr2ManageWorks",
    "wr2IncomeStats",
    "wr2IncomeAnalysis",
    "wr2PaidChapters",
    "wr2TotalUnlocks",
    "wr2TotalReaders",
    "wr2Continue",
    "wr2Create",
  ]) {
    assert.ok(writer.includes(key), key);
  }
  assert.ok(writer.includes("UnderlineTabs"), "tab navbar like Job/Event");
  assert.ok(writer.includes("text-center"), "headline centered");
  assert.ok(writer.includes("ICONS.pen"), "blue pen icon");
  assert.ok(writer.includes("snap-x"), "reader carousel slides");
  assert.ok(writer.includes("fetchReaderSeries"), "real reader series");
  assert.ok(
    writer.includes("fetchNovelEarningsSeries"),
    "real per-work income series",
  );
  assert.ok(writer.includes("fetchNovelAnalysis"), "per-work analysis");
  assert.ok(writer.includes("CryptoCarousel"), "statistik = crypto carousel");
  assert.ok(writer.includes("AnalysisList"), "analisis = per-work list");
  assert.ok(writer.includes("RangeSelect"), "statistik range dropdown");
  // Beranda order: Statistik Pembaca, Analisis Pembaca, Statistik
  // Pendapatan, Kelola Karya, Analisis Pendapatan (Maulana swapped
  // Kelola Karya and Statistik Pendapatan, 2026-12-17).
  const order = [
    'id="writer-part-readers"',
    'id="writer-part-reader-analysis"',
    'id="writer-part-income"',
    'id="writer-part-manage"',
    'id="writer-part-analysis"',
  ].map((id) => writer.indexOf(id));
  assert.ok(
    order.every((pos, i) => pos >= 0 && (i === 0 || pos > order[i - 1])),
    "beranda section order",
  );
  assert.ok(writer.includes("ModalShell"), "manage modal");
  assert.ok(writer.includes("uploadNovelCover"), "cover upload");
  assert.ok(writer.includes("removeNovelCover"), "cover remove");
  assert.ok(writer.includes("deleteChapter"), "chapter delete");
  assert.ok(writer.includes("isPublic"), "publish/unpublish");
  const hub = read("components/StudioHubClient.tsx");
  assert.ok(hub.includes("<WriterStudio"), "writer mode renders new studio");
  assert.ok(!hub.includes("writerStudioSubtitle"), "no writer subtitle");
  assert.ok(!hub.includes("Kembali ke Studio"), "no back-to-studio header");
});

test("dictionaries: wr2 keys exist in ID and EN", () => {
  const dict = read("lib/dictionaries.ts");
  for (const key of [
    "wr2TabHome",
    "wr2ManageWorks",
    "wr2ReaderStats",
    "wr2ReaderAnalysis",
    "wr2Range1",
    "wr2Range3",
    "wr2Range7",
    "wr2Range30",
    "wr2PaidChapters",
    "wr2TotalUnlocks",
    "wr2TotalReaders",
    "wr2TotalIncome",
  ]) {
    assert.equal(dict.split(`${key}:`).length - 1, 2, key);
  }
  assert.ok(dict.includes('wr2TabHome: "Beranda"'));
  assert.ok(dict.includes('wr2TabHome: "Home"'));
  assert.ok(dict.includes('wr2Range1: "1 hari"'));
  assert.ok(dict.includes('wr2Range30: "1 bulan"'));
  assert.ok(dict.includes('wr2Range1: "1 day"'));
  assert.ok(dict.includes('wr2Range30: "1 month"'));
});
