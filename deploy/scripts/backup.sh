#!/usr/bin/env bash
# Novelovia daily database backup.
# Dumps Postgres from the running compose stack, gzips it, keeps 14 days.
#
# Install on the VPS (from repo root):
#   chmod +x deploy/scripts/backup.sh
#   crontab -e   ->   15 3 * * * /root/novelovia/deploy/scripts/backup.sh >> /var/log/novelovia-backup.log 2>&1
#
# IMPORTANT: a backup that only lives on the same VPS dies with the VPS.
# Copy BACKUP_DIR offsite regularly (Hetzner Storage Box, Cloudflare R2,
# Backblaze B2 — see DEPLOY.md). Uncomment the rclone line once configured.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$REPO_DIR/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/novelovia-$STAMP.sql.gz"

mkdir -p "$BACKUP_DIR"
cd "$REPO_DIR"

# Read POSTGRES_USER / POSTGRES_DB from deploy/.env if present.
if [ -f deploy/.env ]; then
  # shellcheck disable=SC1091
  set -a; . deploy/.env; set +a
fi

docker compose --env-file deploy/.env -f deploy/docker-compose.prod.yml \
  exec -T postgres pg_dump -U "${POSTGRES_USER:-novelovia}" "${POSTGRES_DB:-novelovia}" \
  | gzip > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"

# Rotate: delete backups older than KEEP_DAYS.
find "$BACKUP_DIR" -name 'novelovia-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date -Is) backup ok: $OUT ($(du -h "$OUT" | cut -f1))"

# Offsite copy (configure rclone first, then uncomment):
# rclone copy "$OUT" remote:novelovia-backups/
