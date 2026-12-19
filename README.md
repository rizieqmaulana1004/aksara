# Novelovia — Fase 1 + Fase 2 (inti baca/tulis + marketplace penerjemah/editor)

Novelovia adalah platform novel berseri **internasional** yang dirancang sebagai
ekosistem penerbitan: pembaca, penulis, penerjemah, editor, penerbit,
animator/short drama, dan narator audiobook bertemu dan bertransaksi di
dalam satu platform (visi lengkap: `../aksara-vision.md`).

Repo ini berisi **Fase 1** (inti baca/tulis yang aman dan teruji: auth,
novel & bab multi-bahasa, sistem koin anti-farming) dan **Fase 2**
(marketplace penerjemah + editor: tiga skema bayar, escrow, kontrak
digital, bagi hasil multi-pihak, rating) dan awal **Fase 3** (lisensi
fanfic, migrasi `000014`): novel dengan ≥20 bab terbit bisa membuka
lisensi fanfic dengan persentase bagian penulis asli (0–70% dari harga
buka bab fanfic); pembuat fanfic menerima rate terdaftar atau menawar
balik, negosiasi di inbox studio, kesepakatan tersnapshot dan tidak
berubah walau lisensi diedit/dimatikan. Fanfic yang belum sepakat hanya
bisa draf dan tersembunyi dari katalog/pencarian/detail publik (hanya
penulis fanfic, penulis asli, dan staf yang bisa melihatnya). Bab yang
diterbitkan dengan jadwal masa depan (`scheduled_at`) tersembunyi dari
pembaca — daftar bab, baca, unlock, komentar, hitungan bab, dan ambang
20 bab lisensi fanfic hanya menghitung bab yang sudah tayang — lalu
tampil otomatis saat waktunya tiba tanpa cron; penulis/staf tetap
melihatnya di studio/editor dengan badge Terjadwal.
Peran otomatis dari aktivitas (tidak ada seksi aktivasi "Peran Kamu"):
menulis buku = Penulis, ambil job/kontrak = Penerjemah/Editor,
portofolio/bid cover = Ilustrator, profil/apply audiobook = Voice
Over; Partner tetap verifikasi staf. Navigasi Studio langsung masuk
workspace editor all-in-one (novel/bab terakhir; sidebar berisi ganti
novel, bab/draf, dokumen privat (outline/struktur/catatan), tombol
+ Tambah (halaman kosong + popup pilih Bab/Outline/Struktur/Catatan/
Tokoh/Kata), pengaturan novel,
penghasilan, marketplace/kontrak, studio peran lain). Pencarian
adalah dropdown kompak di bawah ikon top bar. Loading memakai maskot
Novelovia membaca buku (data URI `frontend/lib/mascot.ts`). Split buka bab fanfic: penulis fanfic + penulis asli +
translator/editor (bila ada) + fee platform 30%. Fanfic-dari-fanfic
diblokir. Saat menerbitkan bab, penulis memilih Gratis/Terkunci dan
mengatur sendiri harga buka bab (1–1.000 koin, default 10) lewat dialog
publish di editor dan studio. Jembatan penerbit/adaptasi/audiobook
adalah fase berikutnya. Belum ada backend notifikasi: inbox penawaran
di studio adalah permukaan negosiasinya.

Prioritas yang dipegang sejak awal: **robustness di atas kesederhanaan**,
anti-scrape, anti-nuyul koin, dan tidak pernah percaya frontend.

> **Rebrand (2026-12-13):** platform ini sebelumnya bernama **Aksara**,
> sekarang **Novelovia**. Migrasi `000009_rebrand_novelovia` menulis ulang
> copy seed lama di database yang sudah ada (hero promo, user platform,
> email penulis dummy). Nama folder repo, nama container/volume/database
> docker-compose, dan path historis (`aksara-seed`, `aksara-coin`,
> `aksara-vision.md`) sengaja tidak diganti supaya data lokal tidak
> ter-orphan. Issuer JWT ikut berganti, jadi sesi lama perlu login ulang
> sekali; preferensi tema/bahasa/sidebar dan token di localStorage
> dibaca dari kunci lama sebagai fallback lalu dimigrasikan.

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
#    .env terbaca otomatis oleh backend (cmd/api, cmd/migrate,
#    cmd/seeddev) — tidak perlu source/export manual. Variabel yang
#    sudah diset di environment asli tetap menang atas isi .env.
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

### Katalog domain publik (launch)

Katalog awal berisi **36 novel klasik domain publik** (Austen, Dickens,
Dumas, Tolstoy, Dostoevsky, Verne, Twain, Wells, dll) — teks Inggris
asli dari Project Gutenberg, **20 bab pertama tiap novel** (720 bab),
semua gratis, statistik pembaca/like/rating mulai dari **0 asli** (tidak
ada angka karangan), cover SVG tipografis ice blue/graphite, sinopsis
Bahasa Indonesia. Perintahnya idempoten:

```bash
cd backend
go run ./cmd/seedcatalog            # isi / refresh katalog PD
# Sekalian hapus seed dev + 7 novel fiktif lama (ter-gate, hanya baris seed):
SEED_CATALOG_REPLACE=true go run ./cmd/seedcatalog -replace
```

PowerShell: `$env:SEED_CATALOG_REPLACE = "true"` lalu perintah yang sama.
Penghapusan hanya menyentuh baris bertanda `is_dev_seed`, 2 judul PD lama
(Alice/Sherlock, hanya 12 bab), dan 7 novel
fiktif yang slug + email penulis seed + tanpa password-nya cocok persis;
novel/akun pengguna asli tidak disentuh, dan tabrakan slug membatalkan
seluruh transaksi.

### Data dev buat debugging (opsional, bukan katalog launch)

7 novel terlalu sedikit buat men-debug grid 10/kategori, pencarian,
filter, dan peringkat. Paket seed dev mengisi **60 novel orisinal hasil
generate + ±800 bab** (genre/status/negara/bahasa/tag bervariasi,
bab gratis + terkunci) khusus database development:

```bash
cd backend
SEED_DEV=true APP_ENV=dev go run ./cmd/seeddev          # isi / refresh (idempoten)
SEED_DEV=true APP_ENV=dev go run ./cmd/seeddev -clean   # hapus semua data dev
```

PowerShell (Windows):

```powershell
cd backend
$env:SEED_DEV = "true"; $env:APP_ENV = "dev"
go run ./cmd/seeddev          # isi / refresh (idempoten)
go run ./cmd/seeddev -clean   # hapus semua data dev
```

Pengaman: menolak jalan tanpa `SEED_DEV=true` **dan** `APP_ENV` yang
eksplisit dev/development/local/test — `APP_ENV` kosong atau
`production` sama-sama ditolak, jadi perintah tanpa `APP_ENV=dev`
tidak akan mengisi apa pun. Semua baris dev bertanda (slug `dev-…`,
email penulis `@dev.novelovia.local`) dan terhapus bersih dengan
`-clean`, menyisakan seed produksi 7 novel. Isinya teks orisinal
hasil generate buat debugging — **jangan** dipakai sebagai katalog
launch.

### Akun audit semua role (opsional, khusus lokal)

Buat audit per role tanpa daftar manual satu-satu, `cmd/seedaudit`
membuat/menyegarkan 9 akun berlabel jelas — `audit.superadmin@`,
`audit.admin@`, `audit.author@`, `audit.translator@`, `audit.editor@`,
`audit.illustrator@`, `audit.voice@`, `audit.partner@`, dan
`audit.reader@` (domain `@novelovia.test`) — lengkap dengan
kapabilitas, profil worker/voice/illustrator, email terverifikasi,
saldo koin lewat ledger, satu novel audit (bab 1–2 gratis, bab 3
terkunci 10 koin), dan job terbuka translator/cover/audiobook.

Password **tidak** ada di repo: pilih sendiri lewat
`AUDIT_SEED_PASSWORD` (min. 12 karakter) dan jangan pakai password
akun asli. Semua akun memakai password yang sama dari env itu;
jalankan ulang dengan password baru untuk menggantinya.

```bash
cd backend
go run ./cmd/migrate up   # skema terbaru dulu
APP_ENV=dev AUDIT_SEED_PASSWORD='<pilih sendiri, min 12 karakter>' go run ./cmd/seedaudit
```

PowerShell (Windows):

```powershell
cd backend
go run ./cmd/migrate up
$env:APP_ENV = "dev"; $env:AUDIT_SEED_PASSWORD = "<pilih sendiri, min 12 karakter>"
go run ./cmd/seedaudit
```

Pengaman keras (semuanya wajib, gagal = menolak jalan): `APP_ENV`
eksplisit dev/development/local/test, `DATABASE_URL` menunjuk
`localhost`/`127.0.0.1`/`::1`, dan `AUDIT_SEED_PASSWORD` terisi cukup
kuat — akun ini termasuk super_admin, jadi perintahnya memang tidak
bisa diarahkan ke database remote/produksi. Idempoten: jalan dua kali
tidak menduplikasi akun/novel/job dan tidak mencetak koin dua kali.
Baris audit bertanda `is_dev_seed`, jadi `seeddev -clean` ikut
menghapusnya; jalankan lagi `seedaudit` untuk memulihkan.

#### Cover/statistik dev masih versi lama? Reseed

Cover dan statistik novel dev tersimpan di database (`cover_url`,
`reads_count`, `rating_avg`), bukan di kode frontend. Database yang
di-seed sebelum cover flat tipografi + statistik masuk akal
(2026-12-14) tetap menampilkan cover gradien/huruf lama dan angka
lama (mis. ±374 rb pembaca) sampai di-reseed — migrasi `000023`
hanya men-skala ulang statistik baris dev yang sudah ada, tidak
mengganti cover. Cara memperbaruinya, dari folder `backend/` dengan
`.env` menunjuk database dev yang sama:

```bash
go run ./cmd/migrate up                          # pastikan skema terbaru (termasuk 000024)
SEED_DEV=true APP_ENV=dev go run ./cmd/seeddev   # refresh cover + statistik di tempat
```

Migrasi `000024` (paywall): bab gratis kini selalu berharga 0 koin dan
bab terkunci selalu berharga 1–1000 koin (constraint database), jadi
bab berharga tidak bisa lagi tersaji gratis. Bab lama yang berharga
tapi tidak terkunci dinormalisasi jadi gratis/0 — kalau ada bab yang
seharusnya berbayar, kunci ulang di Studio setelah migrasi.

Tidak perlu `-clean` dulu: rerun seeddev menimpa cover/statistik
baris dev yang sama. Catatan: bab novel dev dibuat ulang saat
reseed, jadi progres baca/unlock pada novel dev ikut ter-reset
(novel & akun asli tidak disentuh). Setelah selesai, restart
backend bila perlu dan hard-refresh browser (Ctrl+Shift+R) supaya
cover lama tidak tersaji dari cache.

## Environment variable

Backend (`backend/.env`, contoh di `backend/.env.example`):

| Var | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | connection string PostgreSQL. Satu pool bersama maks. 5 koneksi (min. 1); di Supabase transaction pooler (`pooler.supabase.com:6543`) batas itu dipaksakan dan prepared statement dimatikan |
| `JWT_SECRET` | ya | ≥ 32 karakter, server menolak start kalau kurang |
| `PORT` | tidak | default `8080` |
| `CORS_ALLOWED_ORIGINS` | tidak | allowlist origin persis, default `http://localhost:3000`; subdomain `studio.` tiap origin otomatis diizinkan (credentials) untuk SSO |
| `SESSION_COOKIE_DOMAIN` | tidak | parent Domain cookie sesi SSO root+studio+api, mis. `dunianaskah.my.id`; kosong = diturunkan dari origin CORS pertama |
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
  EN/ID. Tampilan navy/oranye Novelovia, cover gradient placeholder.
- **Keamanan lain**: rate limit per-IP/per-user di endpoint auth, koin,
  dan konten bab; CORS allowlist persis; security headers; batas ukuran
  body; validasi server-side; pesan error generik.

## Model 9 role (keputusan Maulana, 2026-12-13; illustrator menyusul di hari yang sama)

1. **Pembaca** (`reader`) 2. **Penulis** (`author`) 3. **Editor**
4. **Translator** 5. **Voice Over** (`voice_over`) 6. **Illustrator**
7. **Partner** (penerbit/animator/short drama) 8. **Admin**
9. **Super Admin**
(`super_admin`). Satu user bisa memegang beberapa role sekaligus
(mis. author + translator): `users.role` adalah role utama/staff
(reader/author/admin/super_admin), role marketplace aditif ada di
`user_capabilities`. Aktif di Fase 2: reader, author, editor,
translator. `voice_over` aktif lewat profil + job audiobook dan
`illustrator` lewat profil + komisi sampul (lihat Creator Studio di
bawah); `partner` sudah terdefinisi tapi belum aktif (Fase 4). Admin/super_admin adalah staff dan **tidak bisa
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
- **Fee platform 30%** (`coins.DefaultPlatformFeePercent`) dari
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

### Lupa / ganti password super admin (atau akun apa pun)

Tidak ada password bawaan. Kalau password akun staff lupa, set yang
baru langsung dari terminal server (membaca `DATABASE_URL` dari
`backend/.env`):

```bash
cd backend
go run ./cmd/resetpassword -email admin@novelovia.com
# ketik password baru (8–72 karakter), lalu ulangi untuk konfirmasi
```

Password dibaca dari stdin saja (tidak lewat argumen, jadi tidak masuk
riwayat shell) dan tidak pernah dicetak. Hash-nya bcrypt cost 12 sama
seperti login, dan semua sesi refresh akun itu dicabut — login lagi
pakai password baru. PowerShell sama persis.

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

## Creator Studio (backend, 2026-12-13)

Migrasi `000007_studio`: `voice_profiles`, `audiobook_jobs`,
`audiobook_applications`, `audiobook_projects`. Endpoint studio
(semua di bawah `/api/v1`, butuh login):

- `GET /me/capabilities` — daftar role aditif saya
  (translator/editor/voice_over/illustrator/partner).
- `POST /me/become-author` — reader naik jadi author sendiri (aturan
  role terbuka: semua role biasa terbuka untuk semua orang).
  Idempotent; author/admin/super_admin tidak pernah diturunkan, dan
  role staff tetap tidak bisa diambil sendiri.
- `GET /author/novels` (author/admin) — novel **saya sendiri** saja
  (admin pun hanya novelnya), urut `updated_at` terbaru, lengkap
  dengan `draft_chapters`, `published_chapters`, dan
  `earnings_coins` (total `revenue_share` dari bab novel itu yang
  masuk ke saya).
- `GET /author/novels/{slug}/chapters` dan
  `GET /author/novels/{slug}/chapters/{number}` — semua bab termasuk
  draft (yang kedua dengan `body`). Hanya pemilik, staff, atau editor
  berkontrak aktif; selain itu 403.
- `PATCH /author/novels/{slug}/chapters/{number}` — sekarang juga
  menerima `is_locked`, `is_published`, `unlock_cost_coins` (0–1000),
  tapi ketiganya **hanya pemilik/staff**; editor yang mencoba kena
  403 (editor tetap bisa edit judul/isi). Publish mengisi
  `published_at` + menaikkan `novels.updated_at`; unpublish
  mengosongkan `published_at`.
- `DELETE /author/novels/{slug}/chapters/{number}` — pemilik/staff,
  204. Bab yang sudah pernah di-unlock pembaca tidak bisa dihapus:
  409 `chapter_has_unlocks`.
- `GET /me/earnings/breakdown` — `balance`, `total_earned` (kredit
  `escrow_release` + `revenue_share` + `retainer` + `escrow_refund`),
  `total_spent` (debit `escrow_hold` + `retainer`), `by_role`
  (writer/translator/editor/voice_over/illustrator/other), `by_kind` (net per
  jenis ledger), dan 50 entri ledger terakhir. Definisi persisnya
  didokumentasikan di `internal/app/studio.go`.

### Voice over + audiobook

- `GET|PUT /me/voice-profile` — profil narator (`languages` maks 10
  kode 2–3 huruf, `sample_note`, `bio`). Menyimpan profil otomatis
  mengaktifkan capability `voice_over`.
- `POST /audiobook/jobs` (author/admin, novel sendiri) — skema
  `direct` (`price_coins` 1–1.000.000) atau `revenue_share`
  (`revenue_share_percent` 1–80), tepat satu yang terisi.
- `GET /audiobook/jobs` — job terbuka; `?mine=1` job saya semua
  status. `GET /audiobook/jobs/{id}` — job untuk semua user login,
  daftar aplikasi privat (penulis lihat semua, pelamar hanya
  miliknya, orang lain kosong).
- `POST /audiobook/jobs/{id}/apply` — butuh capability `voice_over`
  (403 `capability_required`), tidak boleh job sendiri, satu aplikasi
  pending per orang (409 `already_applied`).
- `POST /audiobook/jobs/{id}/applications/{appId}/accept` — hanya
  penulis; satu transaksi: aplikasi diterima, pending lain ditolak,
  job `filled`, proyek audiobook dibuat dari snapshot syarat job.
- `GET /me/audiobook-projects` — proyek di mana saya penulis atau
  voice actor. `POST /audiobook/projects/{id}/progress`
  (`delivered_chapters`, hanya voice actor, proyek aktif) dan
  `POST /audiobook/projects/{id}/complete` (hanya penulis).

**Jujur soal scope audiobook:** slice ini **belum menggerakkan koin
sama sekali**. Tidak ada escrow saat job dibuat/diterima, tidak ada
pencairan per bab terkirim, dan belum ada split bagi hasil audiobook;
`price_coins`/`revenue_share_percent` baru syarat yang tercatat dan
proyeknya pelacak progres. Karena itu `by_role.voice_over` di
breakdown selalu 0 untuk sekarang. Penyambungan pembayaran audiobook
ke ledger koin (escrow seperti kontrak penerjemah, split seperti
bagi hasil editor) adalah slice berikutnya.

### Library (pustaka + posisi baca terakhir)

Memakai tabel Fase 1 `library_entries` + `reading_progress`
(migrasi `000001`), tanpa migrasi baru. Posisi baca terakhir hidup di
library, bukan strip "lanjut baca" di homepage.

- `POST /library/{slug}` — simpan novel (idempotent),
  `{"saved":true,"novel_slug":...}`; novel tidak ada → 404.
- `DELETE /library/{slug}` — hapus dari pustaka (idempotent, termasuk
  slug yang tidak tersimpan/tidak ada), `{"saved":false,...}`.
- `GET /library` — entri saya, tersimpan terbaru duluan:
  `{novel: {...JSON novel lengkap termasuk tags/country}, saved_at,
  last_read: {chapter_number, chapter_title, percent, updated_at} |
  null}`. `last_read` = baris `reading_progress` saya yang paling
  baru diubah di novel itu.
- `POST /reading/progress` `{novel_slug, chapter_number, percent?}` —
  catat posisi baca saat membuka bab (`percent` 0–100, default 0);
  bab harus ada dan terbit, selain itu 404. Inilah yang mengisi
  `last_read` di library.

### Illustrator + komisi sampul (cover)

Migrasi `000008_illustrator`: capability `illustrator` (role ke-9),
`illustrator_profiles`, dan tabel komisi sampul sendiri
(`cover_jobs`/`cover_bids`/`cover_contracts`). Tabelnya dipisah dari
marketplace penerjemah/editor karena matematika escrow marketplace
adalah harga per 1.000 kata × bab dengan milestone per bab, sedangkan
sampul adalah **satu harga total** untuk satu gambar jadi — memaksa
sampul lewat kolom `price_per_1000_words` akan merusak makna kolom
itu. Mesin uangnya tetap dipakai ulang penuh: escrow
hold/release/refund + fee platform 30% adalah baris `coin_ledger`
(`ref_type='cover_contract'`) dalam transaksi yang sama dengan
perubahan status kontrak, persis kontrak penerjemah.

- `GET|PUT /me/illustrator-profile` — `portfolio_urls` (maks 12,
  **https saja**), `styles` (maks 12), `bio`. Menyimpan profil
  otomatis mengaktifkan capability `illustrator` (bisa juga langsung
  lewat `POST /me/capabilities`).
- `POST /cover-jobs` (author/admin, novel sendiri)
  `{novel_slug, brief, style_notes, budget_coins}` → 201 job.
  `GET /cover-jobs` job terbuka, `?mine=1` job saya;
  `GET /cover-jobs/{id}` job + bid privat (penulis lihat semua,
  penawar hanya miliknya, orang lain kosong).
- `POST /cover-jobs/{id}/bids` `{price_coins, message}` — butuh
  capability `illustrator` (403 `capability_required`), tidak boleh
  job sendiri, satu bid pending per ilustrator (409
  `already_applied`). `price_coins` adalah harga **total** sampul;
  boleh beda dari budget penulis, penulis yang memilih.
- `POST /cover-jobs/{id}/bids/{bidId}/accept` (penulis) — satu
  transaksi: bid diterima, bid pending lain ditolak, job `filled`,
  kontrak dibuat, dan harga bid penuh **ditahan escrow** dari saldo
  penulis. Saldo kurang → 409 `insufficient_balance` dan semuanya
  rollback (job tetap terbuka, bid tetap pending).
- `GET /me/cover-contracts` — kontrak di mana saya penulis atau
  ilustrator, lengkap dengan `escrow {total, released, refunded,
  held}` dan `delivered_cover_url`.
- `POST /cover-contracts/{id}/deliver` `{cover_url}` (ilustrator,
  https saja) → status `delivered`.
  `POST /cover-contracts/{id}/reject` (penulis) → balik `active`,
  URL dibersihkan, escrow tetap tertahan untuk kiriman ulang.
  `POST /cover-contracts/{id}/accept` (penulis) — satu transaksi:
  `novels.cover_url` jadi URL kiriman, escrow cair ke ilustrator
  dikurangi fee platform 30% (fee masuk user sistem platform),
  kontrak `completed`.
  `POST /cover-contracts/{id}/cancel` (salah satu pihak, sebelum
  kiriman diterima) → escrow refund penuh ke penulis.
- Di `GET /me/earnings/breakdown`, `escrow_release` dari kontrak
  sampul terklasifikasi `by_role.illustrator` (bukan translator).

**Jujur soal scope sampul:** hanya skema **direct + escrow**. Tidak
ada bagi hasil untuk sampul — sampul tidak menghasilkan pendapatan
per-unlock yang bisa dibagi — dan tidak ada varian skema lain selain
ilustrator menawar harga totalnya terhadap budget penulis.

## Search card (2026-12-13)

Top bar sekarang hanya ikon kaca pembesar (atau Ctrl/Cmd+K). Klik
membuka panel pencarian: kartu di tengah layar (desktop) / sheet
layar penuh (HP). Saat query kosong panel menampilkan **Riwayat
Pencarian** (localStorage per perangkat, maks 8, bisa dihapus),
**Paling Sering Dicari**, **Rekomendasi** novel populer, dan genre
populer. Mengetik mengganti isi panel dengan hasil live; Enter
membuka grid hasil di beranda (`/?q=...`, bisa digabung filter
klasifikasi).

- `POST /api/v1/search/log` `{query}` — mencatat pencarian yang
  disubmit (Enter, klik riwayat/populer, atau membuka hasil).
  Tanpa login boleh; kalau login, barisnya teratribusi ke user.
  Query dinormalisasi (trim, huruf kecil, spasi diringkas), maks
  80 karakter, rate limit per IP.
- `GET /api/v1/search/popular?limit=` — istilah paling sering
  dicari 30 hari terakhir. Migrasi `000010` men-seed beberapa
  istilah awal (`is_seed=true`) supaya seksi tidak kosong di
  database baru; seed menua keluar jendela 30 hari dengan sendirinya.

**Privasi:** tabel `search_queries` hanya menyimpan teks query
ternormalisasi, user id opsional (NULL untuk anonim), dan timestamp.
Tidak ada IP address, user agent, atau hasil yang diklik. Riwayat
pencarian pribadi tidak pernah dikirim ke server sebagai daftar —
hanya query yang disubmit yang tercatat, untuk agregasi populer.

## Komentar bab & paragraf + upload cover (2026-12-13)

- **Drop cap dihapus**: huruf pertama bab tidak lagi dihias; teks
  dirender persis format penulisnya.
- **Komentar per bab dan per paragraf** (migrasi `000011_comments`):
  `GET/POST /api/v1/chapters/{id}/comments` (tanpa query = komentar
  level bab + `paragraph_counts`; `?paragraph=N` = komentar paragraf
  itu), `DELETE /api/v1/chapters/{id}/comments/{commentId}` (pemilik
  atau staff). Indeks paragraf = urutan paragraf yang dirender
  reader. Bab terkunci: komentar hanya untuk yang boleh membaca
  babnya (403, tanpa data), jadi tidak ada kebocoran isi. Di reader,
  hover/klik paragraf memunculkan ikon komentar (+ badge jumlah),
  klik ikon membuka popup card berisi kutipan paragraf, daftar
  komentar, dan composer; komentar bab ada di akhir bab.
- **Upload cover manual** di studio penulis: penulis yang sudah punya
  cover bisa upload sendiri (klik/drag-drop, preview, ganti/hapus;
  JPG/PNG/WebP maks 5MB, rasio 3:4 disarankan). Endpoint
  `POST /api/v1/author/cover-upload` (upload-lalu-attach untuk form
  buat novel), `POST/DELETE /api/v1/author/novels/{slug}/cover`
  (manager, cek kepemilikan). File disimpan di disk
  `<UPLOAD_DIR>/covers/` (default `uploads/`, gitignored) dengan nama
  acak, tipe divalidasi dari isi file (sniffing), disajikan di
  `/uploads/covers/<nama>`. Di deployment full-VPS folder ini volume
  `uploads-data` supaya awet; pindah ke object storage (R2) nanti.
  Di bawah widget ada link **"Belum punya cover?"** ke marketplace
  ilustrator (form Pesan Cover, novel terisi otomatis di manager).
