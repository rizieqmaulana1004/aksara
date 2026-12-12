# Aksara — Fase 1 + Fase 2 (inti baca/tulis + marketplace penerjemah/editor)

Aksara adalah platform novel berseri **internasional** yang dirancang sebagai
ekosistem penerbitan: pembaca, penulis, penerjemah, editor, penerbit,
animator/short drama, dan narator audiobook bertemu dan bertransaksi di
dalam satu platform (visi lengkap: `../aksara-vision.md`).

Repo ini berisi **Fase 1** (inti baca/tulis yang aman dan teruji: auth,
novel & bab multi-bahasa, sistem koin anti-farming) dan **Fase 2**
(marketplace penerjemah + editor: tiga skema bayar, escrow, kontrak
digital, bagi hasil multi-pihak, rating). Lisensi fanfic dan jembatan
penerbit/adaptasi/audiobook adalah fase berikutnya.

Prioritas yang dipegang sejak awal: **robustness di atas kesederhanaan**,
anti-scrape, anti-nuyul koin, dan tidak pernah percaya frontend.

## Struktur

```
aksara/
├── backend/                 Go (chi/v5) + PostgreSQL 16 API, :8080
│   ├── cmd/api/             server HTTP
│   ├── cmd/migrate/         migrasi: up | down | status
│   ├── migrations/          000001_init … 000004_marketplace (+down)
│   └── internal/
│       ├── app/             auth, novel/bab, marketplace, middleware, tes
│       ├── coins/           ledger koin + handler (reuse paket teruji)
│       ├── config/          konfigurasi env (fail-fast)
│       └── migrate/         runner migrasi (advisory lock + transaksi)
├── frontend/                Next.js (TypeScript strict + Tailwind), :3000
│   ├── app/                 /, /novel/[slug], reader, /login, /register,
│   │                        /marketplace, /marketplace/new, /contracts
│   ├── components/          Header, HomeClient, ReaderClient, NovelCover, …
│   └── lib/                 api.ts, mock.ts, auth.tsx, i18n.tsx (EN/ID)
├── docker-compose.yml       PostgreSQL 16 + Redis untuk dev lokal
└── README.md                file ini
```

## Cara menjalankan

Prasyarat: Go 1.23+, Node 20+, Docker (untuk PostgreSQL + Redis lokal)
atau PostgreSQL 16 lokal sendiri.

```bash
# 1. Database + Redis lokal
docker compose up -d

# 2. Backend (terminal 1)
cp backend/.env.example backend/.env
#    edit backend/.env: isi JWT_SECRET acak >= 32 karakter
#    (mis. hasil `openssl rand -hex 32`). DATABASE_URL default
#    sudah cocok dengan docker-compose lokal.
cd backend
set -a; source .env; set +a
go run ./cmd/migrate up     # skema + seed 7 penulis / 7 novel / 21 bab
go run ./cmd/api            # http://localhost:8080, cek GET /health

# 3. Frontend (terminal 2)
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:8080
npm install
npm run dev                 # http://localhost:3000
```

Seed: 7 novel contoh berbahasa Indonesia, bab 1–2 gratis, **bab 3
terkunci (10 koin)** supaya alur check-in → unlock bisa langsung dicoba:
daftar akun → check-in (+10) → buka bab 3 (−10). Akun seed penulis tidak
punya password dan tidak bisa login.

## Environment variable

Backend (`backend/.env`, contoh di `backend/.env.example`):

| Var | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | connection string PostgreSQL |
| `JWT_SECRET` | ya | ≥ 32 karakter, server menolak start kalau kurang |
| `PORT` | tidak | default `8080` |
| `CORS_ALLOWED_ORIGINS` | tidak | allowlist origin persis, default `http://localhost:3000` |
| `AUTO_MIGRATE` | tidak | `true` = migrasi jalan saat boot |

Frontend (`frontend/.env.local`): `NEXT_PUBLIC_API_URL` (default
`http://localhost:8080`).

Tidak ada kredensial asli di repo ini. `.env` di-ignore git; password
docker-compose adalah default dev lokal berlabel jelas — ganti lewat
`POSTGRES_PASSWORD` dan jangan pernah dipakai di luar mesin dev.

## Yang sudah jadi di Fase 1

- **Auth**: register/login (role `reader`/`author`; admin tidak bisa
  self-assign), bcrypt cost 12, JWT access 15 menit, refresh token
  opaque yang di-hash SHA-256 di DB, rotasi tiap pakai, reuse token lama
  me-revoke seluruh family, logout. Middleware `RequireAuth` +
  `RequireRole` (reader/author/admin).
- **Novel & bab**: katalog publik dengan filter `language`, `genre`
  (slug internasional: romance, mystery, historical, contemporary,
  fantasy, …), pencarian `q`, sort popular/updated. Setiap novel membawa
  `latest_chapter_number` + `latest_chapter_title` asli (bab published
  tertinggi) — keterbatasan lama "Bab 3" sudah diperbaiki. Kolom
  `language` ada di novel sejak hari pertama; `preferred_language` user
  `id`/`en`.
- **Anti-scrape dasar**: isi bab hanya untuk user login, dikirim sebagai
  paragraph `chunks` (bukan satu field body penuh), `Cache-Control:
  no-store`, bab terkunci yang belum dibuka menjawab 403 tanpa konten
  sama sekali, endpoint katalog hanya metadata.
- **Koin** (reuse ledger teruji dari paket `aksara-coin`, tidak ditulis
  ulang): check-in +10/hari, reward selesai baca +5 (maks 50/hari,
  bukti heartbeat 30 detik + scroll ≥80% + waktu baca minimum, sekali
  per bab), unlock bab −10 dengan entitlement `chapter_unlocks` yang
  commit dalam transaksi yang sama dengan spend. Tidak ada endpoint yang
  menerima `amount` dari client (JSON strict, field asing ditolak 400).
  Angka-angka ini **default sementara** — keputusan final Maulana belum
  diambil, tinggal ubah konstanta.
- **Penulis**: endpoint buat novel + bab (author/admin, bab hanya di
  novel sendiri kecuali admin; `is_published` default draft).
- **Frontend**: beranda (hero, populer, baru diperbarui dengan bab
  terbaru asli, filter genre/bahasa, fallback mock kalau API mati),
  detail novel + daftar bab dengan badge kunci, reader dengan heartbeat
  + scroll tracking + panel unlock/check-in, login/register, toggle UI
  EN/ID. Tampilan navy/oranye Aksara, cover gradient placeholder.
- **Keamanan lain**: rate limit per-IP/per-user di endpoint auth, koin,
  dan konten bab; CORS allowlist persis; security headers; batas ukuran
  body; validasi server-side; pesan error generik.

## Model 8 role (keputusan Maulana, 2026-12-13)

1. **Pembaca** (`reader`) 2. **Penulis** (`author`) 3. **Editor**
4. **Translator** 5. **Voice Over** (`voice_over`) 6. **Partner**
(penerbit/animator/short drama) 7. **Admin** 8. **Super Admin**
(`super_admin`). Satu user bisa memegang beberapa role sekaligus
(mis. author + translator): `users.role` adalah role utama/staff
(reader/author/admin/super_admin), role marketplace aditif ada di
`user_capabilities`. Aktif di Fase 2: reader, author, editor,
translator. `voice_over` dan `partner` sudah terdefinisi tapi belum
aktif (Fase 4). Admin/super_admin adalah staff dan **tidak bisa
self-assign** (register hanya reader/author); super_admin lolos semua
cek admin.

## Yang sudah jadi di Fase 2

- **Marketplace penerjemah**: penulis posting job terjemahan
  (bahasa sumber → target) dengan tiga skema — **bayar langsung** per
  1.000 kata, **bagi hasil** (% penghasilan novel terjemahan), dan
  **bidding** (penerjemah menawar harga/1.000 kata, penulis menerima
  tawaran). Novel terjemahan adalah baris novel baru yang terhubung ke
  aslinya (`original_novel_id`), milik penulis, babnya dikirim
  penerjemah lewat platform dan terbit setelah penulis menerima.
- **Marketplace editor**: editor pribadi yang **bertanggung jawab atas
  buku selama ongoing**, bayaran bagi hasil, opsional hybrid retainer
  koin/bulan (mis. 5 koin/bulan + 5%). Editor dengan kontrak aktif
  boleh mengedit bab novel itu (`PATCH /author/novels/{slug}/chapters/{n}`).
  Kontrak bisa diakhiri kedua pihak; bagi hasil berhenti untuk
  penghasilan berikutnya, yang sudah terbagi tetap.
- **Escrow**: bayar langsung/bidding ditahan dari saldo penulis saat
  kontrak mulai, cair per bab yang diterima penulis, sisa yang belum
  terkirim kembali ke penulis saat kontrak dibatalkan/selesai. Semua
  jumlah dihitung server dari syarat kontrak — client tidak pernah
  mengirim amount.
- **Bagi hasil multi-pihak**: unlock bab berbayar membagi koin ke
  penulis, penerjemah (kontrak bagi hasil aktif), editor (kontrak
  aktif), dan fee platform, semua tercatat sebagai baris ledger dalam
  transaksi yang sama dengan spend. Total persen divalidasi ≤ 100 saat
  kontrak dibuat.
- **Kontrak digital**: snapshot syarat (skema, harga/persen/retainer,
  escrow), status active/completed/cancelled/disputed/payment_failed,
  hanya pihak kontrak (atau admin) yang bisa melihat detail/earnings.
- **Rating**: 1–5 + komentar, sekali per pihak per kontrak; profil
  menampilkan rata-rata + jumlah.
- **Retainer editor**: endpoint charge per kontrak + batch admin
  `POST /marketplace/retainers/process`, idempotent per kontrak per
  bulan. Saldo penulis tidak cukup → kontrak `payment_failed`, izin
  edit editor berhenti sementara (bagi hasil tetap jalan), charge
  ulang setelah top-up mengaktifkan lagi.
- **Frontend**: `/marketplace` (filter tipe/skema/pasangan bahasa),
  detail job + bid/apply + terima tawaran, `/marketplace/new`,
  dashboard `/contracts` + earnings, detail kontrak (escrow,
  milestone, kirim/terima bab, retainer, rating). EN/ID, navy/oranye.

### Asumsi Fase 2 (belum diputuskan Maulana — konstanta, gampang diubah)

- Semua uang marketplace adalah **koin** (ledger internal); provider
  pembayaran uang asli belum diputuskan.
- **Fee platform 10%** (`coins.DefaultPlatformFeePercent`) dari
  pencairan escrow, retainer, dan split unlock; dikreditkan ke user
  sistem platform agar teraudit.
- Escrow cair saat penulis menerima bab; **auto-accept 7 hari belum
  ada** (TODO).
- Retainer ditagih per bulan kalender (WIB); bulan pertama bisa
  ditagih segera setelah kontrak aktif.
- Kontrak bagi hasil penerjemah tetap aktif setelah semua bab terkirim
  (bagi hasil berjalan terus) sampai diakhiri eksplisit.
- Sengketa (`disputed`) baru flag status + placeholder admin; belum
  ada UI resolusi admin, escrow tetap tertahan selama sengketa.
- Persen bagi hasil bilangan bulat 1–80; satu editor aktif per buku.

### Endpoint Fase 2

`POST /me/capabilities`, `GET /users/{id}/profile`,
`POST|GET /marketplace/jobs`, `GET /marketplace/jobs/{id}`,
`POST /marketplace/jobs/{id}/bids`,
`POST /marketplace/jobs/{id}/bids/{bidId}/accept`,
`POST /marketplace/jobs/{id}/cancel`, `GET /me/contracts`,
`GET /me/earnings`, `GET /marketplace/contracts/{id}`,
`POST /marketplace/contracts/{id}/deliver`,
`POST /marketplace/contracts/{id}/milestones/{mid}/accept|reject`,
`POST /marketplace/contracts/{id}/complete|cancel|dispute`,
`POST /marketplace/contracts/{id}/retainer/charge`,
`POST /marketplace/retainers/process` (admin),
`POST /marketplace/contracts/{id}/ratings`,
`PATCH /author/novels/{slug}/chapters/{number}`.

## Panel admin + hero dinamis (2026-12-13)

Slide promo hero (event, marketplace, promo custom) sekarang **dinamis**:
dikelola dari panel admin, tersimpan di tabel `hero_slides`
(migrasi `000005_hero_slides`), bukan hardcode. Slide novel tetap
feed-driven (3 novel teratas diselang-seling dengan slide promo).
Homepage mengambil `GET /api/v1/hero-slides` (hanya slide aktif dan
dalam jendela jadwal `starts_at`/`ends_at`); kalau API mati/kosong,
fallback ke config `frontend/lib/heroSlides.ts`.

Pembagian kuasa staff:

- **Admin** (`/admin`, `/admin/hero`): CRUD slide hero — buat/edit
  dwibahasa ID/EN, aktif/nonaktif, jadwal tayang, urutan naik/turun,
  hapus. Juga batch retainer marketplace.
- **Super Admin**: semua kuasa admin **plus** manajemen user
  (`/admin/users`): cari user dan ubah role reader/author/admin.
  Super admin tidak bisa mengubah role dirinya sendiri, dan role
  `super_admin` tidak bisa diberikan lewat API (bootstrap saja, di
  bawah) — jadi tidak ada jalur eskalasi dari dalam aplikasi.

Endpoint: `GET /hero-slides` (publik);
`GET|POST /admin/hero-slides`, `PATCH|DELETE /admin/hero-slides/{id}`,
`POST /admin/hero-slides/{id}/move` (admin+);
`GET /admin/users?q=`, `PATCH /admin/users/{id}/role` (super admin).
Href CTA divalidasi server: hanya path internal `/…` atau `https://`.

### Bootstrap super admin pertama (Maulana)

Tidak ada akun admin bawaan dan tidak ada kredensial hardcode.
Daftar akun biasa lewat web, lalu naikkan role-nya sekali lewat SQL
langsung ke database (Supabase SQL editor / psql):

```sql
UPDATE users SET role = 'super_admin' WHERE email = 'emailmu@contoh.com';
```

Logout lalu login lagi — menu **Admin** muncul di sidebar. Dari situ
super admin bisa mengangkat admin lain lewat `/admin/users` tanpa SQL.

Layout frontend sekarang **sidebar** (desktop): logo, navigasi utama,
saldo koin + check-in, switch bahasa, toggle tema, dan blok akun di
bawah; mobile jadi top bar + drawer hamburger. Light mode putih +
ice blue, dark mode abu grafit + ice blue, flat tanpa gradasi.

## Verifikasi (benar-benar dijalankan, 2026-12-13)

- Migrasi dari DB kosong di PostgreSQL 16.16 asli: 3 migrasi applied,
  seed **7 users / 7 novels / 21 chapters**; seed di-apply ulang →
  counts tetap 7/7/21 (idempotent); down ×3 lalu up → kembali 7/7/21.
- Backend: `gofmt` bersih, `go vet ./...` OK, `go build ./...` OK,
  `go test -race -count=1 ./...` lawan PostgreSQL asli → **23 PASS,
  0 FAIL, 0 SKIP** (ledger koin lama + HTTP koin + auth rotation/reuse,
  locked 403 → check-in → unlock → 200, latest chapter 19, author flow,
  filter language/genre).
- Frontend: `tsc --noEmit --strict` pass; `next build` pass dengan
  backend mati (fallback mock) dan dengan backend hidup.
- Smoke test end-to-end (PostgreSQL 16 lokal + API :8080 + web :3000):
  `/health` ok; `/api/v1/novels` 7 novel dengan latest chapter Peron
  = 3 "Pertemuan Tak Terduga"; register+login; bab terkunci 403;
  check-in `{"balance":10,"granted":true}`; unlock
  `{"balance":0,"cost":10,"unlocked":true}`; konten bab terbuka sebagai
  chunks; author buat novel Inggris + bab 19 → latest chapter API
  menjawab 19 "The Nineteenth Bell"; homepage live menampilkan Senja +
  "Pertemuan Tak Terduga" tanpa continue-reading karangan; halaman
  detail menampilkan badge terkunci.
- Fase 2 (2026-12-13): migrasi 000004 dari DB kosong → seed tetap
  7 penulis / 7 novel / 21 bab (+1 user sistem platform = 8 user);
  down 000004 lalu up lagi bersih. `gofmt` bersih, `go vet`/`go build`
  OK, `go test -race -count=1 ./...` lawan PostgreSQL 16 asli →
  **28 PASS, 0 FAIL** (14 app + 14 coins), termasuk: bidding → escrow
  hold → kirim bab → release (penerjemah 72 + fee 8 dari 80); split
  unlock 100 koin = penulis 65 + penerjemah 20 + editor 5 + platform
  10; retainer idempotent + jalur saldo kurang → `payment_failed` →
  izin edit berhenti → top-up → aktif lagi; batal kontrak me-refund
  escrow belum terkirim; pihak luar ditolak 403 dari kontrak; rating
  kedua ditolak `already_rated`; amount dari client ditolak 400.
  Frontend `tsc --noEmit --strict` + `next build` pass (route
  /marketplace, /marketplace/new, /marketplace/jobs/[id], /contracts,
  /contracts/[id]). Smoke end-to-end Fase 2: alur bidding penuh
  (job → bid → accept → escrow 6 → 2 bab terkirim/diterima → kontrak
  completed → saldo penerjemah 4), alur editor (job → kontrak → edit
  bab → retainer gagal → payment_failed), rating + profil roles, dan
  halaman /, /marketplace, /marketplace/new, /contracts semua 200.
- Panel admin + hero dinamis + sidebar (2026-12-13): migrasi 000005
  up/down/up di PostgreSQL 16 asli, seed utuh 8 user / 7 novel /
  21 bab + 2 slide promo; `go test -race ./...` PASS semua
  (34 test app+coins, 6 baru: window jadwal publik, reader/author
  403 di endpoint admin, CRUD+move slide, validasi href/slug/jadwal,
  super admin list/promote + guard self-demotion & invalid_role).
  Frontend `tsc --strict` + `next build` pass. Smoke integrasi:
  register → SQL bootstrap super_admin → login → buat slide promo
  via API admin → slide muncul di `GET /hero-slides` publik dan di
  HTML beranda; reader kena 403; promosi reader→admin 200;
  self-demotion 400; href `javascript:` 400; halaman /, /admin,
  /admin/hero, /admin/users, /marketplace, /login semua 200.

## Belum dikerjakan / belum terverifikasi (jujur)

- `docker compose up` **belum dijalankan** di mesin pembangunan (tidak
  ada binary Docker di sana); file compose hanya divalidasi parse YAML.
  PostgreSQL-nya sendiri terverifikasi lewat instalasi lokal asli.
- Redis ter-provision di compose tapi **belum dipakai API**; rate
  limiter masih in-memory (cukup untuk 1 instance; pindah ke Redis
  sebelum scale-out).
- Token frontend masih di `localStorage`; hardening produksi =
  httpOnly-cookie BFF (sudah dicatat sebagai TODO di kode).
- Belum ada: pembelian koin/payment webhook (provider belum diputuskan),
  UI resolusi sengketa marketplace (panel admin hero/user sudah ada),
  endpoint pustaka/reading-progress (tabelnya sudah ada), halaman
  studio penulis di frontend (endpoint author sudah ada), pencarian
  UI, halaman profil publik di UI (API profil sudah ada).
- Flow reader/marketplace di browser sungguhan (klik, scroll, toggle
  bahasa) belum dites visual; yang terverifikasi adalah build, SSR,
  dan API live. Form posting job masih input slug novel manual.
- Keputusan terbuka Maulana: sumber koin final, harga unlock final,
  provider pembayaran. Default sementara dipakai di konstanta.

## Klasifikasi novel + homepage (2026-12-13)

Migrasi `000006_classification`: kolom `novels.country` (ISO alpha-2,
default `ID`) + tabel `tags`/`novel_tags`. Tag bilingual
(`slug` + `label_id` + `label_en`) dalam 11 facet: `mc_type`, `trope`,
`theme`, `setting`, `mood`, `ending`, `pov`, `mc_power`,
`target_reader`, `age_rating`, `update_frequency`. Seed: 72 tag,
103 penugasan ke 7 novel seed (country ID), idempoten.

- `GET /api/v1/tags` — taksonomi tergrup per facet.
- `GET /api/v1/novels` — filter `genre`, `status`, `country`,
  `language`, `tags` (slug koma, semantik AND), `q`, sort
  `popular|updated|latest|rating`. Slug tag tak dikenal (format valid)
  → hasil kosong bersih; format salah → 400. Respons novel menyertakan
  `country` + `tags[]`.
- Penulis: `POST /author/novels` menerima `country` + `tags`;
  `PATCH /author/novels/{slug}` mengubah metadata dan mengganti set tag
  (divalidasi ke tabel tags, slug tak dikenal → 400 `unknown_tags`).
  Novel terjemahan marketplace menyalin country + tag novel asli.
  Belum ada UI studio/tag-picker penulis — API siap, UI menyusul.
- Frontend: satu filter bar rapi di homepage (tombol Filter + badge
  jumlah aktif + sort; panel popover desktop / bottom sheet mobile;
  pill aktif bisa dilepas; state di URL query). Homepage diperkaya:
  Sedang Populer, Pilihan Editor, Novel Tamat Pilihan, Rating
  Tertinggi, Jelajahi Genre, Peringkat 10 Teratas, Baru Diperbarui,
  band CTA marketplace. **Tidak ada Lanjut Baca di homepage** —
  posisi baca terakhir nanti hidup di fitur Library.
