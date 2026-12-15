"use client";

// Documentation page (/panduan, /docs redirects here) — Maulana:
// shortcut documentation lives in docs, not an editor help modal.
// Covers editor symbol commands, the comma dialogue trigger, @
// story bible, markdown, always-on typewriter, and publishing.
// Bilingual via the UI language toggle.

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

interface DocRow {
  keys: string;
  text: string;
}
interface DocSection {
  id: string;
  title: string;
  intro?: string;
  rows?: DocRow[];
  bullets?: string[];
}

const CONTENT: Record<"id" | "en", { title: string; subtitle: string; sections: DocSection[] }> = {
  id: {
    title: "Panduan Novelovia",
    subtitle:
      "Cara menulis di Studio: perintah simbol, dialog sekali ketik, Tokoh & Kata, dan menerbitkan bab. Semua bisa diketuk di HP — tidak perlu tombol Ctrl.",
    sections: [
      {
        id: "mulai",
        title: "Mulai menulis",
        bullets: [
          "Buka Studio dari sidebar — langsung masuk editor novel/bab terakhir kamu. Belum punya novel? Buat novel pertama dari sana.",
          "Judul bab pakai kolom polos: [label] [nomor] - [judul]. Label bebas: Bab, Ch, Chapter, Episode, Part, Prolog… Nomor terisi otomatis, judul wajib untuk terbit.",
          "Tulisan tersimpan otomatis (autosave) — statusnya kelihatan di bar atas editor. Target kata per bab bisa diatur di Pengaturan Bab.",
          "Sidebar editor (logo/Daftar bab) berisi daftar bab, draf, dokumen privat, tombol + Tambah, pengaturan novel, penghasilan, dan kontrak. Klik + Tambah: halaman kosong terbuka, lalu popup menanyakan halaman itu jadi apa — Bab, Outline, Struktur Konflik, Catatan, atau Tokoh. (Kata/istilah bukan jenis halaman — kelola terpisah di panel Tokoh & Kata.) Memilih Outline membuka panduan isi dulu (premis & tema → tokoh utama → struktur konflik → akhir cerita, semua bisa dilewati; atau langsung buat outline kosong) lalu outline terisi otomatis dari jawabanmu, sinopsis/genre novel, entri Tokoh, dan graph Struktur Konflik — bagian otomatis ditandai ✦ dan tombol Sinkronkan ulang hanya mengisi yang masih kosong, edit manual tidak ditimpa. Format outline: logline, premis, tema, janji genre, akhir cerita, tokoh utama keinginan/kebutuhan/luka/perubahan, struktur per volume, outline per bab tujuan/konflik/perubahan/hook, Struktur Konflik pohon node visual (node Konflik/Petunjuk/Peristiwa/Tokoh/Pengungkapan/Bab disambung garis menyebabkan/mengarah ke/mengungkap/berhubungan — seret node, hubungkan, rapikan otomatis), Catatan teks bebas. Semuanya dokumen privat penulis (tidak pernah diterbitkan ke pembaca) dan tersimpan otomatis.",
        ],
      },
      {
        id: "simbol",
        title: "Perintah simbol",
        intro:
          "Ketik simbolnya, menu muncul; saring sambil mengetik, pilih pakai panah + Enter atau ketuk. Salah ketik? Esc atau spasi membatalkan, simbolnya tetap jadi teks biasa.",
        rows: [
          { keys: ",", text: "Dialog: koma di awal paragraf (tanpa huruf di depannya) membuka pilihan tag dialog. Atau ketuk tombol Dialog di bar bawah HP / rel ikon desktop." },
          { keys: "/", text: "Menu semua perintah: format, simpan, terbit, pratinjau, fokus, target, bab baru, Tokoh & Kata, pengaturan…" },
          { keys: "@", text: "Panggil tokoh atau kata yang sering kamu pakai; nama tertulis otomatis dan terhubung ke entrinya." },
          { keys: "`", text: "Format kata terakhir atau teks terpilih: tebal, miring, garis bawah, coret." },
          { keys: "~", text: "Dialog & ekspresi (enak di desktop): template dialog, tag dialog, strip panjang —, elipsis …, pemisah adegan, ornamen ❦." },
          { keys: ',"', text: "Habis menutup dialog muncul saran tag: tanya, bisik, teriak…" },
        ],
      },
      {
        id: "dialog",
        title: "Dialog sekali ketik koma",
        intro:
          "Dialog adalah yang paling sering dipakai, jadi pemicunya koma — ada di halaman pertama keyboard HP, tidak perlu mencari ~.",
        bullets: [
          "Di awal paragraf ketik koma saja: , lalu pilih tag (kata, tanya, jawab, sapa, seru, teriak, bisik, gumam, bentak, tukas, timpal, jerit, raung, rengek, mohon, ancam, ejek, gerutu, isak, dengan total 60 tag — ketik untuk menyaring).",
          "Formatnya langsung jadi: \",\" teriak dengan kursor di dalam kutip. Kamu tinggal ketik dialognya, lalu nama tokohnya (atau panggil pakai @).",
          "Sudah menulis dialognya? Tutup dengan ,\" dan saran tag muncul. Koma sesudah kutip penutup juga bisa: \"Pergi sana\", lalu pilih tag — komamu digeser masuk ke dalam kutip, tidak dobel.",
          "Koma sesudah huruf adalah tanda baca biasa dan tidak pernah memicu menu: \"Dia pergi, lalu…\" aman.",
          "Esc atau spasi membatalkan — koma tetap jadi tanda baca biasa.",
        ],
      },
      {
        id: "tokoh-kata",
        title: "Tokoh & Kata (@)",
        bullets: [
          "Simpan cuma dua hal per novel: tokoh, dan kata/istilah yang sering kamu pakai (nama jurus, istilah khusus, ejaan khas). Tokoh bisa dibuat dari popup + Tambah, panel Tokoh & Kata (ikon rel editor), atau langsung ketik @NamaBaru. Kata/istilah dikelola terpisah di panel Tokoh & Kata (tombol Kata Baru) atau lewat @NamaBaru — bukan dari popup + Tambah.",
          "Ketik @ di editor, pilih entri, Enter — namanya tertulis dan terhubung; arahkan kursor ke nama untuk melihat ringkasannya.",
          "@NamaBaru menawarkan membuat Tokoh baru atau Kata baru langsung dari editor.",
          "Editor dan penerjemah yang terkontrak bisa membaca Tokoh & Kata novelmu agar konsisten.",
        ],
      },
      {
        id: "markdown",
        title: "Format cepat sambil mengetik",
        rows: [
          { keys: "#", text: "Judul Bagian — satu-satunya gaya judul di dalam bab (rata tengah, huruf kapital kecil berjarak). Semua level # jadi gaya yang sama." },
          { keys: "☰", text: "Satu ikon perataan di rel editor & bar bawah HP: klik untuk berganti rata kiri → tengah → kanan → rata kanan-kiri pada paragraf terpilih atau isi kotak teks (chat/dokumen/sistem/catatan/status). Default prosa tetap gaya novel: rata kanan-kiri, baris pertama menjorok (kecuali paragraf pertama dan sesudah judul bagian/pemisah/kutipan)." },
          { keys: ">", text: "Kutipan (quote)" },
          { keys: "***", text: "Pemisah adegan" },
          { keys: "**tebal**", text: "Tebal" },
          { keys: "*miring*", text: "Miring" },
          { keys: "__garis bawah__", text: "Garis bawah" },
          { keys: "~~coret~~", text: "Coret" },
          { keys: "( [ { \" '", text: "Kurung dan kutip tertutup otomatis; blok teks lalu ketik kurung untuk membungkusnya" },
        ],
      },
      {
        id: "kotak-teks",
        title: "Kotak teks: chat, dokumen, sistem, catatan",
        intro:
          "Buat isi yang bukan narasi dan bukan dialog — pesan chat, isi kontrak/surat, notifikasi sistem, catatan tokoh — pakai template kotak teks biar rapi dan gampang dibaca.",
        rows: [
          { keys: "/chat", text: "Kotak Chat — gelembung pesan dengan nama pengirim, kiri-kanan bergantian. Enter menambah pesan, tombol ⇄ memindah sisi, × menghapus pesan." },
          { keys: "/dokumen", text: "Kotak Dokumen — surat/kontrak/dokumen resmi: judul + isi per baris dalam kartu formal. Enter menambah baris." },
          { keys: "/sistem", text: "Kotak Notifikasi Sistem — gaya LitRPG: judul + baris notifikasi dalam kotak ice blue." },
          { keys: "/catatan", text: "Kotak Catatan — catatan/diari tokoh dalam kartu garis putus-putus." },
        ],
        bullets: [
          "Selain menu /, kotak teks bisa disisipkan dari ikon kotak di rel editor (desktop) atau bar bawah HP.",
          "Isi kotak diedit langsung di tempatnya; format tebal/miring dan @tokoh tetap bisa dipakai di dalam kotak.",
          "Pembaca melihat kartu yang sama persis seperti pratinjau, di mode terang maupun gelap.",
        ],
      },
      {
        id: "mesin-tik",
        title: "Mode mesin tik selalu aktif",
        bullets: [
          "Baris yang sedang kamu tulis selalu dijaga di tengah layar, bergeser mulus mengikuti kursor. Tidak ada tombol matiin — memang begitu cara Studio bekerja.",
          "Mau membaca ke atas? Scroll manual (roda mouse, sentuhan, scrollbar, PageUp) atau pindahkan kursor ke teks lama — pemusatan berhenti sementara, kamu bebas membaca.",
          "Mulai mengetik lagi, kembali ke posisi menulis (akhir bab), atau tekan End — pemusatan jalan lagi otomatis.",
        ],
      },
      {
        id: "terbit",
        title: "Menerbitkan bab",
        bullets: [
          "Setiap bab minimal 1.000 kata untuk bisa diterbitkan atau dijadwalkan (prolog/epilog ikut aturan yang sama). Draf boleh lebih pendek — editor menunjukkan sisa kata yang kurang.",
          "Klik Terbitkan: pilih Gratis atau Terkunci. Kalau terkunci, kamu yang mengatur harga buka babnya dalam koin (1–1.000).",
          "Jadwal terbit bisa diatur di Pengaturan Bab — bab terjadwal tidak tampil ke pembaca sebelum waktunya, lalu muncul sendiri.",
          "Catatan penulis tampil di akhir bab. Pratinjau menunjukkan tampilan persis seperti yang dibaca pembaca.",
          "Novel mencapai 20 bab terbit? Kamu ditawari membuka lisensi fanfic dan mengatur pembagian pendapatannya; pembuat fanfic bisa menawar balik kalau keberatan dengan rate-nya.",
        ],
      },
      {
        id: "hp",
        title: "Menulis dari HP",
        bullets: [
          "Bar bawah: tombol Dialog, /, @, `, kotak teks, tebal, miring, undo, redo, Terbitkan — semua perintah bisa diketuk.",
          "Koma untuk dialog dan @ untuk tokoh ada di halaman pertama keyboard; tidak perlu berburu simbol.",
          "Mode fokus menyembunyikan bar dan rel ikon; Esc atau ketuk lagi untuk keluar.",
        ],
      },
      {
        id: "koin-penghasilan",
        title: "Koin, fee platform & dana ditahan",
        bullets: [
          "Bab berbayar dibuka pembaca dengan koin. Dari setiap transaksi, fee platform sebesar 30% dipotong untuk Novelovia; sisanya masuk ke kamu dan pihak lain yang berhak (editor, penerjemah, atau penulis asli pada fanfic berlisensi) sesuai kesepakatan.",
          "Di Marketplace, pembayaran kontrak tidak langsung cair: koinnya ditahan dulu oleh Novelovia (escrow) saat tawaran diterima. Dana baru dicairkan ke pekerja setelah bab/pekerjaan diterima, dan dikembalikan kalau kontrak dibatalkan sebelum pekerjaan diterima.",
          "Skema pembayaran kontrak ada tiga: bayar langsung per 1.000 kata, bagi hasil dari pendapatan novel, atau lelang tawaran. Editor bisa memakai retainer bulanan plus bagi hasil karena editor bertanggung jawab selama buku berjalan.",
          "Penghasilan per peran dan riwayat koinmu bisa dilihat di Studio dan halaman Kontrak.",
        ],
      },
      {
        id: "desktop",
        title: "Bonus desktop (opsional)",
        rows: [
          { keys: "Ctrl/⌘ + B / I / U", text: "Tebal · miring · garis bawah" },
          { keys: "Ctrl/⌘ + S", text: "Simpan sekarang" },
          { keys: "Ctrl/⌘ + Shift + F", text: "Mode fokus" },
          { keys: "Alt + ↑ / ↓", text: "Pindah paragraf" },
          { keys: "Ctrl/⌘ + D", text: "Duplikat paragraf" },
          { keys: "Ctrl/⌘ + / atau ?", text: "Buka halaman panduan ini" },
          { keys: "Esc", text: "Tutup menu/panel, keluar mode fokus" },
        ],
      },
      {
        id: "hubungi-kami",
        title: "Hubungi Kami",
        intro:
          "Jalur resmi menghubungi tim Novelovia adalah laporan di dalam platform — laporanmu masuk antrean peninjauan tim dan terhubung langsung ke konten atau kontrak yang bermasalah.",
        bullets: [
          "Konten bermasalah (plagiarisme, pelecehan, spam): pakai tombol Laporkan di halaman novel atau pada komentar yang bersangkutan, lalu jelaskan masalahnya.",
          "Masalah kontrak (penipuan, tidak ada kabar, pelanggaran kesepakatan): buka detail kontraknya, lalu pakai tombol Lapor di seksi Dokumen & Laporan. Untuk dana escrow yang dipersengketakan, ajukan Sengketa dari halaman kontrak yang sama agar tim meninjau buktinya.",
          "Akun dan keamanan: bila kamu mencurigai akses tidak sah, segera ganti kata sandi dari Pengaturan Akun dan laporkan lewat jalur di atas.",
          "Pertanyaan umum soal cara memakai Novelovia: mulai dari panduan ini dan halaman Syarat & Ketentuan serta Kebijakan Privasi (tautannya ada di menu profil).",
        ],
      },
      {
        id: "tentang",
        title: "Tentang Novelovia",
        intro:
          "Novelovia adalah ekosistem penerbitan novel berseri untuk pembaca dan penulis di seluruh dunia.",
        bullets: [
          "Pembaca membaca dan membuka bab terkunci dengan koin; penulis menerbitkan karya berseri dan menerima bagian hasil dari setiap bab berbayar.",
          "Penulis tidak bekerja sendiri: penerjemah, editor, ilustrator, dan pengisi suara bisa diajak bekerja sama lewat Marketplace, dengan pembayaran koin yang ditahan aman (escrow) sampai pekerjaan diterima.",
          "Kontrak, tenggat, milestone, dan riwayat pembayaran tercatat di platform, dan dokumen kontrak resminya bisa diunduh dari halaman detail kontrak.",
          "Novelovia dirancang tertutup dan aman: karya, lisensi fanfic, dan adaptasi berjalan di dalam ekosistem agar hak kreator terlindungi dari plagiarisme dan scraping.",
        ],
      },
    ],
  },
  en: {
    title: "Novelovia Guide",
    subtitle:
      "Writing in the Studio: symbol commands, one-key dialogue, the story bible, and publishing chapters. Everything is tappable on a phone — no Ctrl key needed.",
    sections: [
      {
        id: "mulai",
        title: "Getting started",
        bullets: [
          "Open Studio from the sidebar — it goes straight to your last novel/chapter editor. No novel yet? Create your first one there.",
          "Chapter titles use plain columns: [label] [number] - [title]. The label is free: Bab, Ch, Chapter, Episode, Part, Prologue… The number fills itself in; a title is required to publish.",
          "Writing autosaves — the status shows in the editor top bar. Per-chapter word targets live in Chapter Settings.",
          "The editor sidebar (logo / chapter list) holds chapters, drafts, private documents, the + Add button, novel settings, earnings, and contracts. Click + Add: a blank page opens, then a popup asks what it becomes — Chapter, Outline, Conflict Structure, Notes, or Character. (Terms aren't a page type — manage them separately in the Characters & Terms panel.) Choosing Outline opens a guided setup first (premise & theme → main characters → conflict structure → ending, all skippable; or create a blank outline directly), then the outline auto-fills from your answers, the novel synopsis/genre, Character entries, and the Conflict Structure graph — auto-filled parts are marked ✦ and Re-sync only fills what's still empty, never overwriting manual edits. Outline format: logline, premise, theme, genre promise, ending, main characters want/need/wound/arc, per-volume structure, chapter beats goal/conflict/change/hook, Conflict Structure is a visual node tree (Conflict/Clue/Event/Character/Revelation/Chapter nodes joined by causes/leads to/reveals/related lines — drag nodes, connect them, auto-layout), Notes are free text. All are private author documents (never published to readers) with autosave.",
        ],
      },
      {
        id: "simbol",
        title: "Symbol commands",
        intro:
          "Type the symbol and a menu opens; filter as you type, choose with arrows + Enter or tap. Typed one by accident? Esc or space cancels and it stays plain text.",
        rows: [
          { keys: ",", text: "Dialogue: a comma at paragraph start (no letter before it) opens dialogue-tag choices. Or tap the Dialogue button in the phone bottom bar / desktop rail." },
          { keys: "/", text: "Every command menu: format, save, publish, preview, focus, target, new chapter, Characters & Terms, settings…" },
          { keys: "@", text: "Mention a character or a word you use often; the name is inserted and linked to its entry." },
          { keys: "`", text: "Format the last word or selection: bold, italic, underline, strikethrough." },
          { keys: "~", text: "Dialogue & expression (handy on desktop): dialogue template, dialogue tags, em dash —, ellipsis …, scene break, ornament ❦." },
          { keys: ',"', text: "After closing dialogue, tag suggestions appear: asked, whispered, shouted…" },
        ],
      },
      {
        id: "dialog",
        title: "Dialogue with one comma",
        intro:
          "Dialogue is the most-used helper, so its trigger is the comma — on the first page of phone keyboards, no hunting for ~.",
        bullets: [
          "At paragraph start type just a comma: , then pick a tag (said, asked, answered, greeted, exclaimed, shouted, whispered, murmured, snapped, retorted, screamed, wailed, begged, threatened, mocked, grumbled, sobbed, and 57 tags in all — type to filter).",
          "The format is inserted ready-made: \",\" shouted with the caret inside the quotes. You just type the dialogue, then the character's name (or mention them with @).",
          "Already wrote the dialogue? Close with ,\" and tag suggestions appear. A comma after the closing quote works too: \"Go away\", then pick a tag — your comma moves inside the quote, never duplicated.",
          "A comma after a letter is ordinary punctuation and never triggers: \"She left, then…\" is safe.",
          "Esc or space cancels — the comma stays plain punctuation.",
        ],
      },
      {
        id: "tokoh-kata",
        title: "Characters & Terms (@)",
        bullets: [
          "Keep just two things per novel: characters, and words/terms you use often (technique names, special vocabulary, signature spellings). Characters can be created from the + Add popup, the Characters & Terms panel (editor rail icon), or by typing @NewName. Terms are managed separately in the Characters & Terms panel (New Term button) or via @NewName — not from the + Add popup.",
          "Type @ in the editor, pick an entry, Enter — the name is inserted and linked; hover it to see its summary.",
          "@NewName offers to create a new character or a new term right from the editor.",
          "Contracted editors and translators can read your novel's Characters & Terms to stay consistent.",
        ],
      },
      {
        id: "markdown",
        title: "Quick format while typing",
        rows: [
          { keys: "#", text: "Section heading — the one in-chapter heading style (centered, letterspaced small caps). Every # level maps to it." },
          { keys: "☰", text: "One alignment icon in the editor rail & phone bottom bar: click to cycle left → center → right → justify on the selected paragraph or text-box content (chat/document/system/note/status). Prose defaults to novel style: justified, first-line indent (except the first paragraph and after a section heading/scene break/quote)." },
          { keys: ">", text: "Quote" },
          { keys: "***", text: "Scene break" },
          { keys: "**bold**", text: "Bold" },
          { keys: "*italic*", text: "Italic" },
          { keys: "__underline__", text: "Underline" },
          { keys: "~~strike~~", text: "Strikethrough" },
          { keys: "( [ { \" '", text: "Brackets and quotes auto-close; select text then type a bracket to wrap it" },
        ],
      },
      {
        id: "text-boxes",
        title: "Text boxes: chat, document, system, note",
        intro:
          "For content that is neither narration nor dialogue — chat messages, contract/letter contents, system notifications, character notes — use a boxed template so it stays tidy and easy to read.",
        rows: [
          { keys: "/chat", text: "Chat Box — message bubbles with sender names, alternating left-right. Enter adds a message, ⇄ switches side, × removes a message." },
          { keys: "/dokumen", text: "Document Box — letter/contract/official document: title + body lines in a formal card. Enter adds a line." },
          { keys: "/sistem", text: "System Notification Box — LitRPG style: title + notification lines in an ice-blue box." },
          { keys: "/catatan", text: "Note Box — character note/diary in a dashed card." },
        ],
        bullets: [
          "Besides the / menu, text boxes insert from the box icon in the editor rail (desktop) or the phone bottom bar.",
          "Box contents edit inline; bold/italic and @mentions work inside boxes too.",
          "Readers see the exact same card as the preview, in light and dark mode.",
        ],
      },
      {
        id: "mesin-tik",
        title: "Typewriter mode is always on",
        bullets: [
          "The line you are writing is kept at the center of the screen, gliding smoothly with your caret. There is no off switch — that is how the Studio works.",
          "Want to read above? Scroll manually (wheel, touch, scrollbar, PageUp) or move the caret into earlier text — centering pauses so you can read freely.",
          "Start typing again, return to the writing position (end of chapter), or press End — centering resumes automatically.",
        ],
      },
      {
        id: "terbit",
        title: "Publishing chapters",
        bullets: [
          "Every chapter needs at least 1,000 words to publish or schedule (prologue/epilogue included). Drafts may be shorter — the editor shows how many words are still missing.",
          "Tap Publish: choose Free or Locked. If locked, you set the unlock price in coins (1–1,000).",
          "Schedule publishing in Chapter Settings — a scheduled chapter stays hidden from readers until its time, then appears on its own.",
          "Author notes show at the chapter's end. Preview shows exactly what readers see.",
          "Reached 20 published chapters? You are offered fanfic licensing with your own revenue split; fanfic creators can counter-offer if they disagree with your rate.",
        ],
      },
      {
        id: "hp",
        title: "Writing from a phone",
        bullets: [
          "Bottom bar: Dialogue button, /, @, `, text box, bold, italic, undo, redo, Publish — every command is tappable.",
          "Comma for dialogue and @ for characters sit on the keyboard's first page; no symbol hunting.",
          "Focus mode hides the bars and rail; Esc or tap again to leave.",
        ],
      },
      {
        id: "koin-penghasilan",
        title: "Coins, platform fee & held funds",
        bullets: [
          "Readers unlock paid chapters with coins. A 30% platform fee is taken from every transaction for Novelovia; the rest goes to you and anyone else entitled (editor, translator, or the original author of a licensed fanfic) as agreed.",
          "In the Marketplace, contract payment does not land immediately: the coins are held by Novelovia (escrow) when a bid is accepted. Funds are released to the worker once the chapter/work is accepted, and returned if the contract is cancelled before acceptance.",
          "Contracts pay three ways: direct payment per 1,000 words, revenue share on the novel's income, or bidding. Editors can use a monthly retainer plus revenue share, since an editor stays responsible while the book is ongoing.",
          "Earnings per role and your coin history live in the Studio and on the Contracts page.",
        ],
      },
      {
        id: "desktop",
        title: "Desktop bonus (optional)",
        rows: [
          { keys: "Ctrl/⌘ + B / I / U", text: "Bold · italic · underline" },
          { keys: "Ctrl/⌘ + S", text: "Save now" },
          { keys: "Ctrl/⌘ + Shift + F", text: "Focus mode" },
          { keys: "Alt + ↑ / ↓", text: "Move paragraph" },
          { keys: "Ctrl/⌘ + D", text: "Duplicate paragraph" },
          { keys: "Ctrl/⌘ + / or ?", text: "Open this guide" },
          { keys: "Esc", text: "Close menu/panel, leave focus mode" },
        ],
      },
      {
        id: "hubungi-kami",
        title: "Contact Us",
        intro:
          "The official way to reach the Novelovia team is a report inside the platform — your report enters the team's review queue, linked directly to the content or contract at issue.",
        bullets: [
          "Problem content (plagiarism, harassment, spam): use the Report button on the novel page or on the comment itself, and explain the problem.",
          "Contract problems (fraud, a party gone silent, broken agreements): open the contract detail and use the Report button in the Document & Report section. For escrow funds in dispute, open a Dispute from the same contract page so the team can review the evidence.",
          "Account and security: if you suspect unauthorized access, change your password right away in Account Settings and report it through the channels above.",
          "General questions about using Novelovia: start with this guide and the Terms & Conditions and Privacy Policy pages (linked from the profile menu).",
        ],
      },
      {
        id: "tentang",
        title: "About Novelovia",
        intro:
          "Novelovia is a serial-novel publishing ecosystem for readers and writers worldwide.",
        bullets: [
          "Readers read and unlock locked chapters with coins; writers publish serial work and earn a share of every paid chapter.",
          "Writers do not work alone: translators, editors, illustrators, and voice actors can be hired through the Marketplace, with coin payment held safely in escrow until the work is accepted.",
          "Contracts, deadlines, milestones, and payment history are recorded on the platform, and the official contract document can be downloaded from the contract detail page.",
          "Novelovia is a closed, secure ecosystem by design: works, fanfic licenses, and adaptations stay inside it so creators' rights are protected from plagiarism and scraping.",
        ],
      },
    ],
  },
};

export function DocsClient() {
  const { lang } = useI18n();
  const content = CONTENT[lang === "en" ? "en" : "id"];
  return (
    <div className="mx-auto w-full max-w-6xl py-10 sm:py-14">
      <div className="max-w-3xl">
        <h1 className="font-reader text-4xl font-semibold leading-[1.1] text-ink dark:text-white">
          {content.title}
        </h1>
        <p className="mt-3 text-base font-medium leading-relaxed text-ink/70 dark:text-white/70">
          {content.subtitle}
        </p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
        {/* Table of contents: a plain list — sticky rail on desktop,
            two-column index on phones. Never a wall of pills. */}
        <nav aria-label={content.title} className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
            {lang === "en" ? "Contents" : "Daftar isi"}
          </p>
          <ol className="mt-3 grid grid-cols-2 gap-x-6 border-t border-ice-deep/15 dark:border-white/10 lg:grid-cols-1">
            {content.sections.map((section, i) => (
              <li key={section.id} className="border-b border-ice-deep/10 dark:border-white/[0.07]">
                <a
                  href={`#${section.id}`}
                  className="group flex min-h-[44px] items-baseline gap-2.5 py-2 text-sm font-semibold text-ink/75 transition hover:text-ice-deep dark:text-white/75 dark:hover:text-ice-bright"
                >
                  <span aria-hidden="true" className="shrink-0 font-display text-xs font-extrabold tabular-nums text-ice-deep/60 dark:text-ice-bright/70">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 break-words underline-offset-4 group-hover:underline">
                    {section.title}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 max-w-3xl">
          {content.sections.map((section, i) => (
            <section
              key={section.id}
              id={section.id}
              className={`${i === 0 ? "" : "mt-14 border-t border-ice-deep/15 pt-10 dark:border-white/10"} scroll-mt-24`}
            >
              <h2 className="font-reader text-[28px] font-semibold leading-tight text-ink dark:text-white">
                <span aria-hidden="true" className="mr-3 text-base font-extrabold tabular-nums text-ice-deep/60 dark:text-ice-bright/70">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {section.title}
              </h2>
              {section.intro && (
                <p className="mt-3 leading-relaxed text-ink/75 dark:text-white/75">
                  {section.intro}
                </p>
              )}
              {section.bullets && (
                <ul className="mt-4 space-y-3">
                  {section.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex gap-3 leading-relaxed text-ink/85 dark:text-white/85"
                    >
                      <span aria-hidden="true" className="mt-[11px] h-px w-4 shrink-0 bg-ice-deep/60 dark:bg-ice-bright/70" />
                      <span className="min-w-0">{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
              {section.rows && (
                <dl className="mt-5 border-t border-ice-deep/15 dark:border-white/10">
                  {section.rows.map((row) => (
                    <div
                      key={row.keys}
                      className="flex items-baseline gap-4 border-b border-ice-deep/10 py-3 dark:border-white/[0.07]"
                    >
                      <dt className="w-36 shrink-0 max-sm:w-24">
                        <kbd className="inline-block rounded border border-ice-deep/25 bg-ice-soft px-2 py-0.5 font-mono text-sm font-bold text-ice-deep dark:border-ice/30 dark:bg-ice/15 dark:text-ice-bright">
                          {row.keys}
                        </kbd>
                      </dt>
                      <dd className="min-w-0 flex-1 text-sm font-medium leading-relaxed text-ink/85 dark:text-white/85">
                        {row.text}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          ))}

          <p className="mt-16 border-y-2 border-ice-deep/70 py-5 font-reader text-lg italic text-ink/85 dark:border-ice-bright/60 dark:text-white/85">
            {lang === "en" ? (
              <>
                Ready? Open the <Link href="/studio" className="font-bold not-italic text-ice-deep underline underline-offset-4 dark:text-ice-bright">Studio</Link> and
                type a comma at a new paragraph.
              </>
            ) : (
              <>
                Siap? Buka <Link href="/studio" className="font-bold not-italic text-ice-deep underline underline-offset-4 dark:text-ice-bright">Studio</Link> dan ketik
                koma di paragraf baru.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
