package app

// Economy + admin expansion (migration 000042): coin events,
// referrals, daily streaks/timezone, and the admin dashboard /
// novel / comment moderation queues. Coin purchases live in
// payments.go.
//
// Money rules are unchanged from internal/coins: no endpoint accepts
// an amount from the client, and every balance change is a
// coin_ledger row + coin_balances update in ONE transaction with a
// deterministic idempotency key. coins.GrantCoins cannot be reused
// for the new kinds (its validKinds set predates 000042 and that
// package is out of scope here), so grantCoinsTx below mirrors
// coins.grantCoinsTx step for step on a pgx transaction — which also
// lets the grant commit atomically with the claim/order/streak row
// that caused it. Keep the two implementations in lockstep.

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	// Embed the IANA database so per-user timezones resolve on
	// hosts without system tzdata (Windows dev machines, scratch
	// containers) instead of silently falling back to UTC.
	_ "time/tzdata"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"novelovia/backend/internal/coins"
)

// Economy constants (server-chosen amounts; never client-supplied).
const (
	referralReferrerReward = 30 // coins to the inviter
	referralRefereeReward  = 20 // coins to the invited friend
	referralDailyCap       = 5  // rewarded referrals per referrer per day
	referralTotalCap       = 50 // rewarded referrals per referrer, ever
	referralMinAccountAge  = 24 * time.Hour
	referralMinChapters    = 3 // finished chapters to qualify, OR
	referralMinCheckinDays = 2 // distinct check-in days to qualify

	streakDay7Bonus  = 20  // reaching a 7-day streak
	streakDay30Bonus = 100 // reaching every multiple-of-30 streak

	defaultTimezone = "Asia/Jakarta"

	// maxEventRewardCoins caps one coin-event reward (Batch A).
	// Events mint free coins, so creating/patching one is
	// owner-only (below) AND the reward is capped here and by
	// the 000046 DB check: an employee account gone rogue (or a
	// fat-fingered owner) cannot mint a fortune in one event.
	// 1,000 is above the largest purchasable package (700).
	maxEventRewardCoins = 1000
)

// querier is satisfied by both *pgxpool.Pool and pgx.Tx, so progress /
// activity counts run identically inside and outside a transaction.
type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// grantCoinsTx applies one coin movement inside tx, mirroring
// coins.grantCoinsTx: ensure+lock the balance row (serialises grants
// per user), derive the balance from the LEDGER (source of truth),
// replay-check the idempotency key before any balance check, insert
// the ledger row ON CONFLICT DO NOTHING, then update the cached
// balance to the same balance_after. granted=false means a replay:
// balanceAfter is the ORIGINAL row's balance_after and nothing moved.
// The caller owns tx and MUST roll back on error.
func grantCoinsTx(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any) (int64, bool, error) {
	balance, granted, _, err := grantCoinsTxBucket(ctx, tx, userID, amount,
		kind, idempotencyKey, refType, refID, metadata, nil)
	return balance, granted, err
}

// grantCoinsTxSource is grantCoinsTx with an explicit coin-credit
// origin (QRIS, VA, GOOGLE_PLAY, ADMOB_REWARD, ...; 000068). The
// source pins the kind and bucket class via coins.ValidateSourceGrant
// — a caller cannot credit AdMob coins as paid or Google Play coins
// as free. Empty source behaves exactly like grantCoinsTx.
func grantCoinsTxSource(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any,
	source coins.Source) (int64, bool, error) {
	balance, granted, _, err := grantCoinsTxBucketSource(ctx, tx, userID, amount,
		kind, idempotencyKey, refType, refID, metadata, nil, source)
	return balance, granted, err
}

// grantCoinsTxBucket is grantCoinsTx with an explicit source-traced
// bucket split (nil = default rules) and returns the applied split.
// Mirrors coins.grantCoinsTxDelta step for step.
func grantCoinsTxBucket(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any,
	bucket *coins.BucketDelta) (int64, bool, coins.BucketDelta, error) {
	return grantCoinsTxBucketSource(ctx, tx, userID, amount, kind,
		idempotencyKey, refType, refID, metadata, bucket, "")
}

// grantCoinsTxBucketNoSweep is grantCoinsTxBucket without the
// chargeback debt sweep, only for the clawback engine's own
// collection rows (clawback.go), which must not re-trigger it.
func grantCoinsTxBucketNoSweep(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any,
	bucket *coins.BucketDelta) (int64, bool, coins.BucketDelta, error) {
	return grantCoinsTxBucketSourceMode(ctx, tx, userID, amount, kind,
		idempotencyKey, refType, refID, metadata, bucket, "", false)
}

// grantCoinsTxBucketSource is grantCoinsTxBucket plus the explicit
// credit source (see grantCoinsTxSource). Mirrors
// coins.grantCoinsTxDelta's source handling step for step.
func grantCoinsTxBucketSource(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any,
	bucket *coins.BucketDelta, source coins.Source) (int64, bool, coins.BucketDelta, error) {
	return grantCoinsTxBucketSourceMode(ctx, tx, userID, amount, kind,
		idempotencyKey, refType, refID, metadata, bucket, source, true)
}

// grantCoinsTxBucketSourceMode is grantCoinsTxBucketSource plus
// the chargeback debt sweep (P1-2, mirroring
// coins.grantCoinsTxDeltaMode step for step): a fresh earned
// credit sweeps right after it lands, a fresh earned-consuming
// debit sweeps before it is inserted and is then judged against
// the post-sweep balance. Replays return before either sweep,
// so a retried grant can never double-collect.
func grantCoinsTxBucketSourceMode(ctx context.Context, tx pgx.Tx, userID string, amount int64,
	kind, idempotencyKey, refType, refID string, metadata map[string]any,
	bucket *coins.BucketDelta, source coins.Source, sweep bool) (int64, bool, coins.BucketDelta, error) {
	if amount == 0 || idempotencyKey == "" {
		return 0, false, coins.BucketDelta{}, coins.ErrInvalidAmount
	}
	if err := coins.ValidateSourceGrant(source, kind, amount, bucket); err != nil {
		return 0, false, coins.BucketDelta{}, err
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO coin_balances (user_id, balance) VALUES ($1, 0)
		 ON CONFLICT (user_id) DO NOTHING`, userID); err != nil {
		return 0, false, coins.BucketDelta{}, err
	}
	var cached int64
	if err := tx.QueryRow(ctx,
		`SELECT balance FROM coin_balances WHERE user_id = $1 FOR UPDATE`,
		userID).Scan(&cached); err != nil {
		return 0, false, coins.BucketDelta{}, err
	}
	var balance, paidBalance, freeBalance, earnedBalance int64
	if err := tx.QueryRow(ctx, coins.LedgerBucketSumsSQL,
		userID).Scan(&balance, &paidBalance, &freeBalance, &earnedBalance); err != nil {
		return 0, false, coins.BucketDelta{}, err
	}

	lookup := func() (prevAmount int64, prevKind string, prevAfter int64, prevSource coins.Source, ok bool, err error) {
		var src *string
		err = tx.QueryRow(ctx,
			`SELECT amount, kind, balance_after, source FROM coin_ledger
			  WHERE user_id = $1 AND idempotency_key = $2`,
			userID, idempotencyKey).Scan(&prevAmount, &prevKind, &prevAfter, &src)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, "", 0, "", false, nil
		}
		if err != nil {
			return 0, "", 0, "", false, err
		}
		if src != nil {
			prevSource = coins.Source(*src)
		}
		return prevAmount, prevKind, prevAfter, prevSource, true, nil
	}
	// A replay under a different recorded source is key reuse; a
	// legacy row without a source is the same grant either way.
	replayMismatch := func(prevAmount int64, prevKind string, prevSource coins.Source) bool {
		return prevAmount != amount || prevKind != kind ||
			(prevSource != "" && source != "" && prevSource != source)
	}
	if prevAmount, prevKind, prevAfter, prevSource, ok, err := lookup(); err != nil {
		return 0, false, coins.BucketDelta{}, err
	} else if ok {
		if replayMismatch(prevAmount, prevKind, prevSource) {
			return 0, false, coins.BucketDelta{}, coins.ErrIdempotencyMismatch
		}
		return prevAfter, false, coins.BucketDelta{}, nil
	}

	newBalance := balance + amount
	if newBalance < 0 {
		return 0, false, coins.BucketDelta{}, coins.ErrInsufficientBalance
	}
	// Bucket split (000044 + earned 000054), shared with the coins
	// package core so the two implementations cannot drift. A
	// closure so the split can be recomputed after a pre-debit
	// debt sweep.
	computeDelta := func() (coins.BucketDelta, error) {
		if bucket != nil {
			d := *bucket
			if err := coins.ValidateBucketDelta(amount, d,
				paidBalance, freeBalance, earnedBalance); err != nil {
				return coins.BucketDelta{}, err
			}
			return d, nil
		}
		if source != "" {
			// Source-pinned split (coins/source.go).
			info, _ := coins.LookupSource(source) // validated above
			d := info.RequiredBucket(amount)
			if err := coins.ValidateBucketDelta(amount, d,
				paidBalance, freeBalance, earnedBalance); err != nil {
				return coins.BucketDelta{}, err
			}
			return d, nil
		}
		return coins.BucketSplitEarned(kind, amount,
			paidBalance, freeBalance, earnedBalance)
	}
	delta, err := computeDelta()
	if err != nil {
		return 0, false, coins.BucketDelta{}, err
	}

	// Chargeback debt sweep before an earned-consuming debit:
	// collect first, then judge the debit against the
	// post-sweep balance. If it no longer fits,
	// ErrInsufficientBalance rolls the sweep back with the
	// caller's transaction — nothing escapes, debt stays
	// collectable.
	if sweep && amount < 0 &&
		coins.ShouldSweepChargebackDebt(kind, amount, delta) {
		collected, _, err := sweepChargebackDebtBalanceOnlyTx(ctx, tx, userID)
		if err != nil {
			return 0, false, coins.BucketDelta{}, err
		}
		if collected > 0 {
			if err := tx.QueryRow(ctx, coins.LedgerBucketSumsSQL,
				userID).Scan(&balance, &paidBalance,
				&freeBalance, &earnedBalance); err != nil {
				return 0, false, coins.BucketDelta{}, err
			}
			newBalance = balance + amount
			if newBalance < 0 {
				return 0, false, coins.BucketDelta{}, coins.ErrInsufficientBalance
			}
			delta, err = computeDelta()
			if err != nil {
				return 0, false, coins.BucketDelta{}, err
			}
		}
	}
	if metadata == nil {
		metadata = map[string]any{}
	}
	rawMetadata, err := json.Marshal(metadata)
	if err != nil {
		return 0, false, coins.BucketDelta{}, err
	}
	var refTypeArg, refIDArg, sourceArg any
	if refType != "" {
		refTypeArg = refType
	}
	if refID != "" {
		refIDArg = refID
	}
	if source != "" {
		sourceArg = string(source)
	}
	var insertedAfter int64
	err = tx.QueryRow(ctx,
		`INSERT INTO coin_ledger
		   (user_id, amount, kind, idempotency_key, balance_after, ref_type, ref_id, metadata,
		    paid_amount, free_amount, paid_balance_after, free_balance_after,
		    earned_amount, earned_balance_after, source)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15)
		 ON CONFLICT (user_id, idempotency_key) DO NOTHING
		 RETURNING balance_after`,
		userID, amount, kind, idempotencyKey, newBalance,
		refTypeArg, refIDArg, string(rawMetadata),
		delta.Paid, delta.Free, paidBalance+delta.Paid,
		freeBalance+delta.Free, delta.Earned,
		earnedBalance+delta.Earned, sourceArg).Scan(&insertedAfter)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, false, coins.BucketDelta{}, err
		}
		// Concurrent replay won the insert; return its balance_after.
		prevAmount, prevKind, prevAfter, prevSource, ok, lerr := lookup()
		if lerr != nil {
			return 0, false, coins.BucketDelta{}, lerr
		}
		if !ok {
			return 0, false, coins.BucketDelta{}, errors.New("economy: idempotency conflict without a ledger row")
		}
		if replayMismatch(prevAmount, prevKind, prevSource) {
			return 0, false, coins.BucketDelta{}, coins.ErrIdempotencyMismatch
		}
		return prevAfter, false, coins.BucketDelta{}, nil
	}
	tag, err := tx.Exec(ctx,
		`UPDATE coin_balances SET balance = $1, paid_balance = $3,
		        free_balance = $4, earned_balance = $5,
		        updated_at = now() WHERE user_id = $2`,
		insertedAfter, userID, paidBalance+delta.Paid,
		freeBalance+delta.Free, earnedBalance+delta.Earned)
	if err != nil {
		return 0, false, coins.BucketDelta{}, err
	}
	if tag.RowsAffected() == 0 {
		return 0, false, coins.BucketDelta{}, coins.ErrInsufficientBalance
	}
	// Chargeback debt sweep after a fresh earned credit: the
	// new income pays outstanding debt in this same
	// transaction. The returned balance is post-sweep; the
	// credit row's balance_after stays as inserted and a
	// replay returns that original value without sweeping.
	if sweep && amount > 0 &&
		coins.ShouldSweepChargebackDebt(kind, amount, delta) {
		_, net, err := sweepChargebackDebtBalanceOnlyTx(ctx, tx, userID)
		if err != nil {
			return 0, false, coins.BucketDelta{}, err
		}
		insertedAfter += net
	}
	return insertedAfter, true, delta, nil
}

// coinBalance reads the ledger-derived balance (never the cache).
func coinBalance(ctx context.Context, q querier, userID string) (int64, error) {
	var balance int64
	err := q.QueryRow(ctx,
		`SELECT COALESCE(SUM(amount), 0) FROM coin_ledger WHERE user_id = $1`,
		userID).Scan(&balance)
	return balance, err
}

// coinBalanceSplit reads total/paid/free from the ledger (000044).
func coinBalanceSplit(ctx context.Context, q querier, userID string) (total, paid, free int64, err error) {
	var earned int64
	err = q.QueryRow(ctx, coins.LedgerBucketSumsSQL, userID).
		Scan(&total, &paid, &free, &earned)
	return total, paid, free, err
}

// coinBalanceSplitEarned is coinBalanceSplit plus earned (000054).
func coinBalanceSplitEarned(ctx context.Context, q querier, userID string) (total, paid, free, earned int64, err error) {
	err = q.QueryRow(ctx, coins.LedgerBucketSumsSQL, userID).
		Scan(&total, &paid, &free, &earned)
	return total, paid, free, earned, err
}

// splitFields renders the paid/free split for API responses.
func splitFields(paid, free int64) map[string]any {
	return map[string]any{"paid_balance": paid, "free_balance": free}
}

// --- Pure logic (unit-tested in economy_test.go, no DB) ------------------

// validTimezoneName: an IANA name LoadLocation accepts, excluding the
// host-dependent "Local" and fixed-offset abbreviations it also
// tolerates. "UTC" is allowed.
func validTimezoneName(name string) bool {
	if name == "" || len(name) > 64 || name == "Local" {
		return false
	}
	if name != "UTC" && !strings.Contains(name, "/") {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}

func loadTimezone(name string) *time.Location {
	if loc, err := time.LoadLocation(name); err == nil && validTimezoneName(name) {
		return loc
	}
	loc, _ := time.LoadLocation(defaultTimezone)
	return loc
}

// dateIn returns the calendar date (YYYY-MM-DD) of now in loc.
func dateIn(now time.Time, loc *time.Location) string {
	return now.In(loc).Format("2006-01-02")
}

// dayDiff returns whole calendar days from a to b (both YYYY-MM-DD),
// negative when b is before a. Unparseable input yields 0.
func dayDiff(a, b string) int {
	ta, errA := time.Parse("2006-01-02", a)
	tb, errB := time.Parse("2006-01-02", b)
	if errA != nil || errB != nil {
		return 0
	}
	return int(tb.Sub(ta).Hours() / 24)
}

// nextStreak folds today's check-in into the stored streak. lastDate
// is the previous check-in date ("" when none). A today that is not
// strictly after lastDate (same day, or the user hopped timezones
// backwards) is alreadyToday and never grants or resets. Exactly one
// day later extends; a gap of 2+ days honestly restarts at 1.
func nextStreak(current int, lastDate, today string) (newCurrent int, alreadyToday bool) {
	if lastDate == "" {
		return 1, false
	}
	switch diff := dayDiff(lastDate, today); {
	case diff <= 0:
		if current < 1 {
			current = 1
		}
		return current, true
	case diff == 1:
		return current + 1, false
	default:
		return 1, false
	}
}

// effectiveStreak is the streak as displayed today: a streak whose
// last check-in was before yesterday has already lapsed to 0, even
// though the stored row still carries the old number until the next
// check-in rewrites it.
func effectiveStreak(current int, lastDate, today string) int {
	if lastDate == "" || dayDiff(lastDate, today) > 1 {
		return 0
	}
	return current
}

// streakBonus is the one-off bonus for REACHING streak day `day`:
// +20 on day 7, +100 on every multiple of 30, else 0.
func streakBonus(day int) int64 {
	switch {
	case day > 0 && day%30 == 0:
		return streakDay30Bonus
	case day == 7:
		return streakDay7Bonus
	}
	return 0
}

// nextStreakBonus returns the next streak day after `current` that
// pays a bonus, and its amount.
func nextStreakBonus(current int) (atDay int, bonus int64) {
	next30 := (current/30 + 1) * 30
	if current < 7 {
		return 7, streakDay7Bonus
	}
	return next30, streakDay30Bonus
}

// referralQualifies is the anti-sybil gate for paying a referral:
// verified email, account at least 24h old, and real activity —
// >= 3 finished chapters OR check-ins on >= 2 distinct days.
func referralQualifies(emailVerified bool, accountAge time.Duration,
	finishedChapters, checkinDays int) bool {
	if !emailVerified || accountAge < referralMinAccountAge {
		return false
	}
	return finishedChapters >= referralMinChapters ||
		checkinDays >= referralMinCheckinDays
}

// referralRewardAllowed enforces the referrer caps: at most 5
// rewarded referrals per day and 50 ever.
func referralRewardAllowed(rewardedToday, rewardedTotal int) bool {
	return rewardedToday < referralDailyCap && rewardedTotal < referralTotalCap
}

// eventWindowState classifies an event at `now` for claiming.
func eventWindowState(isActive bool, startsAt, endsAt, now time.Time) string {
	switch {
	case !isActive:
		return "inactive"
	case now.Before(startsAt):
		return "not_started"
	case now.After(endsAt):
		return "ended"
	}
	return "open"
}

var referralCodeAlphabet = []byte("ABCDEFGHJKMNPQRSTUVWXYZ23456789")

// newReferralCode returns e.g. "NVL-7K3QX9" (no look-alike chars).
func newReferralCode() (string, error) {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	var sb strings.Builder
	sb.WriteString("NVL-")
	for _, c := range b {
		sb.WriteByte(referralCodeAlphabet[int(c)%len(referralCodeAlphabet)])
	}
	return sb.String(), nil
}

// normalizeReferralCode upper-cases user input and reports whether it
// could be a code at all (shape only; existence is a DB check).
func normalizeReferralCode(raw string) (string, bool) {
	code := strings.ToUpper(strings.TrimSpace(raw))
	if len(code) < 4 || len(code) > 32 {
		return "", false
	}
	for _, r := range code {
		if !(r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-') {
			return "", false
		}
	}
	return code, true
}

// --- Coin events ----------------------------------------------------------

type coinEvent struct {
	ID            string `json:"id"`
	TitleID       string `json:"title_id"`
	TitleEN       string `json:"title_en"`
	DescriptionID string `json:"description_id"`
	DescriptionEN string `json:"description_en"`
	EventType     string `json:"event_type"`
	// Category/Genre are admin-chosen catalogue slugs (000061):
	// category groups the Acara page ('koin', 'lomba', ...),
	// genre optionally binds an event to one genre ('' = any).
	Category string `json:"category"`
	Genre    string `json:"genre"`
	// BannerURL is the admin-uploaded event banner (000070):
	// '' or an own-upload /uploads/banners/… path.
	BannerURL         string    `json:"banner_url"`
	Target            int       `json:"target"`
	RewardCoins       int       `json:"reward_coins"`
	StartsAt          time.Time `json:"starts_at"`
	EndsAt            time.Time `json:"ends_at"`
	IsActive          bool      `json:"is_active"`
	MaxClaims         *int      `json:"max_claims"`
	ClaimsCount       int64     `json:"claims_count"`
	ParticipantsCount int64     `json:"participants_count"`
	// Caller-scoped fields (public list / claim response).
	Progress int  `json:"progress"`
	Claimed  bool `json:"claimed"`
	Joined   bool `json:"joined"`
}

const coinEventCols = `e.id::text, e.title_id, e.title_en,
	e.description_id, e.description_en, e.event_type, e.category,
	e.genre, e.banner_url, e.target, e.reward_coins, e.starts_at,
	e.ends_at, e.is_active, e.max_claims,
	(SELECT COUNT(*) FROM coin_event_claims c WHERE c.event_id = e.id),
	(SELECT COUNT(*) FROM coin_event_participants p
	  WHERE p.event_id = e.id)`

func scanCoinEvent(row pgx.Row) (coinEvent, error) {
	var ev coinEvent
	err := row.Scan(&ev.ID, &ev.TitleID, &ev.TitleEN, &ev.DescriptionID,
		&ev.DescriptionEN, &ev.EventType, &ev.Category, &ev.Genre,
		&ev.BannerURL, &ev.Target, &ev.RewardCoins, &ev.StartsAt,
		&ev.EndsAt, &ev.IsActive, &ev.MaxClaims, &ev.ClaimsCount,
		&ev.ParticipantsCount)
	return ev, err
}

// normalizeEventBannerURL accepts ” (no banner) or an own-upload
// banner path, tolerating the absolute display URL the upload
// helper returns (origin stripped). Anything else is returned
// as-is for validEventBannerURL to reject — external hotlinks
// never land on an event card.
func normalizeEventBannerURL(raw string) string {
	raw = strings.TrimSpace(raw)
	if i := strings.Index(raw, "/uploads/banners/"); i > 0 {
		return raw[i:]
	}
	return raw
}

func validEventBannerURL(raw string) bool {
	if raw == "" {
		return true
	}
	const prefix = "/uploads/banners/"
	if !strings.HasPrefix(raw, prefix) {
		return false
	}
	name := strings.TrimPrefix(raw, prefix)
	dot := strings.LastIndex(name, ".")
	if dot != 32 {
		return false
	}
	for _, r := range name[:dot] {
		if !(r >= '0' && r <= '9' || r >= 'a' && r <= 'f') {
			return false
		}
	}
	switch name[dot+1:] {
	case "jpg", "png", "webp":
		return true
	}
	return false
}

// normalizeEventSlug canonicalises an admin-supplied category/genre
// (and the matching list filters): trim, lowercase, spaces and
// underscores become '-'. "Lomba Genre" and "lomba_genre" both land
// on "lomba-genre", so the catalogue never splits one group into
// spelling variants. Anything else is left as-is for validation to
// reject (admin writes) or simply match nothing (list filters).
func normalizeEventSlug(raw string) string {
	return strings.Map(func(r rune) rune {
		switch r {
		case ' ', '\t', '\n', '\r', '_':
			return '-'
		}
		return r
	}, strings.ToLower(strings.TrimSpace(raw)))
}

// validEventSlug reports whether s is a catalogue slug: lowercase
// [a-z0-9-], 1-60 chars. Genre may be empty (not genre-bound);
// category may not.
func validEventSlug(s string, allowEmpty bool) bool {
	if s == "" {
		return allowEmpty
	}
	if len(s) > 60 {
		return false
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-') {
			return false
		}
	}
	return true
}

// verifiedReadPredicate is the ONLY reading proof referral/event
// qualification counts (Batch A): a server-side heartbeat session
// that actually earned its read reward — >= 2 heartbeats, scroll
// >= 80%, session at least the minimum read duration for the
// chapter's word count (coins.MinReadDuration, re-derived here so
// a legacy/hand-written rewarded_at cannot fake it) — on a chapter
// the reader could legitimately read: published, not scheduled in
// the future, in a public non-taken-down novel, not their own
// book, and either free or unlocked by entitlement. Client-sent
// reading_progress.percent NEVER counts (it is a scroll position
// the client asserts, trivially forged), and a locked chapter the
// reader never unlocked never counts. Expects aliases rs/c/n and
// $1 = user_id.
const verifiedReadPredicate = `
	rs.rewarded_at IS NOT NULL
	AND rs.heartbeat_count >= 2
	AND rs.max_scroll_percent >= 80
	AND rs.rewarded_at >= rs.started_at
	    + make_interval(secs => GREATEST(60, CEIL(c.word_count * 30.0 / 1000)))
	AND c.is_published
	AND (c.scheduled_at IS NULL OR c.scheduled_at <= now())
	AND n.is_public AND n.takedown_at IS NULL
	AND (n.fanfic_of_novel_id IS NULL OR n.fanfic_status = 'accepted')
	AND n.author_id <> $1
	AND (NOT (c.is_locked OR c.unlock_cost_coins > 0)
	     OR EXISTS (SELECT 1 FROM chapter_unlocks cu
	                 WHERE cu.user_id = $1 AND cu.chapter_id = c.id))`

// eventProgress recomputes the caller's real progress inside the
// event window from activity tables — never from a client counter:
//   - read_chapters: distinct chapters finished with heartbeat
//     proof (verifiedReadPredicate)
//   - checkin_days: distinct check-in calendar days (user timezone)
//   - invite_friends: referrals that reached qualified/rewarded/capped
func eventProgress(ctx context.Context, q querier, userID, timezone string, ev coinEvent) (int, error) {
	var progress int
	var err error
	switch ev.EventType {
	case "read_chapters":
		// Heartbeat-verified finished chapters only (see
		// verifiedReadPredicate); client percent never counts.
		err = q.QueryRow(ctx,
			`SELECT COUNT(DISTINCT rs.chapter_id)
			   FROM reading_sessions rs
			   JOIN chapters c ON c.id = rs.chapter_id
			   JOIN novels n ON n.id = c.novel_id
			  WHERE rs.user_id = $1
			    AND rs.rewarded_at >= $2 AND rs.rewarded_at <= $3
			    AND `+verifiedReadPredicate,
			userID, ev.StartsAt, ev.EndsAt).Scan(&progress)
	case "checkin_days":
		err = q.QueryRow(ctx,
			`SELECT COUNT(DISTINCT (created_at AT TIME ZONE $4::text)::date)
			   FROM coin_ledger
			  WHERE user_id = $1 AND kind = 'checkin'
			    AND created_at >= $2 AND created_at <= $3`,
			userID, ev.StartsAt, ev.EndsAt, timezone).Scan(&progress)
	case "invite_friends":
		err = q.QueryRow(ctx,
			`SELECT COUNT(*) FROM referrals
			  WHERE referrer_id = $1 AND qualified_at >= $2 AND qualified_at <= $3`,
			userID, ev.StartsAt, ev.EndsAt).Scan(&progress)
	default:
		err = errors.New("economy: unknown event_type " + ev.EventType)
	}
	return progress, err
}

func userTimezone(ctx context.Context, q querier, userID string) (string, error) {
	var tz string
	err := q.QueryRow(ctx,
		`SELECT timezone FROM users WHERE id = $1`, userID).Scan(&tz)
	if err != nil {
		return defaultTimezone, err
	}
	if !validTimezoneName(tz) {
		return defaultTimezone, nil
	}
	return tz, nil
}

// eventFacet is one filter option on the Acara page: a category or
// genre slug present among active events, with its event count.
type eventFacet struct {
	Value string `json:"value"`
	Count int64  `json:"count"`
}

// claimableCandidateCap bounds the status=claimable scan: progress
// is recomputed per event from activity tables (eventProgress), so
// it cannot be a SQL predicate. The handler scans at most this many
// ongoing, unclaimed candidates (already q/category/genre-filtered
// and sorted), keeps those whose progress reached the target, then
// paginates in Go. With more than 500 simultaneous claimable
// candidates `total` counts only the scanned window — far beyond
// any realistic catalogue, and the alternative (a progress query
// per event in the whole table) is the abuse-shaped one.
const claimableCandidateCap = 500

// listCoinEvents: GET /coins/events — the Acara catalogue. Only
// active events, filterable so a page full of dynamic events
// (coin quests, per-genre writing contests, ...) stays navigable:
//
//	q         substring search (ILIKE) over title_id/title_en,
//	          description_id/description_en, category, genre
//	category  exact category slug (normalised like admin writes)
//	genre     exact genre slug (normalised likewise)
//	status    all (default) | ongoing (starts<=now<=ends) |
//	          upcoming (starts>now) | ended (ends<now, pure — the
//	          Event page "Berakhir" tab) | done (ends<now OR already
//	          claimed by the caller) | claimable (ongoing, not
//	          yet claimed, server progress >= target)
//	sort      recommended (default: ongoing ending soonest, then
//	          upcoming starting soonest, then finished) |
//	          ending | starting | newest | reward
//	limit     page size, default 12, clamped to 1..50
//	offset    default 0, clamped to >= 0
//
// Unknown status/sort (or a non-numeric limit/offset) is a 400.
// Response: {events, total, limit, offset, facets:{categories,
// genres}}. Facets count ALL active events, ignoring every filter,
// so the filter options stay stable while the user narrows down;
// empty genre is excluded. Progress is computed only for the
// returned page (claimable excepted: its candidates all need it).
func (s *server) listCoinEvents(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	ctx := r.Context()
	query := r.URL.Query()

	status := query.Get("status")
	if status == "" {
		status = "all"
	}
	switch status {
	case "all", "ongoing", "upcoming", "claimable", "done", "ended":
	default:
		writeError(w, http.StatusBadRequest, "invalid_status")
		return
	}
	sortBy := query.Get("sort")
	if sortBy == "" {
		sortBy = "recommended"
	}
	var orderBy string
	switch sortBy {
	case "recommended":
		orderBy = `CASE
			WHEN e.starts_at <= now() AND e.ends_at >= now() THEN 0
			WHEN e.starts_at > now() THEN 1
			ELSE 2 END ASC,
			CASE WHEN e.starts_at <= now() AND e.ends_at >= now()
			     THEN e.ends_at END ASC NULLS LAST,
			CASE WHEN e.starts_at > now()
			     THEN e.starts_at END ASC NULLS LAST,
			CASE WHEN e.ends_at < now()
			     THEN e.ends_at END DESC NULLS LAST,
			e.created_at DESC, e.id ASC`
	case "ending":
		orderBy = `e.ends_at ASC, e.starts_at ASC, e.id ASC`
	case "starting":
		orderBy = `e.starts_at ASC, e.ends_at ASC, e.id ASC`
	case "newest":
		orderBy = `e.created_at DESC, e.id ASC`
	case "reward":
		orderBy = `e.reward_coins DESC, e.ends_at ASC, e.id ASC`
	default:
		writeError(w, http.StatusBadRequest, "invalid_sort")
		return
	}
	limit := 12
	if v := query.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_query")
			return
		}
		limit = min(max(n, 1), 50)
	}
	offset := 0
	if v := query.Get("offset"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_query")
			return
		}
		offset = max(n, 0)
	}

	tz, err := userTimezone(ctx, s.pool, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}

	// Filter args come first; the caller id (claimed EXISTS) is
	// appended after them so the COUNT query — which only needs
	// the caller for status=done — can pass just the args its
	// WHERE actually references (an unreferenced parameter has
	// no inferable type in PostgreSQL).
	args := []any{}
	arg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	conds := []string{"e.is_active"}
	if q := strings.TrimSpace(query.Get("q")); q != "" {
		// Escape LIKE wildcards so q is a literal substring.
		esc := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
		p := arg("%" + esc.Replace(q) + "%")
		conds = append(conds, `(e.title_id ILIKE `+p+
			` OR e.title_en ILIKE `+p+
			` OR e.description_id ILIKE `+p+
			` OR e.description_en ILIKE `+p+
			` OR e.category ILIKE `+p+
			` OR e.genre ILIKE `+p+`)`)
	}
	if category := normalizeEventSlug(query.Get("category")); category != "" {
		conds = append(conds, `e.category = `+arg(category))
	}
	if genre := normalizeEventSlug(query.Get("genre")); genre != "" {
		conds = append(conds, `e.genre = `+arg(genre))
	}
	callerPh := arg(u.ID)
	claimed := `EXISTS (SELECT 1 FROM coin_event_claims c
	                     WHERE c.event_id = e.id AND c.user_id = ` +
		callerPh + `)`
	joined := `EXISTS (SELECT 1 FROM coin_event_participants p
	                    WHERE p.event_id = e.id AND p.user_id = ` +
		callerPh + `)`
	switch status {
	case "ongoing":
		conds = append(conds, `e.starts_at <= now() AND e.ends_at >= now()`)
	case "upcoming":
		conds = append(conds, `e.starts_at > now()`)
	case "ended":
		conds = append(conds, `e.ends_at < now()`)
	case "done":
		conds = append(conds, `(e.ends_at < now() OR `+claimed+`)`)
	case "claimable":
		conds = append(conds,
			`e.starts_at <= now() AND e.ends_at >= now() AND NOT `+claimed)
	}
	where := strings.Join(conds, " AND ")
	selectSQL := `SELECT ` + coinEventCols + `, ` + claimed + `, ` + joined + `
		   FROM coin_events e
		  WHERE ` + where + `
		  ORDER BY ` + orderBy

	scanRows := func(rows pgx.Rows) ([]coinEvent, error) {
		defer rows.Close()
		events := []coinEvent{}
		for rows.Next() {
			var ev coinEvent
			if err := rows.Scan(&ev.ID, &ev.TitleID, &ev.TitleEN,
				&ev.DescriptionID, &ev.DescriptionEN, &ev.EventType,
				&ev.Category, &ev.Genre, &ev.BannerURL, &ev.Target,
				&ev.RewardCoins, &ev.StartsAt, &ev.EndsAt, &ev.IsActive,
				&ev.MaxClaims, &ev.ClaimsCount, &ev.ParticipantsCount,
				&ev.Claimed, &ev.Joined); err != nil {
				return nil, err
			}
			events = append(events, ev)
		}
		return events, rows.Err()
	}

	var events []coinEvent
	var total int64
	if status == "claimable" {
		rows, err := s.pool.Query(ctx,
			selectSQL+` LIMIT `+strconv.Itoa(claimableCandidateCap), args...)
		if err != nil {
			s.serverError(w, err)
			return
		}
		candidates, err := scanRows(rows)
		if err != nil {
			s.serverError(w, err)
			return
		}
		ready := []coinEvent{}
		for i := range candidates {
			progress, err := eventProgress(ctx, s.pool, u.ID, tz, candidates[i])
			if err != nil {
				s.serverError(w, err)
				return
			}
			if progress >= candidates[i].Target {
				candidates[i].Progress = progress
				ready = append(ready, candidates[i])
			}
		}
		total = int64(len(ready))
		events = []coinEvent{}
		if offset < len(ready) {
			events = ready[offset:min(offset+limit, len(ready))]
		}
	} else {
		// Only status=done/claimable reference the caller arg in
		// WHERE (claimable takes the other branch above).
		countArgs := args
		if status != "done" {
			countArgs = args[:len(args)-1]
		}
		if err := s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM coin_events e WHERE `+where,
			countArgs...).Scan(&total); err != nil {
			s.serverError(w, err)
			return
		}
		rows, err := s.pool.Query(ctx,
			selectSQL+` LIMIT `+arg(limit)+` OFFSET `+arg(offset), args...)
		if err != nil {
			s.serverError(w, err)
			return
		}
		page, err := scanRows(rows)
		if err != nil {
			s.serverError(w, err)
			return
		}
		events = page
		for i := range events {
			progress, err := eventProgress(ctx, s.pool, u.ID, tz, events[i])
			if err != nil {
				s.serverError(w, err)
				return
			}
			events[i].Progress = progress
		}
	}

	// Facets ignore every filter (see header): stable options.
	facets := map[string][]eventFacet{}
	for name, facetSQL := range map[string]string{
		"categories": `SELECT category, COUNT(*) FROM coin_events
		                WHERE is_active
		                GROUP BY category
		                ORDER BY COUNT(*) DESC, category ASC`,
		"genres": `SELECT genre, COUNT(*) FROM coin_events
		            WHERE is_active AND genre <> ''
		            GROUP BY genre
		            ORDER BY COUNT(*) DESC, genre ASC`,
	} {
		rows, err := s.pool.Query(ctx, facetSQL)
		if err != nil {
			s.serverError(w, err)
			return
		}
		list := []eventFacet{}
		for rows.Next() {
			var f eventFacet
			if err := rows.Scan(&f.Value, &f.Count); err != nil {
				rows.Close()
				s.serverError(w, err)
				return
			}
			list = append(list, f)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			s.serverError(w, err)
			return
		}
		facets[name] = list
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"events": events, "total": total, "limit": limit, "offset": offset,
		"facets": facets,
	})
}

// joinCoinEvent: POST /coins/events/{id}/join — "Bergabung" on
// the Event page. Idempotent (UNIQUE event+user, ON CONFLICT DO
// NOTHING): joining twice returns the same joined state, never a
// duplicate or an error. Upcoming events may be joined early;
// ended or inactive events reject. Staff never join (route-level
// rejectStaff + the same self-dealing rule as claiming).
func (s *server) joinCoinEvent(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if isAdmin(u) {
		writeError(w, http.StatusForbidden, "staff_cannot_join_event")
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	ctx := r.Context()
	ev, err := scanCoinEvent(s.pool.QueryRow(ctx,
		`SELECT `+coinEventCols+` FROM coin_events e WHERE e.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	switch eventWindowState(ev.IsActive, ev.StartsAt, ev.EndsAt, time.Now()) {
	case "inactive":
		writeError(w, http.StatusConflict, "event_inactive")
		return
	case "ended":
		writeError(w, http.StatusConflict, "event_ended")
		return
	}
	// not_started is fine: joining early is the point of the
	// "Mendatang" tab.
	if _, err := s.pool.Exec(ctx,
		`INSERT INTO coin_event_participants (event_id, user_id)
		 VALUES ($1, $2) ON CONFLICT (event_id, user_id) DO NOTHING`,
		ev.ID, u.ID); err != nil {
		s.serverError(w, err)
		return
	}
	var participants int64
	if err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM coin_event_participants WHERE event_id = $1`,
		ev.ID).Scan(&participants); err != nil {
		s.serverError(w, err)
		return
	}
	ev.Joined = true
	ev.ParticipantsCount = participants
	writeJSON(w, http.StatusOK, map[string]any{
		"event": ev, "joined": true, "participants_count": participants,
	})
}

// claimCoinEvent: POST /coins/events/{id}/claim. The event row is
// locked so the max_claims cap and the once-per-user claim cannot
// race; claim row + event_reward grant commit together.
func (s *server) claimCoinEvent(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	// Staff may not claim coin events (Batch A): events are a
	// reader promotion, and an employee/owner claiming an event
	// they created (or can patch) is self-dealing with minted
	// coins. No exceptions for the owner either.
	if isAdmin(u) {
		writeError(w, http.StatusForbidden, "staff_cannot_claim_event")
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	ev, err := scanCoinEvent(tx.QueryRow(ctx,
		`SELECT `+coinEventCols+` FROM coin_events e WHERE e.id = $1 FOR UPDATE OF e`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	switch eventWindowState(ev.IsActive, ev.StartsAt, ev.EndsAt, time.Now()) {
	case "inactive":
		writeError(w, http.StatusConflict, "event_inactive")
		return
	case "not_started":
		writeError(w, http.StatusConflict, "event_not_started")
		return
	case "ended":
		writeError(w, http.StatusConflict, "event_ended")
		return
	}
	var alreadyClaimed bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM coin_event_claims
		                 WHERE event_id = $1 AND user_id = $2)`,
		ev.ID, u.ID).Scan(&alreadyClaimed); err != nil {
		s.serverError(w, err)
		return
	}
	if alreadyClaimed {
		writeError(w, http.StatusConflict, "event_already_claimed")
		return
	}
	// Recount under the event row lock: the count in the locking
	// SELECT may predate a concurrent claim that just committed.
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM coin_event_claims WHERE event_id = $1`,
		ev.ID).Scan(&ev.ClaimsCount); err != nil {
		s.serverError(w, err)
		return
	}
	if ev.MaxClaims != nil && ev.ClaimsCount >= int64(*ev.MaxClaims) {
		writeError(w, http.StatusConflict, "event_fully_claimed")
		return
	}
	tz, err := userTimezone(ctx, tx, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	progress, err := eventProgress(ctx, tx, u.ID, tz, ev)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if progress < ev.Target {
		writeErrorFields(w, http.StatusConflict, "event_target_not_reached",
			map[string]any{"progress": progress, "target": ev.Target})
		return
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO coin_event_claims (event_id, user_id, reward_coins)
		 VALUES ($1, $2, $3)`, ev.ID, u.ID, ev.RewardCoins); err != nil {
		s.serverError(w, err)
		return
	}
	balance, _, err := grantCoinsTx(ctx, tx, u.ID, int64(ev.RewardCoins),
		"event_reward", "event:"+ev.ID+":"+u.ID, "coin_event", ev.ID,
		map[string]any{"event_type": ev.EventType, "target": ev.Target})
	if err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	ev.Progress = progress
	ev.Claimed = true
	ev.ClaimsCount++
	_, paid, free, err := coinBalanceSplit(ctx, s.pool, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"event": ev, "reward_coins": ev.RewardCoins, "balance": balance,
		"paid_balance": paid, "free_balance": free,
	})
}

// --- Admin coin events ----------------------------------------------------

type coinEventBody struct {
	TitleID       *string    `json:"title_id"`
	TitleEN       *string    `json:"title_en"`
	DescriptionID *string    `json:"description_id"`
	DescriptionEN *string    `json:"description_en"`
	EventType     *string    `json:"event_type"`
	Category      *string    `json:"category"`   // slug; POST default 'koin'
	Genre         *string    `json:"genre"`      // slug or '' (not genre-bound)
	BannerURL     *string    `json:"banner_url"` // '' or own-upload banner path
	Target        *int       `json:"target"`
	RewardCoins   *int       `json:"reward_coins"`
	StartsAt      *time.Time `json:"starts_at"`
	EndsAt        *time.Time `json:"ends_at"`
	IsActive      *bool      `json:"is_active"`
	MaxClaims     *int       `json:"max_claims"` // null/absent: PATCH keeps, POST unlimited
}

func validCoinEvent(ev coinEvent) bool { return validCoinEventCap(ev, maxEventRewardCoins) }

func validCoinEventCap(ev coinEvent, rewardCap int) bool {
	if strings.TrimSpace(ev.TitleID) == "" || len(ev.TitleID) > 200 ||
		strings.TrimSpace(ev.TitleEN) == "" || len(ev.TitleEN) > 200 ||
		len(ev.DescriptionID) > 2000 || len(ev.DescriptionEN) > 2000 {
		return false
	}
	switch ev.EventType {
	case "read_chapters", "checkin_days", "invite_friends":
	default:
		return false
	}
	if !validEventSlug(ev.Category, false) ||
		!validEventSlug(ev.Genre, true) {
		return false
	}
	if !validEventBannerURL(ev.BannerURL) {
		return false
	}
	if ev.Target < 1 || ev.Target > 100000 ||
		ev.RewardCoins < 1 || ev.RewardCoins > rewardCap {
		return false
	}
	if ev.MaxClaims != nil && *ev.MaxClaims < 1 {
		return false
	}
	return ev.EndsAt.After(ev.StartsAt)
}

// listAdminCoinEvents: GET /admin/coin-events (admin + super_admin).
func (s *server) listAdminCoinEvents(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaff(w, u) {
		return
	}
	limit, ok := parseAdminLimit(w, r, 100, 200)
	if !ok {
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT `+coinEventCols+` FROM coin_events e
		  ORDER BY e.created_at DESC LIMIT $1`, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	events := []coinEvent{}
	for rows.Next() {
		ev, err := scanCoinEvent(rows)
		if err != nil {
			s.serverError(w, err)
			return
		}
		events = append(events, ev)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}

// createAdminCoinEvent: POST /admin/coin-events, audited.
// Owner-only (Batch A): an event mints coins, so creating one is
// a balance-touching action like coin adjust — employees may list
// events but never create or patch them.
func (s *server) createAdminCoinEvent(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !isSuperAdmin(u) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	var body coinEventBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	ev := coinEvent{IsActive: true, Category: "koin"}
	applyCoinEventBody(&ev, body)
	if body.TitleEN == nil {
		ev.TitleEN = ev.TitleID
	}
	if body.DescriptionEN == nil {
		ev.DescriptionEN = ev.DescriptionID
	}
	if !validCoinEventCap(ev, s.loadCoinRates(r.Context()).EventRewardMaxCoins) {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	err = tx.QueryRow(ctx,
		`INSERT INTO coin_events
		   (title_id, title_en, description_id, description_en, event_type,
		    category, genre, banner_url, target, reward_coins, starts_at,
		    ends_at, is_active, max_claims, created_by)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		 RETURNING id::text`,
		ev.TitleID, ev.TitleEN, ev.DescriptionID, ev.DescriptionEN, ev.EventType,
		ev.Category, ev.Genre, ev.BannerURL, ev.Target, ev.RewardCoins,
		ev.StartsAt, ev.EndsAt, ev.IsActive, ev.MaxClaims, u.ID).Scan(&ev.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if err := auditAdminTx(ctx, tx, u.ID, "coin_event.create", "coin_event", ev.ID,
		map[string]any{"event_type": ev.EventType, "category": ev.Category,
			"genre": ev.Genre, "target": ev.Target,
			"reward_coins": ev.RewardCoins}); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"event": ev})
}

// patchAdminCoinEvent: PATCH /admin/coin-events/{id}, audited,
// owner-only like create (raising a reward mints coins).
// Fields present in the body replace; max_claims can be raised but
// not cleared back to unlimited through PATCH (send a huge number).
func (s *server) patchAdminCoinEvent(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !isSuperAdmin(u) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	var body coinEventBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	ev, err := scanCoinEvent(tx.QueryRow(ctx,
		`SELECT `+coinEventCols+` FROM coin_events e WHERE e.id = $1 FOR UPDATE OF e`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "event_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	applyCoinEventBody(&ev, body)
	if !validCoinEventCap(ev, s.loadCoinRates(r.Context()).EventRewardMaxCoins) {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if _, err := tx.Exec(ctx,
		`UPDATE coin_events SET title_id=$2, title_en=$3, description_id=$4,
		   description_en=$5, event_type=$6, category=$7, genre=$8,
		   banner_url=$9, target=$10, reward_coins=$11, starts_at=$12,
		   ends_at=$13, is_active=$14, max_claims=$15, updated_at=now()
		  WHERE id=$1`,
		ev.ID, ev.TitleID, ev.TitleEN, ev.DescriptionID, ev.DescriptionEN,
		ev.EventType, ev.Category, ev.Genre, ev.BannerURL, ev.Target,
		ev.RewardCoins, ev.StartsAt, ev.EndsAt, ev.IsActive,
		ev.MaxClaims); err != nil {
		s.serverError(w, err)
		return
	}
	if err := auditAdminTx(ctx, tx, u.ID, "coin_event.patch", "coin_event", ev.ID,
		map[string]any{"is_active": ev.IsActive, "category": ev.Category,
			"genre": ev.Genre, "target": ev.Target,
			"reward_coins": ev.RewardCoins}); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"event": ev})
}

func applyCoinEventBody(ev *coinEvent, body coinEventBody) {
	if body.TitleID != nil {
		ev.TitleID = strings.TrimSpace(*body.TitleID)
	}
	if body.TitleEN != nil {
		ev.TitleEN = strings.TrimSpace(*body.TitleEN)
	}
	if body.DescriptionID != nil {
		ev.DescriptionID = *body.DescriptionID
	}
	if body.DescriptionEN != nil {
		ev.DescriptionEN = *body.DescriptionEN
	}
	if body.EventType != nil {
		ev.EventType = *body.EventType
	}
	if body.Category != nil {
		ev.Category = normalizeEventSlug(*body.Category)
	}
	if body.Genre != nil {
		ev.Genre = normalizeEventSlug(*body.Genre)
	}
	if body.BannerURL != nil {
		ev.BannerURL = normalizeEventBannerURL(*body.BannerURL)
	}
	if body.Target != nil {
		ev.Target = *body.Target
	}
	if body.RewardCoins != nil {
		ev.RewardCoins = *body.RewardCoins
	}
	if body.StartsAt != nil {
		ev.StartsAt = *body.StartsAt
	}
	if body.EndsAt != nil {
		ev.EndsAt = *body.EndsAt
	}
	if body.IsActive != nil {
		ev.IsActive = *body.IsActive
	}
	if body.MaxClaims != nil {
		ev.MaxClaims = body.MaxClaims
	}
}

// --- Referrals ------------------------------------------------------------

// ensureReferralCode returns the user's code, generating and storing
// one on first use. Collision on the UNIQUE index retries with a
// fresh code; each attempt is its own statement so a 23505 cannot
// poison a surrounding transaction (there is none here).
func (s *server) ensureReferralCode(ctx context.Context, userID string) (string, error) {
	var code *string
	err := s.pool.QueryRow(ctx,
		`SELECT referral_code FROM users WHERE id = $1`, userID).Scan(&code)
	if err != nil {
		return "", err
	}
	if code != nil && *code != "" {
		return *code, nil
	}
	for attempt := 0; attempt < 8; attempt++ {
		candidate, err := newReferralCode()
		if err != nil {
			return "", err
		}
		tag, err := s.pool.Exec(ctx,
			`UPDATE users SET referral_code = $2
			  WHERE id = $1 AND referral_code IS NULL`, userID, candidate)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				continue // code taken by someone else; mint another
			}
			return "", err
		}
		if tag.RowsAffected() == 1 {
			return candidate, nil
		}
		// Lost a race with ourselves: re-read the winner.
		err = s.pool.QueryRow(ctx,
			`SELECT referral_code FROM users WHERE id = $1`, userID).Scan(&code)
		if err != nil {
			return "", err
		}
		if code != nil && *code != "" {
			return *code, nil
		}
	}
	return "", errors.New("economy: could not mint a referral code")
}

// refereeActivity counts the qualification signals for one account:
// finished chapters (same definition as read_chapters events) and
// distinct check-in days (user timezone), all-time.
func refereeActivity(ctx context.Context, q querier, userID, timezone string) (chapters, checkinDays int, err error) {
	err = q.QueryRow(ctx,
		`SELECT
		   (SELECT COUNT(DISTINCT rs.chapter_id)
		      FROM reading_sessions rs
		      JOIN chapters c ON c.id = rs.chapter_id
		      JOIN novels n ON n.id = c.novel_id
		     WHERE rs.user_id = $1 AND `+verifiedReadPredicate+`),
		   (SELECT COUNT(DISTINCT (created_at AT TIME ZONE $2::text)::date)
		      FROM coin_ledger WHERE user_id = $1 AND kind = 'checkin')`,
		userID, timezone).Scan(&chapters, &checkinDays)
	return chapters, checkinDays, err
}

// qualifyReferral lazily settles one pending referral: if the referee
// now passes referralQualifies, both sides are paid once (ledger
// referral_reward, idempotent per referral) unless the referrer hit
// the daily/total cap — then the row is marked 'capped' and NEITHER
// side is paid. Safe to call repeatedly and concurrently: the row
// lock + status check + idempotency keys make replays no-ops.
func (s *server) qualifyReferral(ctx context.Context, referralID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var referrerID, refereeID, status string
	err = tx.QueryRow(ctx,
		`SELECT referrer_id::text, referee_id::text, status
		   FROM referrals WHERE id = $1 FOR UPDATE`, referralID).
		Scan(&referrerID, &refereeID, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if status != "pending" {
		return tx.Commit(ctx)
	}

	var verifiedAt *time.Time
	var createdAt time.Time
	var refereeTZ string
	if err := tx.QueryRow(ctx,
		`SELECT email_verified_at, created_at, timezone
		   FROM users WHERE id = $1`, refereeID).
		Scan(&verifiedAt, &createdAt, &refereeTZ); err != nil {
		return err
	}
	if !validTimezoneName(refereeTZ) {
		refereeTZ = defaultTimezone
	}
	chapters, checkinDays, err := refereeActivity(ctx, tx, refereeID, refereeTZ)
	if err != nil {
		return err
	}
	if !referralQualifies(verifiedAt != nil, time.Since(createdAt), chapters, checkinDays) {
		return tx.Commit(ctx) // still pending; a later GET/check-in retries
	}

	// Lock BOTH balance rows (in ID order, so two referrals
	// qualifying concurrently in opposite directions cannot
	// deadlock) BEFORE counting rewarded rows: two referees of the
	// same referrer qualifying at once cannot both slip under the
	// cap, because counting happens after the referrer lock is held
	// and grantCoinsTx re-takes locks we already own.
	lockOrder := []string{referrerID, refereeID}
	if lockOrder[0] > lockOrder[1] {
		lockOrder[0], lockOrder[1] = lockOrder[1], lockOrder[0]
	}
	for _, uid := range lockOrder {
		if _, err := tx.Exec(ctx,
			`INSERT INTO coin_balances (user_id, balance) VALUES ($1, 0)
			 ON CONFLICT (user_id) DO NOTHING`, uid); err != nil {
			return err
		}
		var lockedBalance int64
		if err := tx.QueryRow(ctx,
			`SELECT balance FROM coin_balances WHERE user_id = $1 FOR UPDATE`,
			uid).Scan(&lockedBalance); err != nil {
			return err
		}
	}
	var rewardedToday, rewardedTotal int
	if err := tx.QueryRow(ctx,
		`SELECT
		   COUNT(*) FILTER (WHERE (rewarded_at AT TIME ZONE 'Asia/Jakarta')::date
		                          = (now() AT TIME ZONE 'Asia/Jakarta')::date),
		   COUNT(*)
		 FROM referrals WHERE referrer_id = $1 AND status = 'rewarded'`,
		referrerID).Scan(&rewardedToday, &rewardedTotal); err != nil {
		return err
	}

	if !referralRewardAllowed(rewardedToday, rewardedTotal) {
		if _, err := tx.Exec(ctx,
			`UPDATE referrals SET status = 'capped', qualified_at = now(),
			        updated_at = now() WHERE id = $1`, referralID); err != nil {
			return err
		}
		return tx.Commit(ctx)
	}
	rates := s.loadCoinRates(ctx)
	if rates.ReferralInviterCoins > 0 {
		if _, _, err := grantCoinsTx(ctx, tx, referrerID, int64(rates.ReferralInviterCoins),
			"referral_reward", "referral:referrer:"+referralID, "referral", referralID,
			map[string]any{"role": "referrer", "referee_id": refereeID}); err != nil {
			return err
		}
	}
	if rates.ReferralInviteeCoins > 0 {
		if _, _, err := grantCoinsTx(ctx, tx, refereeID, int64(rates.ReferralInviteeCoins),
			"referral_reward", "referral:referee:"+referralID, "referral", referralID,
			map[string]any{"role": "referee", "referrer_id": referrerID}); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx,
		`UPDATE referrals SET status = 'rewarded', qualified_at = now(),
		        rewarded_at = now(), updated_at = now() WHERE id = $1`,
		referralID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// qualifyPendingReferrals settles every pending referral touching
// the user (as referee — their own activity may now qualify — and as
// referrer, so their invite list pays out without the friend needing
// to open the app). Best-effort: failures are logged by omission and
// retried on the next call; the GET response must not 500 because a
// lazy settlement hiccuped.
func (s *server) qualifyPendingReferrals(ctx context.Context, userID string) {
	rows, err := s.pool.Query(ctx,
		`SELECT id::text FROM referrals
		  WHERE status = 'pending' AND (referrer_id = $1 OR referee_id = $1)
		  ORDER BY created_at ASC LIMIT 100`, userID)
	if err != nil {
		return
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()
	for _, id := range ids {
		_ = s.qualifyReferral(ctx, id)
	}
}

type referralHistoryEntry struct {
	RefereeName string     `json:"referee_name"`
	Status      string     `json:"status"`
	CreatedAt   time.Time  `json:"created_at"`
	QualifiedAt *time.Time `json:"qualified_at"`
	RewardedAt  *time.Time `json:"rewarded_at"`
}

// myReferral: GET /me/referral — own code/link, stats, invite
// history. Runs lazy qualification first so rewards land here.
func (s *server) myReferral(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	ctx := r.Context()
	s.qualifyPendingReferrals(ctx, u.ID)
	code, err := s.ensureReferralCode(ctx, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	var invited, pending, rewarded, capped int64
	if err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*),
		        COUNT(*) FILTER (WHERE status = 'pending'),
		        COUNT(*) FILTER (WHERE status = 'rewarded'),
		        COUNT(*) FILTER (WHERE status = 'capped')
		   FROM referrals WHERE referrer_id = $1`, u.ID).
		Scan(&invited, &pending, &rewarded, &capped); err != nil {
		s.serverError(w, err)
		return
	}
	rows, err := s.pool.Query(ctx,
		`SELECT ru.display_name, rf.status, rf.created_at,
		        rf.qualified_at, rf.rewarded_at
		   FROM referrals rf JOIN users ru ON ru.id = rf.referee_id
		  WHERE rf.referrer_id = $1
		  ORDER BY rf.created_at DESC LIMIT 100`, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	history := []referralHistoryEntry{}
	for rows.Next() {
		var h referralHistoryEntry
		if err := rows.Scan(&h.RefereeName, &h.Status, &h.CreatedAt,
			&h.QualifiedAt, &h.RewardedAt); err != nil {
			s.serverError(w, err)
			return
		}
		history = append(history, h)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"code":      code,
		"link_path": "/register?ref=" + code,
		"stats": map[string]any{
			"invited": invited, "pending": pending,
			"rewarded": rewarded, "capped": capped,
			"coins_earned":    rewarded * int64(s.loadCoinRates(r.Context()).ReferralInviterCoins),
			"reward_referrer": s.loadCoinRates(r.Context()).ReferralInviterCoins,
			"reward_referee":  s.loadCoinRates(r.Context()).ReferralInviteeCoins,
			"daily_cap":       referralDailyCap,
			"total_cap":       referralTotalCap,
		},
		"history": history,
	})
}

// --- Streak + timezone ----------------------------------------------------

type streakDay struct {
	Date    string `json:"date"`
	Checked bool   `json:"checked"`
}

type streakView struct {
	CurrentStreak   int         `json:"current_streak"`
	LongestStreak   int         `json:"longest_streak"`
	TodayCheckedIn  bool        `json:"today_checked_in"`
	LastCheckinDate *string     `json:"last_checkin_date"`
	Calendar        []streakDay `json:"calendar"`
	NextBonus       struct {
		AtDay int   `json:"at_day"`
		Coins int64 `json:"coins"`
	} `json:"next_bonus"`
	Timezone string `json:"timezone"`
}

// buildStreakView assembles the GET/check-in response: effective
// (lapse-aware) current streak, a 35-day calendar ending today in
// the user's timezone from check-in ledger dates, and the next bonus.
func (s *server) buildStreakView(ctx context.Context, userID, tz string) (streakView, error) {
	loc := loadTimezone(tz)
	today := dateIn(time.Now(), loc)
	var view streakView
	view.Timezone = tz

	var storedCurrent, longest int
	var lastDate *time.Time
	err := s.pool.QueryRow(ctx,
		`SELECT current_streak, longest_streak, last_checkin_date
		   FROM user_streaks WHERE user_id = $1`, userID).
		Scan(&storedCurrent, &longest, &lastDate)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return view, err
	}
	last := ""
	if lastDate != nil {
		last = lastDate.Format("2006-01-02")
		view.LastCheckinDate = &last
	}
	view.CurrentStreak = effectiveStreak(storedCurrent, last, today)
	view.LongestStreak = longest
	view.TodayCheckedIn = last == today
	atDay, _ := nextStreakBonus(view.CurrentStreak)
	bonus := streakBonusFor(atDay, s.loadCoinRates(ctx))
	view.NextBonus.AtDay = atDay
	view.NextBonus.Coins = bonus

	checked := map[string]bool{}
	rows, err := s.pool.Query(ctx,
		`SELECT DISTINCT (created_at AT TIME ZONE $2::text)::date::text
		   FROM coin_ledger
		  WHERE user_id = $1 AND kind = 'checkin'
		    AND created_at >= now() - interval '40 days'`, userID, tz)
	if err != nil {
		return view, err
	}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			rows.Close()
			return view, err
		}
		checked[d] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return view, err
	}
	if last != "" {
		checked[last] = true // streak row is authoritative for its date
	}
	nowLocal := time.Now().In(loc)
	view.Calendar = make([]streakDay, 0, 35)
	for i := 34; i >= 0; i-- {
		d := nowLocal.AddDate(0, 0, -i).Format("2006-01-02")
		view.Calendar = append(view.Calendar, streakDay{Date: d, Checked: checked[d]})
	}
	return view, nil
}

// myStreak: GET /me/streak.
func (s *server) myStreak(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	ctx := r.Context()
	tz, err := userTimezone(ctx, s.pool, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	view, err := s.buildStreakView(ctx, u.ID, tz)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, view)
}

type timezoneBody struct {
	Timezone string `json:"timezone"`
}

// patchMyTimezone: PATCH /me/timezone {timezone} (IANA name).
func (s *server) patchMyTimezone(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body timezoneBody
	if !decodeStrict(w, r, &body, 4096, false) {
		return
	}
	if !validTimezoneName(body.Timezone) {
		writeError(w, http.StatusBadRequest, "invalid_timezone")
		return
	}
	if _, err := s.pool.Exec(r.Context(),
		`UPDATE users SET timezone = $2, updated_at = now() WHERE id = $1`,
		u.ID, body.Timezone); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"timezone": body.Timezone})
}

// --- Admin dashboard ------------------------------------------------------

// adminDashboard: GET /admin/dashboard (admin + super_admin). Totals,
// a 14-day registration/order series (Asia/Jakarta calendar days),
// and the newest items in each work queue. Read-only; the detailed
// queues stay on their own endpoints (/admin/overview, /admin/reports,
// /admin/coin-orders, ...).
func (s *server) adminDashboard(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaff(w, u) {
		return
	}
	ctx := r.Context()
	var totals struct {
		Users              int64 `json:"users"`
		Novels             int64 `json:"novels"`
		Chapters           int64 `json:"chapters"`
		CoinsInCirculation int64 `json:"coins_in_circulation"`
		OrdersPaid         int64 `json:"orders_paid"`
		OrdersPaidIDR      int64 `json:"orders_paid_idr"`
		EventsActive       int64 `json:"events_active"`
		ReportsOpen        int64 `json:"reports_open"`
		DisputesOpen       int64 `json:"disputes_open"`
		AbuseFlagsOpen     int64 `json:"abuse_flags_open"`
	}
	err := s.pool.QueryRow(ctx,
		`SELECT
		   (SELECT COUNT(*) FROM users WHERE id <> $1),
		   (SELECT COUNT(*) FROM novels),
		   (SELECT COUNT(*) FROM chapters WHERE is_published),
		   (SELECT COALESCE(SUM(balance), 0) FROM coin_balances
		     WHERE user_id <> $1),
		   (SELECT COUNT(*) FROM coin_orders WHERE status IN ('paid', 'refunded')),
		   (SELECT COALESCE(SUM(price_idr), 0) FROM coin_orders
		     WHERE status = 'paid'),
		   (SELECT COUNT(*) FROM coin_events
		     WHERE is_active AND starts_at <= now() AND ends_at >= now()),
		   (SELECT COUNT(*) FROM reports WHERE status = 'open'),
		   (SELECT COUNT(*) FROM contracts WHERE status = 'disputed')
		     + (SELECT COUNT(*) FROM cover_contracts WHERE status = 'disputed')
		     + (SELECT COUNT(*) FROM audiobook_projects WHERE status = 'disputed'),
		   (SELECT COUNT(*) FROM coin_abuse_flags WHERE status = 'open')`,
		coins.PlatformUserID).
		Scan(&totals.Users, &totals.Novels, &totals.Chapters,
			&totals.CoinsInCirculation, &totals.OrdersPaid, &totals.OrdersPaidIDR,
			&totals.EventsActive, &totals.ReportsOpen, &totals.DisputesOpen,
			&totals.AbuseFlagsOpen)
	if err != nil {
		s.serverError(w, err)
		return
	}

	type seriesDay struct {
		Date          string `json:"date"`
		Registrations int64  `json:"registrations"`
		OrdersPaid    int64  `json:"orders_paid"`
		RevenueIDR    int64  `json:"revenue_idr"`
	}
	series := []seriesDay{}
	rows, err := s.pool.Query(ctx,
		`WITH days AS (
		   SELECT generate_series(
		     (now() AT TIME ZONE 'Asia/Jakarta')::date - 13,
		     (now() AT TIME ZONE 'Asia/Jakarta')::date,
		     interval '1 day')::date AS day)
		 SELECT d.day::text,
		   (SELECT COUNT(*) FROM users u
		     WHERE (u.created_at AT TIME ZONE 'Asia/Jakarta')::date = d.day
		       AND u.id <> $1),
		   (SELECT COUNT(*) FROM coin_orders o
		     WHERE o.paid_at IS NOT NULL
		       AND (o.paid_at AT TIME ZONE 'Asia/Jakarta')::date = d.day),
		   (SELECT COALESCE(SUM(o.price_idr), 0) FROM coin_orders o
		     WHERE o.status = 'paid' AND o.paid_at IS NOT NULL
		       AND (o.paid_at AT TIME ZONE 'Asia/Jakarta')::date = d.day)
		 FROM days d ORDER BY d.day ASC`, coins.PlatformUserID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	for rows.Next() {
		var d seriesDay
		if err := rows.Scan(&d.Date, &d.Registrations, &d.OrdersPaid, &d.RevenueIDR); err != nil {
			rows.Close()
			s.serverError(w, err)
			return
		}
		series = append(series, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}

	type queueReport struct {
		ID           string    `json:"id"`
		ReporterName string    `json:"reporter_name"`
		TargetType   string    `json:"target_type"`
		Reason       string    `json:"reason"`
		CreatedAt    time.Time `json:"created_at"`
	}
	recentReports := []queueReport{}
	rows, err = s.pool.Query(ctx,
		`SELECT rp.id::text, ru.display_name, rp.target_type, rp.reason, rp.created_at
		   FROM reports rp JOIN users ru ON ru.id = rp.reporter_id
		  WHERE rp.status = 'open'
		  ORDER BY rp.created_at DESC LIMIT 5`)
	if err != nil {
		s.serverError(w, err)
		return
	}
	for rows.Next() {
		var q queueReport
		if err := rows.Scan(&q.ID, &q.ReporterName, &q.TargetType, &q.Reason, &q.CreatedAt); err != nil {
			rows.Close()
			s.serverError(w, err)
			return
		}
		recentReports = append(recentReports, q)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}

	type queueOrder struct {
		ID       string `json:"id"`
		UserName string `json:"user_name"`
		Coins    int    `json:"coins"`
		PriceIDR int64  `json:"price_idr"`
		Provider string `json:"provider"`
		// PaymentMethod: normalized source (QRIS/VA/...), null
		// until known (000068).
		PaymentMethod *string    `json:"payment_method"`
		Status        string     `json:"status"`
		CreatedAt     time.Time  `json:"created_at"`
		PaidAt        *time.Time `json:"paid_at"`
	}
	recentOrders := []queueOrder{}
	rows, err = s.pool.Query(ctx,
		`SELECT o.id::text, u.display_name, o.coins, o.price_idr,
		        o.provider, o.payment_method, o.status, o.created_at, o.paid_at
		   FROM coin_orders o JOIN users u ON u.id = o.user_id
		  ORDER BY o.created_at DESC LIMIT 5`)
	if err != nil {
		s.serverError(w, err)
		return
	}
	for rows.Next() {
		var q queueOrder
		if err := rows.Scan(&q.ID, &q.UserName, &q.Coins, &q.PriceIDR,
			&q.Provider, &q.PaymentMethod, &q.Status, &q.CreatedAt, &q.PaidAt); err != nil {
			rows.Close()
			s.serverError(w, err)
			return
		}
		recentOrders = append(recentOrders, q)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"totals":         totals,
		"series_14d":     series,
		"recent_reports": recentReports,
		"recent_orders":  recentOrders,
	})
}

// --- Admin novels ---------------------------------------------------------

type adminNovel struct {
	Slug              string     `json:"slug"`
	Title             string     `json:"title"`
	AuthorID          string     `json:"author_id"`
	AuthorName        string     `json:"author_name"`
	AuthorRole        string     `json:"author_role"`
	Genre             string     `json:"genre"`
	Language          string     `json:"language"`
	Status            string     `json:"status"`
	IsPublic          bool       `json:"is_public"`
	TakedownAt        *time.Time `json:"takedown_at"`
	ReadsCount        int64      `json:"reads_count"`
	PublishedChapters int64      `json:"published_chapters"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// listAdminNovels: GET /admin/novels?q=&status= (admin + super_admin).
// status: ongoing|completed|hiatus (novel status) or
// public|private|taken_down (visibility). q matches title/slug/author.
func (s *server) listAdminNovels(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaff(w, u) {
		return
	}
	limit, ok := parseAdminLimit(w, r, 50, 200)
	if !ok {
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	statusCond := "TRUE"
	args := []any{q, limit}
	switch r.URL.Query().Get("status") {
	case "":
	case "ongoing", "completed", "hiatus":
		statusCond = "n.status = $3"
		args = append(args, r.URL.Query().Get("status"))
	case "public":
		statusCond = "n.is_public AND n.takedown_at IS NULL"
	case "private":
		statusCond = "NOT n.is_public AND n.takedown_at IS NULL"
	case "taken_down":
		statusCond = "n.takedown_at IS NOT NULL"
	default:
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT n.slug, n.title, n.author_id::text, au.display_name, au.role,
		        n.genre, n.language, n.status, n.is_public, n.takedown_at,
		        n.reads_count,
		        (SELECT COUNT(*) FROM chapters c
		          WHERE c.novel_id = n.id AND c.is_published),
		        n.created_at, n.updated_at
		   FROM novels n JOIN users au ON au.id = n.author_id
		  WHERE ($1 = '' OR strpos(lower(n.title), lower($1)) > 0
		         OR strpos(lower(n.slug), lower($1)) > 0
		         OR strpos(lower(au.display_name), lower($1)) > 0)
		    AND `+statusCond+`
		  ORDER BY n.updated_at DESC LIMIT $2`, args...)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	novels := []adminNovel{}
	for rows.Next() {
		var n adminNovel
		if err := rows.Scan(&n.Slug, &n.Title, &n.AuthorID, &n.AuthorName,
			&n.AuthorRole, &n.Genre, &n.Language, &n.Status, &n.IsPublic,
			&n.TakedownAt, &n.ReadsCount, &n.PublishedChapters,
			&n.CreatedAt, &n.UpdatedAt); err != nil {
			s.serverError(w, err)
			return
		}
		novels = append(novels, n)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"novels": novels})
}

type moderationActionBody struct {
	Reason string `json:"reason"`
}

// adminNovelTakedown / adminNovelRestore: direct staff takedown and
// its undo (previously takedown only happened via report resolution
// and restore had no endpoint at all). Takedown sets the sticky
// takedown_at (000040) + is_public=false and remembers the prior
// visibility in takedown_was_public (000046); restore clears
// takedown_at and returns is_public to exactly that prior value —
// a novel that was private before takedown stays private, restore
// must never publish it. Legacy takedowns without a stored value
// restore to private (fail closed). An employee may not act on a
// staff-owned novel (same hierarchy as report resolution). Both
// audited, idempotent.
func (s *server) adminNovelTakedown(w http.ResponseWriter, r *http.Request) {
	s.adminNovelVisibility(w, r, true)
}

func (s *server) adminNovelRestore(w http.ResponseWriter, r *http.Request) {
	s.adminNovelVisibility(w, r, false)
}

func (s *server) adminNovelVisibility(w http.ResponseWriter, r *http.Request, takedown bool) {
	u, _ := userFromContext(r.Context())
	if !requireStaffAction(w, u, actionContentModeration) || s.rejectIfSuspended(w, r, u) {
		return
	}
	slug := chi.URLParam(r, "slug")
	var body moderationActionBody
	if !decodeStrict(w, r, &body, 4096, true) {
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var novelID, authorID, authorRole string
	var takedownAt *time.Time
	var isPublic bool
	var wasPublic *bool
	err = tx.QueryRow(ctx,
		`SELECT n.id::text, n.author_id::text, au.role, n.takedown_at,
		        n.is_public, n.takedown_was_public
		   FROM novels n JOIN users au ON au.id = n.author_id
		  WHERE n.slug = $1 FOR UPDATE OF n`, slug).
		Scan(&novelID, &authorID, &authorRole, &takedownAt, &isPublic, &wasPublic)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "novel_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	if !employeeMayTargetAccount(u.Role, authorRole) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	changed := false
	restoredPublic := isPublic
	if takedown && takedownAt == nil {
		_, err = tx.Exec(ctx,
			`UPDATE novels SET is_public = false, takedown_at = now(),
			        takedown_was_public = $2, updated_at = now()
			  WHERE id = $1`, novelID, isPublic)
		changed = err == nil
		restoredPublic = false
	} else if !takedown && takedownAt != nil {
		restoredPublic = wasPublic != nil && *wasPublic
		_, err = tx.Exec(ctx,
			`UPDATE novels SET is_public = $2, takedown_at = NULL,
			        takedown_was_public = NULL, updated_at = now()
			  WHERE id = $1`, novelID, restoredPublic)
		changed = err == nil
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	action := "novel.restore"
	if takedown {
		action = "novel.takedown"
	}
	if err := auditAdminTx(ctx, tx, u.ID, action, "novel", novelID,
		map[string]any{"slug": slug, "author_id": authorID,
			"reason": strings.TrimSpace(body.Reason), "changed": changed}); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"slug": slug, "taken_down": takedown, "changed": changed,
		"is_public": restoredPublic,
	})
}

// --- Admin comments -------------------------------------------------------

type adminComment struct {
	ID             string     `json:"id"`
	Body           string     `json:"body"`
	UserID         string     `json:"user_id"`
	UserName       string     `json:"user_name"`
	UserRole       string     `json:"user_role"`
	ChapterID      string     `json:"chapter_id"`
	ChapterNumber  int        `json:"chapter_number"`
	NovelSlug      string     `json:"novel_slug"`
	NovelTitle     string     `json:"novel_title"`
	ParagraphIndex *int       `json:"paragraph_index"`
	HiddenAt       *time.Time `json:"hidden_at"`
	CreatedAt      time.Time  `json:"created_at"`
}

// listAdminComments: GET /admin/comments?q=&hidden=true|false
// (admin + super_admin), newest first, hidden included.
func (s *server) listAdminComments(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaff(w, u) {
		return
	}
	limit, ok := parseAdminLimit(w, r, 50, 200)
	if !ok {
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	hiddenCond := "TRUE"
	switch r.URL.Query().Get("hidden") {
	case "":
	case "true":
		hiddenCond = "c.hidden_at IS NOT NULL"
	case "false":
		hiddenCond = "c.hidden_at IS NULL"
	default:
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT c.id::text, c.body, c.user_id::text, cu.display_name, cu.role,
		        c.chapter_id::text, ch.number, n.slug, n.title,
		        c.paragraph_index, c.hidden_at, c.created_at
		   FROM comments c
		   JOIN users cu ON cu.id = c.user_id
		   JOIN chapters ch ON ch.id = c.chapter_id
		   JOIN novels n ON n.id = ch.novel_id
		  WHERE ($1 = '' OR strpos(lower(c.body), lower($1)) > 0
		         OR strpos(lower(cu.display_name), lower($1)) > 0)
		    AND `+hiddenCond+`
		  ORDER BY c.created_at DESC LIMIT $2`, q, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	comments := []adminComment{}
	for rows.Next() {
		var c adminComment
		if err := rows.Scan(&c.ID, &c.Body, &c.UserID, &c.UserName, &c.UserRole,
			&c.ChapterID, &c.ChapterNumber, &c.NovelSlug, &c.NovelTitle,
			&c.ParagraphIndex, &c.HiddenAt, &c.CreatedAt); err != nil {
			s.serverError(w, err)
			return
		}
		comments = append(comments, c)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"comments": comments})
}

// deleteAdminComment: DELETE /admin/comments/{id}. Soft-hide
// (hidden_at), matching report resolution: the row survives for
// audit and reader queries already filter hidden comments out. An
// employee may not hide a staff account's comment. Audited.
func (s *server) deleteAdminComment(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaffAction(w, u, actionContentModeration) || s.rejectIfSuspended(w, r, u) {
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "comment_not_found")
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var authorID, authorRole string
	var hiddenAt *time.Time
	err = tx.QueryRow(ctx,
		`SELECT c.user_id::text, cu.role, c.hidden_at
		   FROM comments c JOIN users cu ON cu.id = c.user_id
		  WHERE c.id = $1 FOR UPDATE OF c`, id).
		Scan(&authorID, &authorRole, &hiddenAt)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "comment_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	if !employeeMayTargetAccount(u.Role, authorRole) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	changed := hiddenAt == nil
	if changed {
		if _, err := tx.Exec(ctx,
			`UPDATE comments SET hidden_at = now() WHERE id = $1`, id); err != nil {
			s.serverError(w, err)
			return
		}
	}
	if err := auditAdminTx(ctx, tx, u.ID, "comment.hide", "comment", id,
		map[string]any{"author_id": authorID, "changed": changed}); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id": id, "hidden": true, "changed": changed,
	})
}
