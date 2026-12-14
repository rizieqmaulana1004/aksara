// Command seedaudit creates/refreshes one clearly-labeled audit
// account for every Novelovia role and capability, plus minimal
// supporting data (profiles, coin balance via the ledger, one audit
// novel with free + locked chapters, open marketplace/cover/audiobook
// jobs), so a full role-by-role audit can log in as anyone.
//
// Accounts (all @novelovia.test, display names prefixed "Audit"):
//
//	audit.superadmin@novelovia.test  role super_admin
//	audit.admin@novelovia.test       role admin
//	audit.author@novelovia.test      role author
//	audit.translator@novelovia.test  capability translator (+ worker profile)
//	audit.editor@novelovia.test      capability editor (+ worker profile)
//	audit.illustrator@novelovia.test capability illustrator (+ profile)
//	audit.voice@novelovia.test       capability voice_over (+ profile)
//	audit.partner@novelovia.test     capability partner
//	audit.reader@novelovia.test      role reader
//
// Safety rails (all required, fail closed): APP_ENV explicitly
// dev/development/local/test, DATABASE_URL host localhost/127.0.0.1/::1,
// and AUDIT_SEED_PASSWORD set (>= 12 chars). The password is never
// hardcoded, committed, or printed; it is bcrypt-hashed exactly like
// registration (cost 12). These are superadmin credentials — this
// command must never be able to point at a remote/production database.
//
// Idempotent: rerunning refreshes password/role/capabilities/profiles
// in place and never duplicates accounts, the novel, chapters, or
// jobs. Coin grants go through the ledger with fixed idempotency
// keys, so a rerun does not mint coins twice. Rows are marked
// is_dev_seed=true; note `seeddev -clean` therefore also removes
// them (rerun seedaudit to restore). An existing row with an audit
// email/slug that is NOT marked is_dev_seed aborts the whole run —
// real accounts are never overwritten.
//
// Usage:
//
//	APP_ENV=dev AUDIT_SEED_PASSWORD='<pilih sendiri>' go run ./cmd/seedaudit
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"golang.org/x/crypto/bcrypt"

	"novelovia/backend/internal/coins"
	"novelovia/backend/internal/config"
)

const (
	auditDomain  = "@novelovia.test"
	auditSlug    = "audit-novel"
	bcryptCost   = 12 // same as internal/app registration
	minPassword  = 12
	maxPasswordB = 72 // bcrypt input ceiling
)

type auditAccount struct {
	key         string // email local part after "audit."
	displayName string
	role        string
	capability  string // "" when none
	coins       int64
}

var accounts = []auditAccount{
	{"superadmin", "Audit Super Admin", "super_admin", "", 1000},
	{"admin", "Audit Admin", "admin", "", 1000},
	{"author", "Audit Author", "author", "", 1000},
	{"translator", "Audit Translator", "reader", "translator", 500},
	{"editor", "Audit Editor", "reader", "editor", 500},
	{"illustrator", "Audit Illustrator", "reader", "illustrator", 500},
	{"voice", "Audit Voice Over", "reader", "voice_over", 500},
	{"partner", "Audit Partner", "reader", "partner", 500},
	{"reader", "Audit Reader", "reader", "", 1000},
}

func (a auditAccount) email() string { return "audit." + a.key + auditDomain }

func main() {
	if err := run(); err != nil {
		log.Fatalf("seedaudit: %v", err)
	}
}

// guardError is the hard safety guard, kept pure for tests. All three
// conditions are required; anything ambiguous refuses.
func guardError(appEnv, databaseURL, password string) error {
	switch strings.ToLower(strings.TrimSpace(appEnv)) {
	case "dev", "development", "local", "test":
	default:
		return fmt.Errorf("refusing to run: APP_ENV must be explicitly dev/development/local/test (got %q); audit accounts include super_admin and must never touch a real database", appEnv)
	}
	if err := localDatabaseError(databaseURL); err != nil {
		return err
	}
	return passwordError(password)
}

// localDatabaseError accepts only a URL-form DATABASE_URL whose host
// is loopback. Keyword DSNs and unparseable values refuse: when in
// doubt, do not create a superadmin.
func localDatabaseError(databaseURL string) error {
	u, err := url.Parse(strings.TrimSpace(databaseURL))
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") {
		return fmt.Errorf("refusing to run: DATABASE_URL must be a postgres:// URL pointing at localhost")
	}
	switch strings.ToLower(u.Hostname()) {
	case "localhost", "127.0.0.1", "::1":
		return nil
	}
	return fmt.Errorf("refusing to run: DATABASE_URL host %q is not localhost; audit accounts include super_admin and must never be created on a remote database", u.Hostname())
}

func passwordError(password string) error {
	if password == "" {
		return fmt.Errorf("refusing to run: set AUDIT_SEED_PASSWORD (min %d characters); it is never hardcoded or printed", minPassword)
	}
	if utf8.RuneCountInString(password) < minPassword {
		return fmt.Errorf("refusing to run: AUDIT_SEED_PASSWORD must be at least %d characters", minPassword)
	}
	if len(password) > maxPasswordB {
		return fmt.Errorf("refusing to run: AUDIT_SEED_PASSWORD must be at most %d bytes (bcrypt limit)", maxPasswordB)
	}
	// Reject single-character repeats ("aaaaaaaaaaaa") and the
	// obvious dictionary choices for a superadmin password.
	trimmed := strings.TrimSpace(password)
	allSame := true
	for _, r := range trimmed {
		if r != rune(trimmed[0]) {
			allSame = false
			break
		}
	}
	if allSame {
		return fmt.Errorf("refusing to run: AUDIT_SEED_PASSWORD is too weak (repeated character)")
	}
	switch strings.ToLower(trimmed) {
	case "password1234", "novelovia123", "audit1234567", "admin1234567":
		return fmt.Errorf("refusing to run: AUDIT_SEED_PASSWORD is too weak (common password)")
	}
	return nil
}

func run() error {
	if err := config.LoadDotEnv(); err != nil {
		return err
	}
	databaseURL, err := config.DatabaseURL()
	if err != nil {
		return err
	}
	password := os.Getenv("AUDIT_SEED_PASSWORD")
	if err := guardError(os.Getenv("APP_ENV"), databaseURL, password); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcryptCost)
	if err != nil {
		return fmt.Errorf("hash password: %w", err)
	}

	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	ids, err := seed(ctx, pool, string(hash))
	if err != nil {
		return err
	}

	// Coin balances through the ledger only (adjustment kind, fixed
	// idempotency keys: a rerun is a replay, never a second mint).
	sqlDB := stdlib.OpenDBFromPool(pool)
	defer sqlDB.Close()
	for _, account := range accounts {
		_, granted, err := coins.GrantCoins(ctx, sqlDB, coins.Grant{
			UserID:         ids[account.key],
			Amount:         account.coins,
			Kind:           coins.KindAdjustment,
			IdempotencyKey: "audit-seed:" + account.email() + ":v1",
			RefType:        "audit_seed",
			RefID:          account.key,
			Metadata:       `{"source":"seedaudit"}`,
		})
		if err != nil {
			return fmt.Errorf("grant coins %s: %w", account.email(), err)
		}
		_ = granted
	}

	fmt.Println("seedaudit: audit accounts ready (password = AUDIT_SEED_PASSWORD, not printed):")
	for _, account := range accounts {
		label := account.role
		if account.capability != "" {
			label += " + " + account.capability
		}
		fmt.Printf("  %-36s %s\n", account.email(), label)
	}
	fmt.Printf("seedaudit: novel /novel/%s (bab 1-2 gratis, bab 3 terkunci 10 koin) + job terbuka translator/cover/audiobook\n", auditSlug)
	fmt.Println("seedaudit: rerun aman (idempoten); seeddev -clean ikut menghapus akun audit ini")
	return nil
}

// seed upserts accounts, capabilities, profiles, the audit novel and
// open jobs in one transaction. Returns account key -> user id.
func seed(ctx context.Context, pool *pgxpool.Pool, passwordHash string) (map[string]string, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	ids := map[string]string{}
	for _, account := range accounts {
		var id string
		// Collision guard, same pattern as seeddev: an existing row
		// with this email that seedaudit did not create is never
		// touched (no password/role overwrite); abort instead.
		err := tx.QueryRow(ctx, `
			INSERT INTO users (display_name, email, password_hash, role,
				preferred_language, is_dev_seed, email_verified_at)
			VALUES ($1, $2, $3, $4, 'id', true, now())
			ON CONFLICT (email) DO UPDATE SET
				display_name = EXCLUDED.display_name,
				password_hash = EXCLUDED.password_hash,
				role = EXCLUDED.role,
				email_verified_at = COALESCE(users.email_verified_at, now()),
				suspended_at = NULL,
				updated_at = now()
			WHERE users.is_dev_seed
			RETURNING id::text`,
			account.displayName, account.email(), passwordHash, account.role).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%s already exists and is not a dev-seed row; aborting without changes", account.email())
		}
		if err != nil {
			return nil, fmt.Errorf("account %s: %w", account.email(), err)
		}
		ids[account.key] = id

		if account.capability != "" {
			if _, err := tx.Exec(ctx, `
				INSERT INTO user_capabilities (user_id, capability, bio)
				VALUES ($1, $2, $3)
				ON CONFLICT (user_id, capability)
				DO UPDATE SET bio = EXCLUDED.bio`,
				id, account.capability,
				"Akun audit Novelovia ("+account.capability+"). Bukan kreator asli."); err != nil {
				return nil, fmt.Errorf("capability %s: %w", account.email(), err)
			}
		}
	}

	if err := seedProfiles(ctx, tx, ids); err != nil {
		return nil, err
	}
	novelID, err := seedNovel(ctx, tx, ids["author"])
	if err != nil {
		return nil, err
	}
	if err := seedJobs(ctx, tx, ids["author"], novelID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return ids, nil
}

func seedProfiles(ctx context.Context, tx pgx.Tx, ids map[string]string) error {
	// Editor/translator worker profiles (000032).
	for _, capability := range []string{"editor", "translator"} {
		if _, err := tx.Exec(ctx, `
			INSERT INTO worker_profiles (user_id, capability, headline,
				specialties, languages, rate_note, accepting_jobs,
				turnaround_days, samples)
			VALUES ($1, $2, $3, $4, 'id,en', 'Tarif audit', true, 7, '[]')
			ON CONFLICT (user_id, capability) DO UPDATE SET
				headline = EXCLUDED.headline,
				specialties = EXCLUDED.specialties,
				languages = EXCLUDED.languages,
				rate_note = EXCLUDED.rate_note,
				accepting_jobs = true,
				turnaround_days = EXCLUDED.turnaround_days,
				updated_at = now()`,
			ids[capability], capability,
			"Audit "+capability+" Novelovia",
			"audit, romansa, fantasi"); err != nil {
			return fmt.Errorf("worker profile %s: %w", capability, err)
		}
	}
	// Voice profile (000007 + 000036 structured fields).
	if _, err := tx.Exec(ctx, `
		INSERT INTO voice_profiles (user_id, languages, sample_note, bio,
			vocal_range, accent, equipment, rate_note, accepting_jobs,
			turnaround_days)
		VALUES ($1, ARRAY['id','en'], 'Contoh suara audit (belum diunggah).',
			'Akun audit voice over Novelovia.', 'alto', 'Jakarta',
			'Mikrofon kondenser (audit)', 'Tarif audit', true, 7)
		ON CONFLICT (user_id) DO UPDATE SET
			languages = EXCLUDED.languages,
			sample_note = EXCLUDED.sample_note,
			bio = EXCLUDED.bio,
			vocal_range = EXCLUDED.vocal_range,
			accent = EXCLUDED.accent,
			equipment = EXCLUDED.equipment,
			rate_note = EXCLUDED.rate_note,
			accepting_jobs = true,
			turnaround_days = EXCLUDED.turnaround_days,
			updated_at = now()`, ids["voice"]); err != nil {
		return fmt.Errorf("voice profile: %w", err)
	}
	// Illustrator profile (000008 + 000036 structured fields).
	if _, err := tx.Exec(ctx, `
		INSERT INTO illustrator_profiles (user_id, portfolio_urls, styles,
			bio, rate_note, accepting_jobs, turnaround_days)
		VALUES ($1, '{}', ARRAY['audit','flat ice blue'],
			'Akun audit ilustrator Novelovia.', 'Tarif audit', true, 7)
		ON CONFLICT (user_id) DO UPDATE SET
			styles = EXCLUDED.styles,
			bio = EXCLUDED.bio,
			rate_note = EXCLUDED.rate_note,
			accepting_jobs = true,
			turnaround_days = EXCLUDED.turnaround_days,
			updated_at = now()`, ids["illustrator"]); err != nil {
		return fmt.Errorf("illustrator profile: %w", err)
	}
	return nil
}

func seedNovel(ctx context.Context, tx pgx.Tx, authorID string) (string, error) {
	var novelID string
	err := tx.QueryRow(ctx, `
		INSERT INTO novels (slug, title, author_id, genre, language, country,
			synopsis, status, is_dev_seed, is_public)
		VALUES ($1, 'Novel Audit Novelovia', $2, 'romance', 'id', 'ID',
			'Novel khusus audit semua role. Bab 1-2 gratis, bab 3 terkunci untuk menguji paywall dan unlock.',
			'ongoing', true, true)
		ON CONFLICT (slug) DO UPDATE SET
			title = EXCLUDED.title, author_id = EXCLUDED.author_id,
			synopsis = EXCLUDED.synopsis, is_public = true,
			updated_at = now()
		WHERE novels.is_dev_seed
		RETURNING id::text`, auditSlug, authorID).Scan(&novelID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("novel slug %s already exists and is not a dev-seed row; aborting without changes", auditSlug)
	}
	if err != nil {
		return "", fmt.Errorf("audit novel: %w", err)
	}

	chapters := []struct {
		number int
		title  string
		body   string
		locked bool
		cost   int
	}{
		{1, "Bab Audit Satu",
			"Ini bab gratis pertama novel audit. Semua role boleh membacanya setelah login.\n\nParagraf kedua untuk menguji reader, komentar, dan progres baca.", false, 0},
		{2, "Bab Audit Dua",
			"Ini bab gratis kedua novel audit. Bab berikutnya terkunci.\n\nGunakan akun pembaca audit untuk menguji transisi paywall.", false, 0},
		{3, "Bab Audit Terkunci",
			"Ini isi bab terkunci novel audit. Teks ini tidak boleh terkirim ke pembaca sebelum unlock.", true, 10},
	}
	for _, chapter := range chapters {
		if _, err := tx.Exec(ctx, `
			INSERT INTO chapters (novel_id, number, title, body, is_locked,
				unlock_cost_coins, is_published, published_at, word_count)
			VALUES ($1, $2, $3, $4, $5, $6, true, now(), $7)
			ON CONFLICT (novel_id, number) DO UPDATE SET
				title = EXCLUDED.title, body = EXCLUDED.body,
				is_locked = EXCLUDED.is_locked,
				unlock_cost_coins = EXCLUDED.unlock_cost_coins,
				is_published = true,
				published_at = COALESCE(chapters.published_at, now()),
				word_count = EXCLUDED.word_count,
				updated_at = now()`,
			novelID, chapter.number, chapter.title, chapter.body,
			chapter.locked, chapter.cost,
			len(strings.Fields(chapter.body))); err != nil {
			return "", fmt.Errorf("audit chapter %d: %w", chapter.number, err)
		}
	}
	return novelID, nil
}

// seedJobs inserts one open job per marketplace surface if absent.
// Identity is (writer, novel, marker text) so reruns never duplicate.
func seedJobs(ctx context.Context, tx pgx.Tx, authorID, novelID string) error {
	jobs := []struct {
		name  string
		query string
		args  []any
	}{
		{"translation job", `
			INSERT INTO marketplace_jobs (writer_id, novel_id, type, scheme,
				source_language, target_language, price_per_1000_words,
				chapters_count, description, status)
			SELECT $1, $2, 'translation', 'direct', 'id', 'en', 50, 3,
				'[AUDIT] Job terjemahan terbuka untuk audit marketplace.', 'open'
			WHERE NOT EXISTS (
				SELECT 1 FROM marketplace_jobs
				 WHERE writer_id = $1 AND novel_id = $2
				   AND description LIKE '[AUDIT]%')`,
			[]any{authorID, novelID}},
		{"cover job", `
			INSERT INTO cover_jobs (writer_id, novel_id, brief, style_notes,
				budget_coins, status)
			SELECT $1, $2, '[AUDIT] Brief cover terbuka untuk audit ilustrator.',
				'Flat ice blue, tipografis.', 500, 'open'
			WHERE NOT EXISTS (
				SELECT 1 FROM cover_jobs
				 WHERE writer_id = $1 AND novel_id = $2
				   AND brief LIKE '[AUDIT]%')`,
			[]any{authorID, novelID}},
		{"audiobook job", `
			INSERT INTO audiobook_jobs (writer_id, novel_id, scheme,
				price_coins, chapters_count, language, description, status)
			SELECT $1, $2, 'direct', 900, 3, 'id',
				'[AUDIT] Job audiobook terbuka untuk audit voice over.', 'open'
			WHERE NOT EXISTS (
				SELECT 1 FROM audiobook_jobs
				 WHERE writer_id = $1 AND novel_id = $2
				   AND description LIKE '[AUDIT]%')`,
			[]any{authorID, novelID}},
	}
	for _, job := range jobs {
		if _, err := tx.Exec(ctx, job.query, job.args...); err != nil {
			return fmt.Errorf("%s: %w", job.name, err)
		}
	}
	return nil
}
