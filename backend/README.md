# Novelovia Backend — Fase 1 + Fase 2

Go (chi/v5) + PostgreSQL 16 API for the Novelovia international serial-novel
platform. Priorities: robustness, anti-scrape, anti-coin-farming.

## Run locally

```bash
# 1. Database (from repo root): PostgreSQL 16 + Redis, local-only defaults
docker compose up -d

# 2. Configure
cp backend/.env.example backend/.env   # then set a real JWT_SECRET (>= 32 chars)
cd backend
set -a; source .env; set +a

# 3. Migrate + seed (7 authors / 7 novels / 21 chapters, chapter 3 locked)
go run ./cmd/migrate up        # or: up | down | status

# 4. Serve on :8080 (set AUTO_MIGRATE=true to migrate on boot instead)
go run ./cmd/api
```

Environment: `DATABASE_URL` and `JWT_SECRET` (≥32 chars) are required and
fail fast; `PORT` (default 8080), `CORS_ALLOWED_ORIGINS` (comma-separated
exact origins, default `http://localhost:3000`), `AUTO_MIGRATE`
(true/false). See `.env.example` (placeholders only).

Migrations live in `migrations/` (`000001_init` … `000004_marketplace`,
each with a `.down.sql`) and are embedded in the binary;
applied versions are tracked in `schema_migrations`, each migration runs
in its own transaction under an advisory lock. `cmd/migrate down` rolls
back one migration. The seed is idempotent.

Dev-only volume data (60 generated original novels, ~800 chapters) for
debugging grids/search/filters/reader: `SEED_DEV=true go run
./cmd/seeddev`, remove with `-clean`. Refuses to run without
`SEED_DEV=true` or when `APP_ENV=production`; dev rows are marked
(slug `dev-…`, authors `@dev.novelovia.local`). Never launch content.

## API (snake_case JSON, errors are `{"error": "<code>"}`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health` | – | `{status:"ok"}` |
| POST | `/api/v1/auth/register` | – | role `reader`/`author` only; admin is never self-assignable |
| POST | `/api/v1/auth/login` | – | generic `invalid_credentials` |
| POST | `/api/v1/auth/refresh` | – | rotates; reuse of a rotated token revokes the family |
| POST | `/api/v1/auth/logout` | – | 204, idempotent |
| GET | `/api/v1/me` | Bearer | |
| GET | `/api/v1/novels?language=&genre=&sort=popular\|updated&q=&limit=&offset=` | – | latest chapter = highest published number + real title |
| GET | `/api/v1/novels/{slug}` | – | |
| GET | `/api/v1/novels/{slug}/chapters` | – | published metadata only, no bodies |
| GET | `/api/v1/novels/{slug}/chapters/{number}` | Bearer | paragraph `chunks`, `Cache-Control: no-store`; locked+not unlocked → 403 `chapter_locked` with zero content |
| POST | `/api/v1/author/novels` | author/admin | author = token user; slug auto-generated if omitted |
| POST | `/api/v1/author/novels/{slug}/chapters` | author/admin (own novel) | `is_published` defaults to **false** (draft); unlock price is server-side (10) |
| POST | `/api/v1/coins/check-in` | Bearer | +10/day (WIB), idempotent |
| GET | `/api/v1/me/coins` | Bearer | balance + own ledger |
| POST | `/api/v1/reading/heartbeat` | Bearer | access-checked; ≥25s gap, monotonic scroll |
| POST | `/api/v1/reading/complete` | Bearer | access-checked; reward +5, cap 50/day |
| POST | `/api/v1/chapters/{id}/unlock` | Bearer | −10; entitlement + spend atomic; free/already-unlocked = no charge |

Genres are international canonical slugs: `romance|mystery|historical|
contemporary|fantasy|science-fiction|thriller|horror|comedy|drama`.
Novel `language` is a lowercase language tag (`id`, `en`, `ja`, …);
`preferred_language` at register is `id` or `en`.

## Security notes

- **Coins:** no endpoint accepts a client-supplied amount (strict JSON,
  unknown fields rejected). Balance is derived from the `coin_ledger`;
  every movement is one transaction with an idempotency key and a locked
  balance row (`internal/coins`, reused from the tested aksara-coin pack).
  Unlock inserts the `chapter_unlocks` entitlement in the same transaction
  as the spend. Heartbeat/complete verify chapter access before creating
  or crediting a reading session.
- **Auth:** bcrypt (cost 12); JWT HS256 access tokens (15 min, alg pinned,
  exp/iss verified); refresh tokens are opaque, stored only as SHA-256
  hashes, rotated on every use, with family-wide revocation on reuse.
- **Anti-scrape:** chapter bodies are served only to authenticated users
  as paragraph chunks (no single full-body field), `no-store`, locked
  chapters leak nothing, catalogue endpoints return metadata only.
- **Rate limiting** is in-memory fixed-window (per-IP on auth, per-user on
  coin/author routes, per-user+IP on chapter content). Fase 1 single
  instance only: counters reset on restart and multiply per replica —
  move to Redis (already in `docker-compose.yml`) before scaling out.
  `X-Forwarded-For` is not trusted; keys use the TCP peer IP.
- Strict CORS allowlist, security headers, body size limits, request
  timeouts, generic error messages (DB errors are logged, never returned).

## Tests

Integration tests need a real PostgreSQL and are gated on
`TEST_DATABASE_URL` (they skip with a clear message without it; the app
package uses its own schema so packages can run in parallel on one DB):

```bash
TEST_DATABASE_URL='postgres://novelovia:aksara-local-dev-only@localhost:5432/aksara_test?sslmode=disable' \
  go test -race -count=1 ./...
```

Note: the app package takes ~1 minute under `-race` because bcrypt cost 12
is slow under the race detector. That is a test-only cost; production
hashing is ~250 ms.

## Not in Fase 1

Payment webhook / coin purchase (provider undecided), admin endpoints,
library/reading-progress endpoints (tables exist), translator/editor
marketplace, fanfic licensing, publisher/adaptation bridges (later phases).

## Fase 2 marketplace

Translator + editor marketplace in `internal/app/marketplace.go`
(jobs, bids, contracts, escrow milestones, retainers, ratings,
earnings) with multi-party unlock revenue splits in
`internal/coins/split.go`. Canonical 8-role model: reader, author,
editor, translator, voice_over, partner, admin, super_admin — see the
root README for the full description, assumptions (30% platform fee
constant, coins-only payments), and endpoint list.
