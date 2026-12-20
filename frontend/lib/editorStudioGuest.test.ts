// Studio Editor mode tamu (Rizieq, 2026-12-20): Beranda antrean/
// kontrak aktif/hasil saran/pendapatan bulan ini, Naskah, Statistik
// berdasarkan waktu, Analisis berdasarkan karya, Pekerjaan/Kontrak;
// editor cuma lihat + sarankan ubah/komentar, server menolak
// autosave langsung.
// Run: node --test lib/editorStudioGuest.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const studio = readFileSync(
  join(root, "components/EditorStudioClient.tsx"),
  "utf8",
);
const writeEditor = readFileSync(
  join(root, "components/WriteEditorClient.tsx"),
  "utf8",
);
const backend = readFileSync(
  join(root, "../backend/internal/app/marketplace.go"),
  "utf8",
);

test("beranda editor: antrean, kontrak aktif, saran, pendapatan bulan ini", () => {
  for (const label of [
    "Beranda",
    "Mode tamu",
    "Antrean naskah",
    "Kontrak aktif",
    "Saran diterima / ditolak",
    "Pendapatan bulan ini",
    "Naskah Kontrak",
    "Pekerjaan",
    "Kontrak",
  ]) {
    assert.ok(studio.includes(label), `beranda shows ${label}`);
  }
  assert.ok(studio.includes("monthEarnings"), "month earnings from series");
  assert.ok(studio.includes("aks-stagger"), "animated cards");
});

test("statistik berdasarkan waktu, analisis berdasarkan karya", () => {
  assert.ok(studio.includes("Statistik berdasarkan waktu"));
  assert.ok(studio.includes("series30"), "30-day earnings bars");
  assert.ok(studio.includes("Pendapatan dari karya ini"));
  assert.ok(studio.includes('key: "statistik"'));
  assert.ok(studio.includes('key: "analisis"'));
});

test("guest editor cannot autosave directly, server enforced", () => {
  assert.ok(backend.includes("editor_suggestion_only"));
  assert.ok(writeEditor.includes('"guest"'), "writing editor guest guard");
  assert.ok(writeEditor.includes("Mode tamu editor"));
  assert.ok(studio.includes("Tidak bisa edit langsung, terbit, atau ubah harga"));
});
