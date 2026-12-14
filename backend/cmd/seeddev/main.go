// Command seeddev inserts a DEV-ONLY dataset of original generated
// content (~60 novels, ~600-900 chapters) so grids, search, filters,
// rankings and the reader can be debugged with realistic volume. The
// production seed (7 novels, migrations) is untouched.
//
// This is filler for debugging, NOT launch catalog content: every row
// the seed creates is marked is_dev_seed=true (000021; slugs also start
// with "dev-" and author emails end with "@dev.novelovia.local" for
// eyeballing), and -clean removes ONLY marked rows.
//
// Safety rails (hard guard, both required): SEED_DEV=true AND APP_ENV
// explicitly one of dev/development/local/test. An unset or production
// APP_ENV refuses — pointing this at a real database by accident must
// fail closed, not rely on remembering to set production. Seeding also
// aborts (whole transaction rolls back) if a dev slug/email collides
// with an existing row that is NOT marked is_dev_seed, so real content
// can never be overwritten or deleted by this tool. Requires migration
// 000021 (is_dev_seed columns): run `go run ./cmd/migrate up` first.
//
// Usage:
//
//	SEED_DEV=true APP_ENV=dev DATABASE_URL=postgres://... go run ./cmd/seeddev
//	SEED_DEV=true APP_ENV=dev DATABASE_URL=postgres://... go run ./cmd/seeddev -clean
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"math"
	"math/rand"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"novelovia/backend/internal/config"
)

const (
	novelCount  = 60
	authorCount = 24
	devDomain   = "@dev.novelovia.local"
	slugPrefix  = "dev-"
)

func main() {
	clean := flag.Bool("clean", false, "remove all dev seed rows")
	flag.Parse()
	if err := run(*clean); err != nil {
		log.Fatalf("seeddev: %v", err)
	}
}

// seedGuardError is the hard environment guard, kept pure for tests:
// both SEED_DEV=true and an explicitly non-production APP_ENV are
// required. Anything else — unset, "production", "staging", a typo —
// refuses.
func seedGuardError(seedDev, appEnv string) error {
	if seedDev != "true" {
		return fmt.Errorf("refusing to run: set SEED_DEV=true to confirm this is a development database")
	}
	switch strings.ToLower(strings.TrimSpace(appEnv)) {
	case "dev", "development", "local", "test":
		return nil
	}
	return fmt.Errorf("refusing to run: APP_ENV must be explicitly dev/development/local/test (got %q); dev seed must never touch a real database", appEnv)
}

func run(clean bool) error {
	if err := config.LoadDotEnv(); err != nil {
		return err
	}
	if err := seedGuardError(os.Getenv("SEED_DEV"), os.Getenv("APP_ENV")); err != nil {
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

	if clean {
		return cleanDev(ctx, pool)
	}
	return seedDev(ctx, pool)
}

// --- generation ------------------------------------------------------------

type devNovel struct {
	slug, title, genre, language, country, synopsis, coverURL, status string
	authorIdx                                                         int
	reads                                                             int64
	rating                                                            float64
	baseLikes                                                         int64
	createdAt, updatedAt                                              time.Time
	chapters                                                          []devChapter
	tagSlugs                                                          []string
}

type devChapter struct {
	number      int
	title, body string
	locked      bool
	cost        int
	publishedAt time.Time
	wordCount   int
}

var genres = []string{
	"romance", "romance", "romance", "mystery", "mystery", "fantasy",
	"fantasy", "contemporary", "contemporary", "historical", "thriller",
	"drama", "comedy", "science-fiction", "horror",
}

var countries = []struct {
	code, lang string
	weight     int
}{
	{"ID", "id", 38}, {"ID", "en", 6}, {"MY", "id", 6}, {"SG", "en", 6},
	{"PH", "en", 6}, {"TH", "en", 4}, {"VN", "en", 4}, {"JP", "en", 5},
	{"KR", "en", 5}, {"CN", "en", 4}, {"US", "en", 5}, {"GB", "en", 4},
}

func pickCountry(r *rand.Rand) (string, string) {
	total := 0
	for _, c := range countries {
		total += c.weight
	}
	n := r.Intn(total)
	for _, c := range countries {
		n -= c.weight
		if n < 0 {
			return c.code, c.lang
		}
	}
	return "ID", "id"
}

func generate(now time.Time, tagsByFacet map[string][]string) []devNovel {
	r := rand.New(rand.NewSource(42)) // deterministic dataset
	usedTitles := map[string]bool{}
	usedSynopses := map[string]bool{}
	novels := make([]devNovel, 0, novelCount)

	for i := 0; i < novelCount; i++ {
		genre := genres[i%len(genres)]
		country, lang := pickCountry(r)

		var title string
		for tries := 0; ; tries++ {
			title = makeTitle(r, genre, lang)
			if !usedTitles[title] {
				break
			}
			if tries > 50 {
				title = fmt.Sprintf("%s %d", title, i+1)
				break
			}
		}
		usedTitles[title] = true

		status := "ongoing"
		switch x := r.Intn(100); {
		case x >= 95:
			status = "hiatus"
		case x >= 65:
			status = "completed"
		}

		// Reads + rating, correlated so the stats stay plausible
		// (audit 2026-12-14: 1.8jt readers at rating 3.0 read as
		// fake). A young platform's catalogue: a few hits in the
		// low hundreds of thousands with strong ratings, most in
		// the thousands, some tiny. Wide rating spread only where
		// the audience is small; big audiences are big BECAUSE
		// readers liked them. ~6% of the tiny tier is unrated.
		// NOTE: existing dev databases keep their old numbers
		// until re-seeded (seeddev -clean, then seed again);
		// migration 000023 rescales already-seeded dev rows.
		var reads int64
		var rating float64
		switch x := r.Intn(100); {
		case x < 7: // hits
			reads = 60_000 + int64(math.Pow(r.Float64(), 1.4)*320_000)
			rating = 4.3 + r.Float64()*0.6 // 4.3-4.9
		case x < 75: // mid
			reads = 1_500 + int64(math.Pow(r.Float64(), 1.6)*55_000)
			rating = 3.9 + r.Float64()*0.9 // 3.9-4.8
		default: // tiny
			reads = 30 + int64(r.Intn(2_800))
			rating = 3.4 + r.Float64()*1.5 // 3.4-4.9
			if r.Intn(100) < 20 {
				rating = 0 // unrated
			}
		}
		rating = math.Round(rating*10) / 10
		if rating > 5 {
			rating = 5
		}
		// base_likes (000013): tied to the generated rating
		// (rating/5, capped) so like_rating (= likes/reads*5) and
		// rating_avg agree; unrated novels have no base likes, so
		// their derived rating is honestly 0. Derived, not drawn
		// from r, so the dataset stays stable.
		likeFrac := 0.0
		if rating > 0 {
			likeFrac = math.Min(0.95, rating/5)
		}
		baseLikes := int64(math.Round(float64(reads) * likeFrac))

		chapterTotal := 5 + r.Intn(18) // 5..22
		if status == "completed" && chapterTotal < 10 {
			chapterTotal = 10 + r.Intn(13)
		}
		created := now.Add(-time.Duration(30+r.Intn(370)) * 24 * time.Hour)
		// Latest chapter: spread from minutes to ~60 days ago.
		latest := now.Add(-time.Duration(r.Intn(60*24*60)) * time.Minute)
		if latest.Before(created.Add(24 * time.Hour)) {
			latest = created.Add(time.Duration(chapterTotal) * 24 * time.Hour)
			if latest.After(now) {
				latest = now.Add(-time.Hour)
			}
		}
		gap := latest.Sub(created) / time.Duration(chapterTotal)

		mc := pick(r, namesFor(lang))
		// other must be a different person: independent picks made
		// ~1 in 20 novels star the same name twice ("Maya never
		// planned to stay... Maya started asking questions").
		other := pick(r, namesFor(lang))
		for other == mc {
			other = pick(r, namesFor(lang))
		}
		place := pick(r, placesFor(lang))
		object := pick(r, objectsFor(lang, genre))

		freeAll := r.Intn(100) < 15
		cost := []int{5, 10, 10, 15}[r.Intn(4)]
		titles := chapterTitles(r, lang, chapterTotal)
		chapters := make([]devChapter, 0, chapterTotal)
		for n := 1; n <= chapterTotal; n++ {
			body := makeBody(r, lang, genre, mc, other, place, object, n)
			chapters = append(chapters, devChapter{
				number: n,
				title:  titles[n-1],
				body:   body,
				locked: !freeAll && n > 3,
				// Free chapters carry price 0 (000024 invariant):
				// a positive price must always mean paywalled.
				cost: func() int {
					if !freeAll && n > 3 {
						return cost
					}
					return 0
				}(),
				publishedAt: created.Add(gap * time.Duration(n)),
				wordCount:   len(strings.Fields(body)),
			})
		}

		// No two dev novels share a synopsis verbatim, and no
		// synopsis is stored in a broken shape (duplicated
		// sentence, lowercase sentence start, "Di Rani tidak
		// pernah…" opening); redraw on either (bounded — the
		// template space is large).
		synopsis := makeSynopsis(r, lang, genre, mc, other, place, object)
		for tries := 0; (usedSynopses[synopsis] || synopsisBroken(synopsis)) && tries < 50; tries++ {
			synopsis = makeSynopsis(r, lang, genre, mc, other, place, object)
		}
		usedSynopses[synopsis] = true

		novels = append(novels, devNovel{
			slug:      slugPrefix + slugify(title),
			title:     title,
			genre:     genre,
			language:  lang,
			country:   country,
			synopsis:  synopsis,
			coverURL:  makeCoverSVG(title, genre, i),
			status:    status,
			authorIdx: r.Intn(authorCount),
			reads:     reads,
			rating:    rating,
			baseLikes: baseLikes,
			createdAt: created,
			updatedAt: latest,
			chapters:  chapters,
			tagSlugs:  pickTags(r, tagsByFacet, status),
		})
	}
	return novels
}

func pickTags(r *rand.Rand, byFacet map[string][]string, status string) []string {
	var out []string
	add := func(facet string, count int) {
		pool := append([]string(nil), byFacet[facet]...)
		r.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
		for i := 0; i < count && i < len(pool); i++ {
			out = append(out, pool[i])
		}
	}
	add("mc_type", 1)
	add("trope", 1+r.Intn(2))
	add("theme", 1)
	add("setting", 1)
	add("mood", 1)
	add("pov", 1)
	add("mc_power", 1)
	add("target_reader", 1)
	add("age_rating", 1)
	add("update_frequency", 1)
	if status == "completed" {
		add("ending", 1)
	}
	return out
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(s string) string {
	s = strings.Map(func(r rune) rune {
		if r > unicode.MaxASCII {
			return '-'
		}
		return unicode.ToLower(r)
	}, s)
	s = slugRe.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}

// makeCoverSVG builds a small SVG cover as a data URI stored in
// cover_url: zero bundle cost, no external files. Flat typographic
// design in the platform's ice/graphite family only — no saturated
// per-genre palettes, bokeh circles, or giant initial. The seed picks
// one of four calm ice/graphite shade variants deterministically, so
// a grid of dev novels still has quiet variety. Layout mirrors the
// NovelCover placeholder: thin spine, genre small caps, one thin ice
// rule, wrapped title.
func makeCoverSVG(title, genre string, seed int) string {
	// bg, spine, hinge, genre/rule accent, title, footer
	variants := [][6]string{
		{"#E0F2FE", "#B9DFF2", "#0369A1", "#0369A1", "#26262B", "#0369A1"}, // ice-soft
		{"#26262B", "#1C1C1F", "#A5F3FC", "#A5F3FC", "#F4F4F5", "#A5F3FC"}, // graphite
		{"#EFF9FF", "#D8EDF8", "#0369A1", "#0369A1", "#26262B", "#5B7A8C"}, // paper ice
		{"#1C2B36", "#141F27", "#A5F3FC", "#A5F3FC", "#F4F4F5", "#A5F3FC"}, // deep graphite-ice
	}
	v := variants[((seed%len(variants))+len(variants))%len(variants)]

	label := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(genre), "-", " "))
	if label == "" {
		label = "NOVEL"
	}
	lines := wrapCoverTitle(title, 13, 5)
	fontSize := 48
	switch {
	case len(lines) <= 2:
		fontSize = 60
	case len(lines) == 3:
		fontSize = 54
	}
	lineHeight := fontSize * 118 / 100
	// Title block optically centered between the genre label and footer.
	firstBaseline := 430 - (len(lines)-1)*lineHeight/2

	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">`)
	fmt.Fprintf(&b, `<rect width="600" height="800" fill="%s"/>`, v[0])
	// Thin spine + hinge line.
	fmt.Fprintf(&b, `<rect width="30" height="800" fill="%s"/>`, v[1])
	fmt.Fprintf(&b, `<rect x="66" width="2" height="800" fill="%s" opacity="0.35"/>`, v[2])
	// Genre small caps + one thin ice rule.
	fmt.Fprintf(&b, `<text x="96" y="112" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="25" font-weight="700" letter-spacing="6" fill="%s">%s</text>`,
		v[3], escapeXML(label))
	fmt.Fprintf(&b, `<rect x="98" y="138" width="64" height="3" fill="%s"/>`, v[3])
	for i, line := range lines {
		fmt.Fprintf(&b, `<text x="96" y="%d" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="%d" font-weight="700" fill="%s">%s</text>`,
			firstBaseline+i*lineHeight, fontSize, v[4], escapeXML(line))
	}
	fmt.Fprintf(&b, `<text x="96" y="722" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="21" font-weight="700" letter-spacing="8" fill="%s" opacity="0.75">NOVELOVIA</text>`, v[5])
	b.WriteString(`</svg>`)
	return "data:image/svg+xml," + url.PathEscape(b.String())
}

var xmlEscaper = strings.NewReplacer(
	"&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;",
)

func escapeXML(s string) string { return xmlEscaper.Replace(s) }

// wrapCoverTitle word-wraps a title to at most maxLines lines of about
// maxRunes runes; overlong single words are hard-broken, and overflow
// past maxLines ends with an ellipsis.
func wrapCoverTitle(title string, maxRunes, maxLines int) []string {
	words := strings.Fields(title)
	if len(words) == 0 {
		return []string{"Untitled"}
	}
	var lines []string
	cur := ""
	flush := func() {
		if cur != "" {
			lines = append(lines, cur)
			cur = ""
		}
	}
	for _, word := range words {
		for len([]rune(word)) > maxRunes {
			flush()
			runes := []rune(word)
			lines = append(lines, string(runes[:maxRunes]))
			word = string(runes[maxRunes:])
		}
		switch {
		case cur == "":
			cur = word
		case len([]rune(cur))+1+len([]rune(word)) <= maxRunes:
			cur += " " + word
		default:
			flush()
			cur = word
		}
	}
	flush()
	if len(lines) > maxLines {
		lines = lines[:maxLines]
		lines[maxLines-1] = strings.TrimRight(lines[maxLines-1], " .") + "…"
	}
	return lines
}

// --- database --------------------------------------------------------------

func seedDev(ctx context.Context, pool *pgxpool.Pool) error {
	tagsByFacet, err := loadTags(ctx, pool)
	if err != nil {
		return err
	}
	if len(tagsByFacet) == 0 {
		return fmt.Errorf("no classification tags found — run migrations first (go run ./cmd/migrate up)")
	}
	novels := generate(time.Now(), tagsByFacet)

	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	authorIDs := make([]string, authorCount)
	for i := 0; i < authorCount; i++ {
		email := fmt.Sprintf("dev.author%02d%s", i+1, devDomain)
		lang := "id"
		if i%3 == 2 {
			lang = "en"
		}
		// ON CONFLICT ... WHERE is_dev_seed: an existing row with
		// this email that the seed did not create is never touched;
		// the upsert then returns no row and seeding aborts.
		err := tx.QueryRow(ctx, `
			INSERT INTO users (display_name, email, role, preferred_language,
				is_dev_seed, email_verified_at)
			VALUES ($1, $2, 'author', $3, true, now())
			ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name
			WHERE users.is_dev_seed
			RETURNING id`, authorNames[i%len(authorNames)], email, lang).Scan(&authorIDs[i])
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("author %d: email %s already exists and is not a dev-seed row; aborting without changes", i, email)
		}
		if err != nil {
			return fmt.Errorf("author %d: %w", i, err)
		}
	}

	totalChapters, totalTags := 0, 0
	for _, n := range novels {
		var novelID string
		// Same collision guard as authors: a real novel that happens
		// to use a dev-* slug is never overwritten — abort instead.
		err := tx.QueryRow(ctx, `
			INSERT INTO novels (slug, title, author_id, genre, language, country,
				synopsis, cover_url, status, reads_count, rating_avg, base_likes,
				created_at, updated_at, is_dev_seed, is_public)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,true)
			ON CONFLICT (slug) DO UPDATE SET
				title = EXCLUDED.title, author_id = EXCLUDED.author_id,
				synopsis = EXCLUDED.synopsis,
				cover_url = EXCLUDED.cover_url, status = EXCLUDED.status,
				reads_count = EXCLUDED.reads_count, rating_avg = EXCLUDED.rating_avg,
				base_likes = EXCLUDED.base_likes,
				updated_at = EXCLUDED.updated_at, is_public = true
			WHERE novels.is_dev_seed
			RETURNING id`,
			n.slug, n.title, authorIDs[n.authorIdx], n.genre, n.language, n.country,
			n.synopsis, n.coverURL, n.status, n.reads, n.rating, n.baseLikes, n.createdAt, n.updatedAt,
		).Scan(&novelID)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("novel %s: slug already exists and is not a dev-seed row; aborting without changes", n.slug)
		}
		if err != nil {
			return fmt.Errorf("novel %s: %w", n.slug, err)
		}

		rows := make([][]any, 0, len(n.chapters))
		for _, c := range n.chapters {
			rows = append(rows, []any{novelID, c.number, c.title, c.body,
				c.locked, c.cost, true, c.publishedAt, c.wordCount, c.publishedAt, c.publishedAt})
		}
		// Idempotent chapter upsert via temp staging is overkill; delete +
		// bulk insert inside the tx keeps reruns exact.
		if _, err := tx.Exec(ctx, `DELETE FROM chapters WHERE novel_id = $1`, novelID); err != nil {
			return err
		}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"chapters"},
			[]string{"novel_id", "number", "title", "body", "is_locked",
				"unlock_cost_coins", "is_published", "published_at", "word_count",
				"created_at", "updated_at"},
			pgx.CopyFromRows(rows)); err != nil {
			return fmt.Errorf("chapters %s: %w", n.slug, err)
		}
		totalChapters += len(rows)

		if _, err := tx.Exec(ctx, `DELETE FROM novel_tags WHERE novel_id = $1`, novelID); err != nil {
			return err
		}
		tagRows := make([][]any, 0, len(n.tagSlugs))
		for _, slug := range n.tagSlugs {
			var tagID string
			if err := tx.QueryRow(ctx, `SELECT id FROM tags WHERE slug = $1`, slug).Scan(&tagID); err != nil {
				return fmt.Errorf("tag %s: %w", slug, err)
			}
			tagRows = append(tagRows, []any{novelID, tagID})
		}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"novel_tags"},
			[]string{"novel_id", "tag_id"}, pgx.CopyFromRows(tagRows)); err != nil {
			return fmt.Errorf("tags %s: %w", n.slug, err)
		}
		totalTags += len(tagRows)
	}

	// Prune dev novels from older generator versions (slug changed).
	slugs := make([]string, len(novels))
	for i, n := range novels {
		slugs[i] = n.slug
	}
	if err := deleteDevRows(ctx, tx,
		`SELECT id FROM novels WHERE is_dev_seed AND slug <> ALL($1)`,
		`SELECT id FROM users WHERE false AND $1::text[] IS NOT NULL`, slugs); err != nil {
		return fmt.Errorf("prune stale dev novels: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("seeddev: %d dev authors, %d dev novels, %d chapters, %d tag assignments (idempotent; rerun refreshes in place)\n",
		authorCount, len(novels), totalChapters, totalTags)
	fmt.Println("seeddev: remove anytime with: SEED_DEV=true APP_ENV=dev go run ./cmd/seeddev -clean")
	return nil
}

func loadTags(ctx context.Context, pool *pgxpool.Pool) (map[string][]string, error) {
	rows, err := pool.Query(ctx, `SELECT facet, slug FROM tags ORDER BY facet, sort_order, slug`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string][]string{}
	for rows.Next() {
		var facet, slug string
		if err := rows.Scan(&facet, &slug); err != nil {
			return nil, err
		}
		out[facet] = append(out[facet], slug)
	}
	return out, rows.Err()
}

func cleanDev(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Marker scope only: a real novel with a dev-* slug or a real
	// account on the dev domain is never deleted by -clean. A marked
	// author who also owns a non-dev novel is retained (deleting them
	// would violate the author FK and take real content with them).
	userScope := `SELECT id FROM users WHERE is_dev_seed
		AND NOT EXISTS (SELECT 1 FROM novels
		                 WHERE author_id = users.id AND NOT is_dev_seed)`
	var retained int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM users WHERE is_dev_seed
		   AND EXISTS (SELECT 1 FROM novels
		                WHERE author_id = users.id AND NOT is_dev_seed)`).
		Scan(&retained); err != nil {
		return err
	}
	if err := deleteDevRows(ctx, tx,
		`SELECT id FROM novels WHERE is_dev_seed`, userScope); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Println("seeddev -clean: dev novels and dev authors removed (chapters/tags cascade)")
	if retained > 0 {
		fmt.Printf("seeddev -clean: retained %d dev-marked author(s) who own non-dev novels\n", retained)
	}
	return nil
}

// deleteDevRows deletes marketplace/studio rows referencing the scoped
// dev novels/users (FKs without CASCADE), then the novels, then users.
// novelScope/userScope are SELECT id subqueries; args bind to $1 in both.
func deleteDevRows(ctx context.Context, tx pgx.Tx, novelScope, userScope string, args ...any) error {
	stmts := []string{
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
		if _, err := tx.Exec(ctx, stmt, args...); err != nil {
			return err
		}
	}
	return nil
}
