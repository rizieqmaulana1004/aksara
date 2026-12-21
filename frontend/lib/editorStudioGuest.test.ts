// Studio Editor mode tamu (Rizieq, 2026-12-20): Beranda antrean/
// kontrak aktif/hasil saran/pendapatan bulan ini, Pekerjaan,
// Statistik berdasarkan waktu, Analisis berdasarkan karya;
// editor cuma lihat + sarankan ubah/komentar, server menolak
// autosave langsung. Kerangka disamakan Studio Penulis
// (2026-12-21): tab pill Beranda|Pekerjaan|Statistik rata halaman
// (Pekerjaan menggantikan tab Karya: Terima Job Baru + Studio
// Kerja, tanpa Buat Novel/Fanfic/Import/Export), tanpa sidebar
// dobel/header besar bertombol.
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

test("statistik editor: pendapatan + tawaran job, tanpa pembaca", () => {
  // Statistik berdasarkan waktu, Analisis berdasarkan karya —
  // isinya cuma pendapatan + tawaran/penerimaan job (2026-12-21).
  for (const label of [
    "Statistik Pendapatan",
    "Statistik Tawaran & Penerimaan Job",
    "Analisis Pendapatan",
    "Analisis Tawaran & Job",
    "Tingkat penerimaan",
    "Kontrak aktif",
    "Kontrak selesai",
    "Menunggu keputusan",
  ]) {
    assert.ok(studio.includes(label), `statistik shows ${label}`);
  }
  assert.ok(studio.includes("Statistik berdasarkan waktu"));
  assert.ok(studio.includes("Analisis berdasarkan karya"));
  assert.ok(studio.includes("series30"), "30-day earnings bars");
  assert.ok(studio.includes("jobSeries30"), "30-day job offer bars");
  assert.ok(studio.includes("jobByWork"), "per-work job analysis");
  assert.ok(studio.includes("Pendapatan dari karya ini"));
  assert.ok(studio.includes('key: "statistik"'));
  assert.ok(studio.includes('key: "analisis"'));
  assert.ok(
    !studio.includes('L("Statistik Pembaca"'),
    "no reader statistics for editors",
  );
  assert.ok(
    !studio.includes('L("Kemajuan tinjauan"'),
    "suggestion progress out of Statistik",
  );
});

test("guest editor cannot autosave directly, server enforced", () => {
  assert.ok(backend.includes("editor_suggestion_only"));
  assert.ok(writeEditor.includes('"guest"'), "writing editor guest guard");
  assert.ok(writeEditor.includes("Mode tamu"), "guest room banner/badge");
  assert.ok(studio.includes("Tidak bisa edit langsung, terbit, atau ubah harga"));
});

test("editor masuk ruang editor penulis sebagai tamu, bukan ditolak", () => {
  // Studio Editor pintu masuknya ke ruang editor penulis.
  assert.ok(studio.includes("guestRoomHref"), "guest room link helper");
  assert.ok(studio.includes("/studio/write/"), "writer editor route");
  assert.ok(studio.includes("Masuk Ruang Editor"), "enter-room action");
  assert.ok(
    studio.includes('b.role === "editor" ? openGuestRoom(b, c)'),
    "antrean editor masuk ruang tamu",
  );
  // Ruang tamu: banner + stabilo/komentar/saran, tanpa permukaan edit.
  assert.ok(writeEditor.includes("guestChapter"), "guest chapter loaded");
  assert.ok(writeEditor.includes("Mode tamu"), "guest badge/banner");
  assert.ok(
    writeEditor.includes("Tandai teks buat komentar / saran per kalimat"),
    "mark/comment/suggest instruction",
  );
  assert.ok(
    writeEditor.includes("Tidak bisa edit bab, terbit, harga, atau hapus"),
    "no edit/publish/price/delete copy",
  );
  assert.ok(
    writeEditor.includes("isNovelAuthor={false}"),
    "guest cannot accept/reject own suggestions",
  );
  assert.ok(
    writeEditor.includes('fresh.access === "editor_guest"'),
    "refetch stays guest-scoped (live body, never pending draft)",
  );
  assert.ok(writeEditor.includes("Pindah bab"), "chapter switcher in guest room");
});

test("kerangka editor = penulis: tab pill rata halaman, tanpa sidebar/header rame", () => {
  assert.ok(studio.includes("EditorStudioFrame"), "editor frame component");
  assert.ok(studio.includes('editorFrame = roleFilter !== "translator"'));
  assert.ok(studio.includes("<UnderlineTabs"), "pill tabs like writer");
  assert.ok(studio.includes("fullWidth"), "tabs rata selebar halaman");
  assert.ok(studio.includes('variant="pill"'), "pill variant");
  assert.ok(studio.includes("t.wr2TabHome"), "Beranda tab");
  assert.ok(studio.includes('"Pekerjaan"'), "Pekerjaan tab replaces Karya");
  assert.ok(studio.includes('key: "work"'), "work top tab key");
  assert.ok(!studio.includes('key: "manuscripts"'), "no Naskah top tab");
  assert.ok(studio.includes("t.wr2TabStats"), "Statistik tab");
  assert.ok(
    studio.includes("lg:max-w-[1200px]"),
    "same content column as writer studio",
  );
  // Header besar + tombol rame hanya hidup di shell Penerjemah.
  assert.ok(studio.includes("if (!editor)"), "translator keeps old shell");
  assert.ok(
    !studio.includes('label: L("Buka Antrean"'),
    "rame button row trimmed",
  );
});

test("section lama tetap kejangkau dari tiga tab", () => {
  for (const dest of [
    'setQueueTab("queue")',
    'setQueueTab("books")',
    'setQueueTab("awaiting")',
    'setSection("workspace")',
    'setSection("jobs")',
    'setSection("profile")',
    'setSection("earnings")',
    'setEarningsTab("analisis")',
    'setEarningsTab("statistik")',
  ]) {
    assert.ok(studio.includes(dest), `reachable: ${dest}`);
  }
  assert.ok(studio.includes("workNav"), "nav kedua tab Pekerjaan");
  assert.ok(studio.includes("Profil & Portofolio"), "profile reachable");
  assert.ok(studio.includes("Ruang Kerja"), "workspace reachable");
  assert.ok(studio.includes("Naskah Kontrak"), "contract manuscripts reachable");
  assert.ok(studio.includes("Lowongan & Kontrak"), "jobs/contracts reachable");
});

test("tab Pekerjaan: Terima Job Baru + Studio Kerja, tanpa buat/import/export", () => {
  // Pengganti tombol tab Karya Penulis (Rizieq, 2026-12-21).
  assert.ok(studio.includes('L("Terima Job Baru", "Take a New Job")'));
  assert.ok(studio.includes('href="/marketplace"'), "new job -> listings");
  assert.ok(studio.includes('L("Studio Kerja", "Work Studio")'));
  assert.ok(
    studio.includes('setSection("workspace")'),
    "Studio Kerja -> ruang kerja editor tamu",
  );
  for (const banned of [
    'L("Buat Novel',
    'L("Buat Fanfic"',
    'L("Import',
    'L("Export',
    'L("Impor',
    'L("Ekspor',
    "wr2CreateNovel",
    "wr2CreateFanfic",
    "wr2Import",
    "wr2Export",
    "ImportManuscriptModal",
    "downloadNovelExport",
  ]) {
    assert.ok(!studio.includes(banned), `editor surface has no ${banned}`);
  }
});
