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
    "Antrean",
    "Kontrak aktif",
    "Diterima / ditolak",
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
  // Copy ringkas (Rizieq, 2026-12-21): label pendek + angka,
  // tanpa paragraf penjelasan.
  assert.ok(studio.includes("30 hari terakhir"));
  assert.ok(studio.includes("Per karya"));
  assert.ok(!studio.includes("Statistik berdasarkan waktu:"));
  assert.ok(!studio.includes("Analisis berdasarkan karya:"));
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
  assert.ok(studio.includes("Mode tamu · saran + komentar"));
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
    writeEditor.includes("Mode tamu · saran + komentar"),
    "short guest label, no instruction paragraph",
  );
  assert.ok(
    !writeEditor.includes("Tandai teks buat komentar"),
    "no long guest instruction banner",
  );
  assert.ok(
    writeEditor.includes("isNovelAuthor={false}"),
    "guest cannot accept/reject own suggestions",
  );
  assert.ok(
    writeEditor.includes('fresh.access === "editor_guest"'),
    "refetch stays guest-scoped (live body, never pending draft)",
  );
  assert.ok(writeEditor.includes("GuestEditorRoom"), "guest room component");
});

test("ruang tamu: sidebar Detail/Outline/Struktur/Bab, review full layar", () => {
  // Sidebar mirip studio penulis (Rizieq, 2026-12-21): Detail
  // Novel, Outline, Struktur Konflik, daftar Bab; saran/komentar
  // di area review full layar, HP sidebar jadi drawer geser.
  for (const label of [
    "Detail Novel",
    "Outline",
    "Struktur Konflik",
    "Saran & Komentar",
    "Mode tamu",
    "Pilih bab.",
  ]) {
    assert.ok(writeEditor.includes(label), `sidebar shows ${label}`);
  }
  assert.ok(writeEditor.includes("aks-drawer-panel"), "drawer sidebar");
  assert.ok(writeEditor.includes("aks-drawer-backdrop"), "drawer backdrop");
  assert.ok(
    writeEditor.includes('matchMedia("(min-width: 1024px)")'),
    "desktop static sidebar, HP drawer",
  );
  assert.ok(writeEditor.includes("lg:static"), "desktop sidebar in layout");
  assert.ok(writeEditor.includes("fetchGuestNovelDetail"), "detail novel tamu");
  assert.ok(writeEditor.includes("fetchDocuments"), "outline/struktur list");
  assert.ok(writeEditor.includes("PinnedOutline"), "outline read-only");
  assert.ok(writeEditor.includes("PinnedGraph"), "struktur read-only");
  const guestRoom = writeEditor.slice(
    writeEditor.indexOf("function GuestEditorRoom"),
    writeEditor.indexOf("export function WriteEditorClient"),
  );
  for (const banned of [
    "patchDocument",
    "createDocument",
    "deleteDocument",
    "patchChapter",
    "deleteChapter",
    "contentEditable",
  ]) {
    assert.ok(!guestRoom.includes(banned), `guest room has no ${banned}`);
  }
  const suggestionPanel = readFileSync(
    join(root, "components/SuggestionModePanel.tsx"),
    "utf8",
  );
  assert.ok(suggestionPanel.includes("wide"), "wide review panel");
  assert.ok(writeEditor.includes("wide\n"), "guest review is wide");
  // Backend: detail tamu studio-scoped, bukan rute publik.
  const studioBackend = readFileSync(
    join(root, "../backend/internal/app/studio.go"),
    "utf8",
  );
  const serverBackend = readFileSync(
    join(root, "../backend/internal/app/server.go"),
    "utf8",
  );
  assert.ok(studioBackend.includes("guestNovelDetail"));
  assert.ok(
    studioBackend.includes("s.studioNovel(w, r, u, slug)"),
    "guest detail uses studio authz",
  );
  assert.ok(serverBackend.includes("/author/novels/{slug}/guest-detail"));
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

test("klik kartu buku langsung masuk ruang tamu, kartu ringkas", () => {
  // Rizieq, 2026-12-21: review buku ribet — klik kartu buku
  // kontrak langsung masuk bab antrean/pertama, tanpa pilih-pilih.
  assert.ok(studio.includes("guestRoomEntryChapter"), "entry chapter helper");
  assert.ok(studio.includes("contractBookCard"), "shared compact book card");
  assert.ok(studio.includes("Klik buku = langsung masuk"));
  assert.ok(studio.includes('L("Masuk Ruang Editor", "Enter Editor Room")} · ${L("Bab"'));
  assert.ok(
    studio.includes("href={guestRoomHref(b, chapter)}"),
    "editor card links straight into the guest room",
  );
  assert.ok(studio.includes("openBook(match)"), "analisis tawaran direct");
  // Kartu ringkas: tanpa detail escrow/terms verbose di kartu buku.
  const card = studio.slice(
    studio.indexOf("const contractBookCard"),
    studio.indexOf("const openSuggestionMode"),
  );
  assert.ok(!card.includes("escrow"), "no escrow detail on book card");
  assert.ok(!card.includes("termsLine"), "no terms line on book card");
  assert.ok(!card.includes("revisionsUsed"), "no revision detail on book card");
});
