// Command seedall inserts a complete, clearly-marked seed dataset so
// Novelovia looks alive for testers: 5 users per role (reader, author,
// editor, translator, voice over, illustrator, partner), published
// novels with chapters, real activity rows (reading sessions, likes,
// comments, follows, unlocks through the coin ledger with the normal
// 70/30 split and earned tracing), marketplace jobs for every job
// kind, community posts, events, reading lists, chats, notifications
// and hero slides. Staff (admin/super_admin) accounts are NOT seeded.
//
// Markers: seed emails end with @seed.novelovia.local, novel slugs
// start with seed-, ledger idempotency keys start with seed:, events
// and hero slides carry a "[Seed]" title prefix, and backfilled
// typographic covers contain a seedall-cover marker. -clean removes
// exactly those rows and nothing else; real user/tester data is never
// touched. Statistics in the UI come from the activity rows themselves
// (novel_reads, reading_sessions, novel_likes, chapter_unlocks,
// coin_ledger), never from planted counter values: reads_count is
// recomputed from novel_reads for seed novels.
//
// Safety rails (hard guard, both required): SEED_ALL=true AND APP_ENV
// explicitly one of dev/development/local/test, same as seeddev.
//
// Usage (PowerShell, from backend/):
//
//	$env:SEED_ALL="true"; $env:APP_ENV="dev"; go run ./cmd/seedall
//	$env:SEED_ALL="true"; $env:APP_ENV="dev"; go run ./cmd/seedall -clean
//
// Seed accounts share one documented password (see seedPassword) so
// testers can log in as any role. Run -clean before real production.
package main

import (
	"context"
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
	"golang.org/x/crypto/bcrypt"

	"novelovia/backend/internal/config"
)

const (
	seedDomain    = "@seed.novelovia.local"
	slugPrefix    = "seed-"
	platformID    = "00000000-0000-4000-8000-000000000001"
	seedPassword  = "SeedNovelovia2026!"
	coverMarker   = "seedall-cover"
	platformFeePC = 30
)

func main() {
	clean := flag.Bool("clean", false, "remove all seedall rows")
	flag.Parse()
	if err := run(*clean); err != nil {
		log.Fatalf("seedall: %v", err)
	}
}

func seedGuardError(seedAll, appEnv string) error {
	if seedAll != "true" {
		return fmt.Errorf("refusing to run: set SEED_ALL=true to confirm this is a development/beta database")
	}
	switch strings.ToLower(strings.TrimSpace(appEnv)) {
	case "dev", "development", "local", "test":
		return nil
	}
	return fmt.Errorf("refusing to run: APP_ENV must be explicitly dev/development/local/test (got %q); seed must never touch a real production database", appEnv)
}

func run(clean bool) error {
	if err := config.LoadDotEnv(); err != nil {
		return err
	}
	if err := seedGuardError(os.Getenv("SEED_ALL"), os.Getenv("APP_ENV")); err != nil {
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
		return cleanSeed(ctx, pool)
	}
	return seedAll(ctx, pool)
}

// --- ledger tracker ---------------------------------------------------------

type buckets struct{ total, paid, free, earned int64 }

// ledger writes coin_ledger rows with correct balance_after chains.
// Balances are initialised from the existing ledger sums, and a row
// that already exists (same user + idempotency key) is skipped without
// advancing the tracker, so reruns never double-pay.
type ledger struct {
	ctx context.Context
	tx  pgx.Tx
	bal map[string]*buckets
}

func newLedger(ctx context.Context, tx pgx.Tx) *ledger {
	return &ledger{ctx: ctx, tx: tx, bal: map[string]*buckets{}}
}

func (l *ledger) load(userID string) (*buckets, error) {
	if b, ok := l.bal[userID]; ok {
		return b, nil
	}
	b := &buckets{}
	err := l.tx.QueryRow(l.ctx, `
		SELECT COALESCE(SUM(amount),0), COALESCE(SUM(paid_amount),0),
		       COALESCE(SUM(free_amount),0), COALESCE(SUM(earned_amount),0)
		  FROM coin_ledger WHERE user_id = $1`, userID).
		Scan(&b.total, &b.paid, &b.free, &b.earned)
	if err != nil {
		return nil, err
	}
	l.bal[userID] = b
	return b, nil
}

// add inserts one ledger row. paid+free must equal amount; earned is
// the cashable part of paid. Returns true when the row was inserted.
func (l *ledger) add(userID string, amount int64, kind, key, refType, refID string,
	paid, free, earned int64, source string, meta string, at time.Time) (bool, error) {
	if amount == 0 {
		return false, nil
	}
	b, err := l.load(userID)
	if err != nil {
		return false, err
	}
	if meta == "" {
		meta = `{"seed":true}`
	}
	var srcArg, refTypeArg, refIDArg any
	if source != "" {
		srcArg = source
	}
	if refType != "" {
		refTypeArg = refType
	}
	if refID != "" {
		refIDArg = refID
	}
	var id string
	err = l.tx.QueryRow(l.ctx, `
		INSERT INTO coin_ledger (user_id, amount, kind, idempotency_key,
			balance_after, ref_type, ref_id, metadata, paid_amount, free_amount,
			paid_balance_after, free_balance_after, earned_amount,
			earned_balance_after, source, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16)
		ON CONFLICT (user_id, idempotency_key) DO NOTHING
		RETURNING id`,
		userID, amount, kind, key, b.total+amount, refTypeArg, refIDArg, meta,
		paid, free, b.paid+paid, b.free+free, earned, b.earned+earned, srcArg, at).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("ledger %s %s: %w", kind, key, err)
	}
	b.total += amount
	b.paid += paid
	b.free += free
	b.earned += earned
	return true, nil
}

// syncBalances rewrites coin_balances from ledger sums for every user
// the tracker touched (seed users + platform).
func (l *ledger) syncBalances() error {
	for userID := range l.bal {
		if _, err := l.tx.Exec(l.ctx, `
			INSERT INTO coin_balances (user_id, balance, paid_balance, free_balance, earned_balance, updated_at)
			SELECT $1, COALESCE(SUM(amount),0), COALESCE(SUM(paid_amount),0),
			       COALESCE(SUM(free_amount),0), COALESCE(SUM(earned_amount),0), now()
			  FROM coin_ledger WHERE user_id = $1
			ON CONFLICT (user_id) DO UPDATE SET
				balance = EXCLUDED.balance, paid_balance = EXCLUDED.paid_balance,
				free_balance = EXCLUDED.free_balance, earned_balance = EXCLUDED.earned_balance,
				updated_at = now()`, userID); err != nil {
			return err
		}
	}
	return nil
}

// unlockSplit mirrors internal/coins computeSplit for a plain book:
// platform fee floored, writer keeps the remainder.
func unlockSplit(gross int64) (writer, platform int64) {
	platform = gross * platformFeePC / 100
	return gross - platform, platform
}

// --- covers / avatars --------------------------------------------------------

var xmlEscaper = strings.NewReplacer(
	"&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;",
)

func escapeXML(s string) string { return xmlEscaper.Replace(s) }

// typographicCover builds a flat ice/graphite SVG cover as a data URI:
// author at top, title optically centred, genre below, Novelovia
// imprint. Same family as the seeddev/catalog covers; the seedall
// marker lets -clean revert backfilled covers on non-seed novels.
func typographicCover(title, author, genre string, seed int) string {
	variants := [][5]string{
		{"#E0F2FE", "#0369A1", "#26262B", "#0369A1", "#5B7A8C"},
		{"#26262B", "#A5F3FC", "#F4F4F5", "#A5F3FC", "#A5F3FC"},
		{"#EFF9FF", "#0369A1", "#26262B", "#0369A1", "#5B7A8C"},
		{"#1C2B36", "#A5F3FC", "#F4F4F5", "#A5F3FC", "#A5F3FC"},
	}
	v := variants[((seed%len(variants))+len(variants))%len(variants)]
	lines := wrapTitle(title, 13, 5)
	fontSize := 48
	switch {
	case len(lines) <= 2:
		fontSize = 60
	case len(lines) == 3:
		fontSize = 54
	}
	lineHeight := fontSize * 118 / 100
	firstBaseline := 430 - (len(lines)-1)*lineHeight/2
	label := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(genre), "-", " "))
	if label == "" {
		label = "NOVEL"
	}
	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><!--%s-->`, coverMarker)
	fmt.Fprintf(&b, `<rect width="600" height="800" fill="%s"/>`, v[0])
	fmt.Fprintf(&b, `<rect x="66" width="2" height="800" fill="%s" opacity="0.35"/>`, v[1])
	if author != "" {
		fmt.Fprintf(&b, `<text x="96" y="104" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="27" font-weight="700" letter-spacing="3" fill="%s">%s</text>`,
			v[1], escapeXML(strings.ToUpper(author)))
	}
	fmt.Fprintf(&b, `<rect x="98" y="130" width="64" height="3" fill="%s"/>`, v[1])
	for i, line := range lines {
		fmt.Fprintf(&b, `<text x="96" y="%d" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="%d" font-weight="700" fill="%s">%s</text>`,
			firstBaseline+i*lineHeight, fontSize, v[2], escapeXML(line))
	}
	fmt.Fprintf(&b, `<text x="96" y="664" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="24" font-weight="700" letter-spacing="6" fill="%s">%s</text>`,
		v[3], escapeXML(label))
	fmt.Fprintf(&b, `<text x="96" y="722" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="21" font-weight="700" letter-spacing="8" fill="%s" opacity="0.75">NOVELOVIA</text>`, v[4])
	b.WriteString(`</svg>`)
	return "data:image/svg+xml," + url.PathEscape(b.String())
}

func wrapTitle(title string, maxRunes, maxLines int) []string {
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
			r := []rune(word)
			lines = append(lines, string(r[:maxRunes]))
			word = string(r[maxRunes:])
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

// avatarSVG is a small initials avatar in the ice/graphite family.
func avatarSVG(name string, seed int) string {
	initials := ""
	for _, w := range strings.Fields(name) {
		initials += string([]rune(w)[0])
		if len([]rune(initials)) >= 2 {
			break
		}
	}
	bgs := []string{"#0369A1", "#26262B", "#0284C7", "#1C2B36", "#075985"}
	bg := bgs[((seed%len(bgs))+len(bgs))%len(bgs)]
	svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%s"/><text x="100" y="122" text-anchor="middle" font-family="'Plus Jakarta Sans',Helvetica,Arial,sans-serif" font-size="72" font-weight="700" fill="#F4F4F5">%s</text></svg>`,
		bg, escapeXML(strings.ToUpper(initials)))
	return "data:image/svg+xml," + url.PathEscape(svg)
}

func passwordHash() (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(seedPassword), bcrypt.DefaultCost)
	return string(h), err
}

// chapterBody assembles an original ~750-word chapter from the banks.
func chapterBody(novel seedNovel, chapter int) string {
	// Deterministic per novel+chapter without importing math/rand state.
	seed := chapter*31 + len(novel.slug)*7
	pick := func(bank []string, i int) string {
		return bank[(seed+i*13)%len(bank)]
	}
	fill := func(s string) string {
		s = strings.ReplaceAll(s, "{hero}", novel.hero)
		return strings.ReplaceAll(s, "{place}", novel.place)
	}
	var paras []string
	paras = append(paras, fill(pick(paraOpen, 0)))
	words := len(strings.Fields(paras[0]))
	i := 1
	for words < 720 {
		p := fill(pick(paraMid, i))
		paras = append(paras, p)
		words += len(strings.Fields(p))
		i++
	}
	paras = append(paras, fill(pick(paraClose, i)))
	return strings.Join(paras, "\n\n")
}
