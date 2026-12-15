// Command seedcatalog fills the launch catalog with public-domain
// classics and can remove the old fictional/dev seed novels.
//
// Catalog: 36 public-domain novels (authors died 70+ years ago; texts
// are the original English Project Gutenberg editions, first 20 chapters
// each, embedded one file per book in catalog/ — a single catalog
// file was 12MB, too large to push). Covers are original typographic SVG
// art in covers/ (flat ice blue/graphite), stored as small data URIs in
// cover_url. Chapters are free (public domain is never paywalled) and
// stats start at honest zero.
//
// Usage:
//
//	go run ./cmd/seedcatalog            # insert/refresh PD catalog (idempotent)
//	SEED_CATALOG_REPLACE=true go run ./cmd/seedcatalog -replace
//	                                    # ALSO delete dev seed + 7 fictional seed novels
//
// The destructive -replace path is gated by SEED_CATALOG_REPLACE=true
// and is conjunctively scoped: dev rows only via is_dev_seed, the 7
// fictional novels only when slug AND seed author email AND
// password_hash IS NULL all match. Real user novels/accounts are never
// touched; a slug collision with a non-catalog row aborts everything.
package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"novelovia/backend/internal/config"
)

//go:embed catalog/*.json covers/*.svg
var assets embed.FS

// loadCatalog reads the per-book files in catalog/ in filename order
// (NN-<slug>.json), preserving the original catalog order.
func loadCatalog() ([]book, error) {
	entries, err := assets.ReadDir("catalog")
	if err != nil {
		return nil, err
	}
	books := make([]book, 0, len(entries))
	for _, e := range entries {
		raw, err := assets.ReadFile("catalog/" + e.Name())
		if err != nil {
			return nil, err
		}
		var b book
		if err := json.Unmarshal(raw, &b); err != nil {
			return nil, fmt.Errorf("catalog/%s: %w", e.Name(), err)
		}
		books = append(books, b)
	}
	return books, nil
}

const authorDomain = "@publicdomain.novelovia.local"

var fictionalSeed = map[string]string{ // slug -> seed author email
	"senja-di-pelabuhan-sunda":  "ratna.kumala@novelovia.dev",
	"surat-untuk-nirmala":       "sekar.larasati@novelovia.dev",
	"arsitek-hujan":             "bagus.pratomo@novelovia.dev",
	"menara-kertas":             "hendra.wijaya@novelovia.dev",
	"gema-lembah-anai":          "tariq.alamsyah@novelovia.dev",
	"peron-terakhir-pukul-enam": "nadia.kartika@novelovia.dev",
	"tinta-di-tengah-malam":     "dimas.baskoro@novelovia.dev",
}

type book struct {
	Slug        string   `json:"slug"`
	Title       string   `json:"title"`
	Author      string   `json:"author"`
	Year        int      `json:"year"`
	GutenbergID int      `json:"gutenberg_id"`
	Genre       string   `json:"genre"`
	Country     string   `json:"country"`
	Synopsis    string   `json:"synopsis"`
	AgeTag      string   `json:"age_tag"`
	Tags        []string `json:"tags"`
	Chapters    []struct {
		Number int    `json:"number"`
		Title  string `json:"title"`
		Body   string `json:"body"`
		Words  int    `json:"words"`
	} `json:"chapters"`
}

func main() {
	replace := flag.Bool("replace", false, "also delete dev + fictional seed novels (needs SEED_CATALOG_REPLACE=true)")
	flag.Parse()
	if err := run(*replace); err != nil {
		log.Fatalf("seedcatalog: %v", err)
	}
}

func replaceGuardError(replace bool, confirm string) error {
	if replace && confirm != "true" {
		return fmt.Errorf("refusing -replace: set SEED_CATALOG_REPLACE=true to confirm deleting dev/fictional seed novels")
	}
	return nil
}

func run(replace bool) error {
	if err := config.LoadDotEnv(); err != nil {
		return err
	}
	if err := replaceGuardError(replace, os.Getenv("SEED_CATALOG_REPLACE")); err != nil {
		return err
	}
	books, err := loadCatalog()
	if err != nil {
		return err
	}
	databaseURL, err := config.DatabaseURL()
	if err != nil {
		return err
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if replace {
		if err := deleteObsoleteCatalog(ctx, tx); err != nil {
			return err
		}
		if err := deleteOldSeed(ctx, tx); err != nil {
			return err
		}
	}
	totalChapters := 0
	for _, b := range books {
		n, err := seedBook(ctx, tx, b)
		if err != nil {
			return err
		}
		totalChapters += n
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("seedcatalog: %d public-domain novels, %d chapters (idempotent)\n", len(books), totalChapters)
	if replace {
		fmt.Println("seedcatalog: dev seed + fictional seed novels removed")
	}
	return nil
}

func seedBook(ctx context.Context, tx pgx.Tx, b book) (int, error) {
	email := "pd." + b.Slug + authorDomain
	var authorID string
	err := tx.QueryRow(ctx, `
		INSERT INTO users (display_name, email, role, preferred_language, email_verified_at)
		VALUES ($1, $2, 'author', 'en', now())
		ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name
		WHERE users.password_hash IS NULL
		RETURNING id`, b.Author, email).Scan(&authorID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("author %s: email exists with a password; aborting", email)
	}
	if err != nil {
		return 0, err
	}
	cover, err := assets.ReadFile("covers/" + b.Slug + ".svg")
	if err != nil {
		return 0, err
	}
	coverURL := "data:image/svg+xml," + url.PathEscape(string(cover))
	var novelID string
	err = tx.QueryRow(ctx, `
		INSERT INTO novels (slug, title, author_id, genre, language, country,
			synopsis, cover_url, status, reads_count, rating_avg, base_likes, is_public)
		VALUES ($1,$2,$3,$4,'en',$5,$6,$7,'completed',0,0,0,true)
		ON CONFLICT (slug) DO UPDATE SET
			title = EXCLUDED.title, synopsis = EXCLUDED.synopsis,
			cover_url = EXCLUDED.cover_url, status = EXCLUDED.status, is_public = true
		WHERE novels.author_id = EXCLUDED.author_id
		RETURNING id`,
		b.Slug, b.Title, authorID, b.Genre, b.Country, b.Synopsis, coverURL).Scan(&novelID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("novel %s: slug owned by another author; aborting without changes", b.Slug)
	}
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM chapters WHERE novel_id = $1`, novelID); err != nil {
		return 0, err
	}
	now := time.Now()
	rows := make([][]any, 0, len(b.Chapters))
	for _, c := range b.Chapters {
		rows = append(rows, []any{novelID, c.Number, c.Title, c.Body, false, 0, true, now, c.Words, now, now})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"chapters"},
		[]string{"novel_id", "number", "title", "body", "is_locked", "unlock_cost_coins",
			"is_published", "published_at", "word_count", "created_at", "updated_at"},
		pgx.CopyFromRows(rows)); err != nil {
		return 0, fmt.Errorf("chapters %s: %w", b.Slug, err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM novel_tags WHERE novel_id = $1`, novelID); err != nil {
		return 0, err
	}
	for _, slug := range append([]string{b.AgeTag}, b.Tags...) {
		if _, err := tx.Exec(ctx, `
			INSERT INTO novel_tags (novel_id, tag_id)
			SELECT $1, id FROM tags WHERE slug = $2
			ON CONFLICT DO NOTHING`, novelID, slug); err != nil {
			return 0, err
		}
	}
	return len(rows), nil
}

// deleteObsoleteCatalog removes PD catalog rows dropped from the
// catalog (Alice/Sherlock: only 12 chapters each, below the 20-chapter
// standard), scoped to the catalog author accounts (no password).
func deleteObsoleteCatalog(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `
		DELETE FROM novels n USING users u
		WHERE n.author_id = u.id AND u.password_hash IS NULL
		  AND u.email = 'pd.' || n.slug || $1
		  AND n.slug IN ('alice-in-wonderland', 'sherlock-holmes')`, authorDomain)
	return err
}

// deleteOldSeed removes dev-seed rows (is_dev_seed marker) and the 7
// fictional seed novels (slug + seed author email + no password), plus
// their seed authors when they own nothing else. FKs without CASCADE
// are cleared first, mirroring seeddev's deleteDevRows.
func deleteOldSeed(ctx context.Context, tx pgx.Tx) error {
	pairs := make([]string, 0, len(fictionalSeed))
	for slug, email := range fictionalSeed {
		pairs = append(pairs, slug+"|"+email)
	}
	novelScope := `SELECT n.id FROM novels n JOIN users u ON u.id = n.author_id
		WHERE n.is_dev_seed
		   OR (u.password_hash IS NULL AND (n.slug || '|' || u.email) = ANY($1))`
	userScope := `SELECT id FROM users
		WHERE (is_dev_seed OR (email LIKE '%@novelovia.dev' AND password_hash IS NULL))
		  AND NOT EXISTS (SELECT 1 FROM novels
		                   WHERE author_id = users.id
		                     AND id NOT IN (` + novelScope + `))`
	stmts := []string{
		`DELETE FROM hero_slides WHERE novel_slug IN (SELECT slug FROM novels WHERE id IN (` + novelScope + `))`,
		`DELETE FROM contract_ratings WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `) OR worker_id IN (` + userScope + `))`,
		`DELETE FROM retainer_charges WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM contract_milestones WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM contracts WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `) OR worker_id IN (` + userScope + `)`,
		`DELETE FROM job_bids WHERE job_id IN (SELECT id FROM marketplace_jobs WHERE novel_id IN (` + novelScope + `)) OR bidder_id IN (` + userScope + `)`,
		`DELETE FROM marketplace_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		`DELETE FROM cover_contracts WHERE job_id IN (SELECT id FROM cover_jobs WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM cover_bids WHERE job_id IN (SELECT id FROM cover_jobs WHERE novel_id IN (` + novelScope + `)) OR bidder_id IN (` + userScope + `)`,
		`DELETE FROM cover_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		`DELETE FROM audiobook_projects WHERE job_id IN (SELECT id FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM audiobook_applications WHERE job_id IN (SELECT id FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `)) OR applicant_id IN (` + userScope + `)`,
		`DELETE FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		`DELETE FROM novels WHERE id IN (` + novelScope + `)`,
		`DELETE FROM users WHERE id IN (` + userScope + `)`,
	}
	for _, stmt := range stmts {
		if _, err := tx.Exec(ctx, stmt, pairs); err != nil {
			// hero_slides may not have novel_slug in older schemas; only
			// that statement is allowed to fail soft.
			if strings.Contains(stmt, "hero_slides") {
				continue
			}
			return err
		}
	}
	return nil
}
