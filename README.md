# Aksara — Fase 1 (inti baca/tulis)

Aksara adalah platform novel berseri **internasional** yang dirancang sebagai
ekosistem penerbitan: pembaca, penulis, penerjemah, editor, penerbit,
animator/short drama, dan narator audiobook bertemu dan bertransaksi di
dalam satu platform (visi lengkap: `../aksara-vision.md`).

Repo ini adalah **Fase 1**: inti baca/tulis yang aman dan teruji —
auth, novel & bab multi-bahasa, dan sistem koin anti-farming. Marketplace
penerjemah/editor, lisensi fanfic, dan jembatan penerbit/adaptasi adalah
fase berikutnya.

Prioritas yang dipegang sejak awal: **robustness di atas kesederhanaan**,
anti-scrape, anti-nuyul koin, dan tidak pernah percaya frontend.

## Struktur

```
aksara/
├── backend/                 Go (chi/v5) + PostgreSQL 16 API, :8080
│   ├── cmd/api/             server HTTP
│   ├── cmd/migrate/         migrasi: up | down | status
│   ├── migrations/          000001_init, 000002_seed, 000003_coin (+down)
│   └── internal/
│       ├── app/             auth, novel/bab, middleware, tes integrasi
│       ├── coins/           ledger koin + handler (reuse paket teruji)
│       ├── config/          konfigurasi env (fail-fast)
│       └── migrate/         runner migrasi (advisory lock + transaksi)
├── frontend/                Next.js (TypeScript strict + Tailwind), :3000
│   ├── app/                 /, /novel/[slug], reader, /login, /register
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
  endpoint admin, endpoint pustaka/reading-progress (tabelnya sudah
  ada), halaman studio penulis di frontend (endpoint author sudah ada),
  pencarian UI, profil, riwayat ledger di UI.
- Flow reader di browser sungguhan (klik, scroll, toggle bahasa) belum
  dites visual; yang terverifikasi adalah build, SSR, dan API live.
- Keputusan terbuka Maulana: sumber koin final, harga unlock final,
  provider pembayaran. Default sementara dipakai di konstanta.
