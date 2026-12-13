# Deploy Novelovia — full VPS (satu server isi semuanya)

Paket ini menjalankan seluruh Novelovia di satu VPS: frontend Next.js,
backend Go, PostgreSQL, Redis, dan Caddy sebagai reverse proxy dengan
HTTPS otomatis. Database dan Redis **tidak** dibuka ke internet — hanya
Caddy (port 80/443) yang menghadap keluar.

```
internet ──▶ Caddy ──┬─ novelovia.com      ──▶ frontend :3000
                     └─ api.novelovia.com  ──▶ backend  :8080
backend ──▶ postgres :5432 + redis :6379 (jaringan internal Docker saja)
```

## 0. Yang harus dibeli/disiapkan dulu (akun & pembayaran atas namamu)

1. **Domain `novelovia.com`** — Porkbun / Cloudflare Registrar (harga modal).
   Saat terakhir dicek (13 Des 2026) masih belum terdaftar di harga standar,
   tapi itu bisa berubah kapan saja — amankan ini duluan.
2. **VPS Hetzner Singapore** — mulai 2 vCPU / 4 GB cukup, 4 vCPU / 8 GB
   lebih tenang buat launch. OS: Ubuntu 24.04. Catatan: akun baru dari
   Indonesia kadang diminta verifikasi identitas, prosesnya bisa 1–2 hari.

## 1. DNS

Di panel registrar, arahkan ke IP VPS:

| Tipe | Nama | Nilai |
|---|---|---|
| A | `@` | IP VPS |
| A | `www` | IP VPS |
| A | `api` | IP VPS |

## 2. Siapkan VPS

```bash
ssh root@IP_VPS

# Docker + compose plugin (script resmi)
curl -fsSL https://get.docker.com | sh

# Firewall: hanya SSH + web
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw allow 443/udp
ufw --force enable
```

Sangat disarankan: login SSH pakai key (bukan password), lalu matikan
password login di `/etc/ssh/sshd_config` (`PasswordAuthentication no`).

## 3. Ambil kode & isi rahasia

```bash
git clone https://github.com/rizieqmaulana1004/aksara.git novelovia
cd novelovia

cp deploy/.env.example deploy/.env
# generate rahasia:
openssl rand -hex 24   # -> POSTGRES_PASSWORD
openssl rand -hex 32   # -> JWT_SECRET
nano deploy/.env       # isi DOMAIN, POSTGRES_PASSWORD, JWT_SECRET
chmod 600 deploy/.env
```

## 4. Jalanin

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.prod.yml up -d --build
```

Backend menjalankan migrasi otomatis saat start (`AUTO_MIGRATE=true`),
termasuk seed awal. Caddy mengambil sertifikat HTTPS sendiri begitu DNS
sudah mengarah ke VPS.

Cek:

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.prod.yml ps
curl https://api.novelovia.com/health
# buka https://novelovia.com di browser
```

## 5. Backup harian (wajib, bukan opsional)

```bash
chmod +x deploy/scripts/backup.sh
crontab -e
# tambahkan baris ini (backup tiap 03:15):
15 3 * * * /root/novelovia/deploy/scripts/backup.sh >> /var/log/novelovia-backup.log 2>&1
```

Backup tersimpan di `backups/` dan dirotasi 14 hari. **Backup di VPS yang
sama tidak cukup** — kalau VPS mati, backup ikut mati. Salin keluar secara
berkala: Hetzner Storage Box, Cloudflare R2, atau Backblaze B2 (script
sudah ada contoh baris `rclone`, tinggal di-uncomment setelah rclone
dikonfigurasi).

Restore:

```bash
gunzip -c backups/novelovia-YYYYMMDD-HHMMSS.sql.gz | \
  docker compose --env-file deploy/.env -f deploy/docker-compose.prod.yml \
  exec -T postgres psql -U novelovia novelovia
```

## 6. Data dari Supabase (opsional)

Dua pilihan:

- **Mulai bersih** — seed bawaan migrasi sudah cukup buat launch awal;
  akun/data uji di Supabase ditinggal.
  Data dev (`cmd/seeddev`, slug `dev-…`) jangan pernah dijalankan di
  VPS produksi — perintahnya sendiri menolak saat `APP_ENV=production`.
- **Pindah utuh** — dump dari Supabase lalu restore ke Postgres VPS:
  `pg_dump "postgresql://...supabase..." | gzip > supabase.sql.gz`,
  lalu restore seperti langkah 5. Lakukan sebelum backend pertama kali
  jalan (atau kosongkan dulu databasenya), supaya tidak bentrok dengan
  hasil migrasi+seed otomatis.

## 7. Update versi baru

```bash
cd novelovia && git pull
docker compose --env-file deploy/.env -f deploy/docker-compose.prod.yml up -d --build
```

Migrasi baru jalan otomatis saat backend restart.

## Catatan jujur / batas paket ini

- Paket ini **belum dites jalan di Docker beneran** dari sisi Anya
  (lingkungan kerja Anya tidak punya Docker) — file compose/Dockerfile
  sudah divalidasi sintaksnya, tapi build pertama di VPS adalah tes
  sebenarnya. Kalau ada error, kirim log-nya, dibenerin.
- Cover novel masih nempel di bundle frontend (~800 kB). Nanti pindah ke
  Cloudflare R2; disk VPS cukup buat tahap awal.
- Token login masih di localStorage (catatan hardening di
  `frontend/lib/api.ts`) — sebelum launch publik serius, pindahkan ke
  httpOnly cookie.
- Satu VPS = satu titik gagal. Mitigasinya backup harian keluar VPS.
  Media (cover/audio/video) pindah ke R2 saat mulai ramai; database
  dipisah hanya kalau memang perlu.
