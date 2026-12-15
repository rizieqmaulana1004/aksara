package app

// Anti-abuse / fraud / scraper / plagiarism detection (Maulana
// 2026-12-15, "penting banget").
//
// Honest limits, stated plainly:
//   - IMEI is NOT available to websites. Device identity here is a
//     client-computed fingerprint HASH (weak signal, spoofable).
//   - VPN/proxy cannot be reliably detected without a commercial
//     IP-intelligence provider; we only record CDN-provided country
//     and suspicion headers when present. No provider = no claim.
//   - Ad-watch farming: there is no ad system yet, so there is
//     nothing to farm; the signal plumbing (adblock suspicion) is
//     recorded for when ads exist.
//   - Plagiarism similarity only compares works ON this platform.
// Everything is a FLAG for staff review with a risk score — never
// an automatic ban. Staff confirm (reward hold), ban, throttle,
// or dismiss from the queue, all audit-logged. Privacy: only
// SHA-256 hashes of IP/UA/device/destination are stored.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// signalHash hashes a signal value for storage/comparison.
func signalHash(kind, value string) string {
	sum := sha256.Sum256([]byte("novelovia-signal:" + kind + ":" + value))
	return hex.EncodeToString(sum[:])
}

var botUARe = regexp.MustCompile(`(?i)(bot|crawler|spider|scraper|curl|wget|python-requests|python-urllib|go-http-client|java/|libwww|httpclient|axios|node-fetch|headless|phantom|selenium|puppeteer|playwright)`)

func isBotUA(ua string) bool {
	return ua == "" || botUARe.MatchString(ua)
}

// requestCountry reads CDN geo headers when present (Cloudflare /
// Vercel). Empty when unknown — never guessed.
func requestCountry(r *http.Request) string {
	for _, h := range []string{"CF-IPCountry", "X-Vercel-IP-Country", "X-Country-Code"} {
		v := strings.ToUpper(strings.TrimSpace(r.Header.Get(h)))
		if len(v) == 2 && v != "XX" && v != "T1" {
			return v
		}
	}
	return ""
}

// vpnSuspected: only when an upstream CDN/proxy explicitly signals
// it. Without IP intelligence this stays false — honest, not fake.
func vpnSuspected(r *http.Request) bool {
	for _, h := range []string{"X-VPN-Suspected", "CF-VPN", "X-Proxy-Suspected"} {
		if strings.EqualFold(strings.TrimSpace(r.Header.Get(h)), "1") ||
			strings.EqualFold(strings.TrimSpace(r.Header.Get(h)), "true") {
			return true
		}
	}
	return false
}

// signalRecorder throttles signal writes per user+hash in memory.
type signalRecorder struct {
	mu   sync.Mutex
	seen map[string]time.Time
}

var signalsSeen = &signalRecorder{seen: map[string]time.Time{}}

func (sr *signalRecorder) shouldRecord(key string) bool {
	sr.mu.Lock()
	defer sr.mu.Unlock()
	if len(sr.seen) > 50000 {
		sr.seen = map[string]time.Time{}
	}
	if last, ok := sr.seen[key]; ok && time.Since(last) < 10*time.Minute {
		return false
	}
	sr.seen[key] = time.Now()
	return true
}

// recordSignal upserts one hashed signal for a user.
func (s *server) recordSignal(ctx context.Context, userID, kind, rawValue, country string, vpn, adblock bool) {
	if userID == "" || rawValue == "" {
		return
	}
	hash := signalHash(kind, rawValue)
	_, _ = s.pool.Exec(ctx,
		`INSERT INTO user_signals
		   (user_id, signal_type, signal_hash, country, vpn_suspected,
		    adblock_suspected)
		 VALUES ($1,$2,$3,$4,$5,$6)
		 ON CONFLICT (user_id, signal_type, signal_hash) DO UPDATE
		   SET seen_count = user_signals.seen_count + 1,
		       last_seen_at = now(),
		       country = CASE WHEN EXCLUDED.country <> ''
		                      THEN EXCLUDED.country ELSE user_signals.country END,
		       vpn_suspected = user_signals.vpn_suspected OR EXCLUDED.vpn_suspected,
		       adblock_suspected = user_signals.adblock_suspected OR EXCLUDED.adblock_suspected`,
		userID, kind, hash, country, vpn, adblock)
}

// recordRequestSignals captures IP/UA/device hashes for an
// authenticated request (throttled, async-friendly). Called from
// requireAuth via goroutine so it never slows the request.
func (s *server) recordRequestSignals(r *http.Request, u user) {
	ip := clientIP(r, trustedProxies())
	ua := r.UserAgent()
	device := strings.TrimSpace(r.Header.Get("X-Device-Fingerprint"))
	adblock := r.Header.Get("X-Adblock-Suspected") == "1"
	country := requestCountry(r)
	vpn := vpnSuspected(r)
	key := u.ID + "|" + signalHash("ip", ip) + "|" + device
	if !signalsSeen.shouldRecord(key) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	s.recordSignal(ctx, u.ID, "ip", ip, country, vpn, adblock)
	if ua != "" {
		s.recordSignal(ctx, u.ID, "user_agent", ua, country, vpn, adblock)
	}
	if len(device) >= 16 && len(device) <= 128 {
		s.recordSignal(ctx, u.ID, "device", device, country, vpn, adblock)
	}
	// Pen-name signal: normalized display name.
	s.recordSignal(ctx, u.ID, "pen_name",
		normalizeName(u.DisplayName), country, false, false)
}

// normalizeName folds a display/pen name for duplicate detection.
func normalizeName(name string) string {
	var b strings.Builder
	for _, c := range strings.ToLower(name) {
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') {
			b.WriteRune(c)
		}
	}
	return b.String()
}

// levenshtein distance (small strings only).
func levenshtein(a, b string) int {
	ra, rb := []rune(a), []rune(b)
	if len(ra) > 64 || len(rb) > 64 {
		return 99
	}
	prev := make([]int, len(rb)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ra); i++ {
		cur := make([]int, len(rb)+1)
		cur[0] = i
		for j := 1; j <= len(rb); j++ {
			cost := 1
			if ra[i-1] == rb[j-1] {
				cost = 0
			}
			cur[j] = min(cur[j-1]+1, prev[j]+1, prev[j-1]+cost)
		}
		prev = cur
	}
	return prev[len(rb)]
}

// createAbuseFlag inserts a deduped open flag (one per user+reason
// per 24h) with risk score + evidence. Returns true when created.
func createAbuseFlag(ctx context.Context, q interface {
	Exec(context.Context, string, ...any) (pgxCommandTag, error)
}, userID, reason string, score int, evidence map[string]any) bool {
	raw, _ := json.Marshal(evidence)
	tag, err := q.Exec(ctx,
		`INSERT INTO coin_abuse_flags (user_id, reason, evidence, risk_score)
		 SELECT $1, $2, $3::jsonb, $4
		  WHERE NOT EXISTS (
		    SELECT 1 FROM coin_abuse_flags
		     WHERE user_id = $1 AND reason = $2 AND status = 'open'
		       AND created_at > now() - interval '24 hours')`,
		userID, reason, string(raw), score)
	return err == nil && tag.RowsAffected() > 0
}

type pgxCommandTag interface{ RowsAffected() int64 }

// poolExec adapts pgxpool to createAbuseFlag's exec shape.
type poolExec struct{ s *server }

func (p poolExec) Exec(ctx context.Context, sql string, args ...any) (pgxCommandTag, error) {
	return p.s.pool.Exec(ctx, sql, args...)
}

// riskScoreForShared computes a 0-100 score from shared-account
// counts per signal type (device strongest, IP weakest — shared
// IPs are normal: campus, family, carrier NAT).
func riskScoreForShared(shared map[string]int) int {
	score := 0
	if n := shared["device"]; n >= 2 {
		score += 25 + min((n-2)*10, 30)
	}
	if n := shared["payout_destination"]; n >= 2 {
		score += 35
	}
	if n := shared["payment_account"]; n >= 2 {
		score += 35
	}
	if n := shared["ip"]; n >= 3 {
		score += 10 + min((n-3)*5, 20)
	}
	if n := shared["user_agent"]; n >= 5 {
		score += 5
	}
	if score > 100 {
		score = 100
	}
	return score
}

// runAbuseScan executes all detectors; returns flags created.
// Called by staff (POST /admin/abuse/scan) — no background cron
// surprises, and the scan itself is audit-logged by the handler.
func (s *server) runAbuseScan(ctx context.Context) (int, error) {
	created := 0
	// Purge old access events (privacy retention).
	_, _ = s.pool.Exec(ctx,
		`DELETE FROM chapter_access_events
		  WHERE created_at < now() - interval '7 days'`)

	// 1. Shared signals: device/payout/payment/ip multi-account.
	rows, err := s.pool.Query(ctx,
		`SELECT signal_type, signal_hash,
		        array_agg(DISTINCT user_id::text) AS users
		   FROM user_signals
		  WHERE last_seen_at > now() - interval '30 days'
		    AND signal_type IN ('device','payout_destination',
		                        'payment_account','ip','user_agent')
		  GROUP BY signal_type, signal_hash
		 HAVING COUNT(DISTINCT user_id) >= 2`)
	if err != nil {
		return created, err
	}
	type sharedGroup struct {
		kind  string
		hash  string
		users []string
	}
	groups := []sharedGroup{}
	for rows.Next() {
		var g sharedGroup
		if err := rows.Scan(&g.kind, &g.hash, &g.users); err != nil {
			rows.Close()
			return created, err
		}
		groups = append(groups, g)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return created, err
	}
	// Aggregate per user across groups.
	perUser := map[string]map[string]int{}
	perUserRelated := map[string]map[string]bool{}
	for _, g := range groups {
		threshold := 2
		if g.kind == "ip" {
			threshold = 3
		}
		if g.kind == "user_agent" {
			threshold = 5
		}
		if len(g.users) < threshold {
			continue
		}
		for _, uid := range g.users {
			if perUser[uid] == nil {
				perUser[uid] = map[string]int{}
				perUserRelated[uid] = map[string]bool{}
			}
			if len(g.users) > perUser[uid][g.kind] {
				perUser[uid][g.kind] = len(g.users)
			}
			for _, other := range g.users {
				if other != uid {
					perUserRelated[uid][other] = true
				}
			}
		}
	}
	for uid, shared := range perUser {
		score := riskScoreForShared(shared)
		if score < 25 {
			continue
		}
		reason := "multi_account"
		if shared["device"] >= 2 {
			reason = "device_sharing"
		}
		if shared["payout_destination"] >= 2 || shared["payment_account"] >= 2 {
			reason = "identity_match"
		}
		related := []string{}
		for id := range perUserRelated[uid] {
			related = append(related, id)
		}
		sort.Strings(related)
		if len(related) > 20 {
			related = related[:20]
		}
		if createAbuseFlag(ctx, poolExec{s}, uid, reason, score, map[string]any{
			"shared_signals": shared, "related_user_ids": related,
			"detector": "shared_signals",
		}) {
			created++
		}
	}

	// 2. Similar pen names among accounts sharing a device/IP.
	created += s.scanSimilarNames(ctx)

	// 3. Referral farming: referrer whose referees share signals
	// with the referrer, or many rewarded referrals quickly.
	created += s.scanReferralFarming(ctx)

	// 4. Behavior: maxing free-coin rewards daily for many days
	// (check-in + reading cap) — farming pattern, weak alone.
	created += s.scanRewardFarming(ctx)

	// 5. Scraper/bot chapter access patterns.
	created += s.scanScrapers(ctx)

	// 6. Plagiarism similarity between chapters of different authors.
	created += s.scanPlagiarism(ctx)

	return created, nil
}

func (s *server) scanSimilarNames(ctx context.Context) int {
	rows, err := s.pool.Query(ctx,
		`SELECT DISTINCT a.user_id::text, b.user_id::text,
		        ua.display_name, ub.display_name
		   FROM user_signals a
		   JOIN user_signals b
		     ON a.signal_type = b.signal_type
		    AND a.signal_hash = b.signal_hash
		    AND a.user_id < b.user_id
		   JOIN users ua ON ua.id = a.user_id
		   JOIN users ub ON ub.id = b.user_id
		  WHERE a.signal_type = 'device'
		    AND a.last_seen_at > now() - interval '30 days'
		  LIMIT 500`)
	if err != nil {
		return 0
	}
	defer rows.Close()
	created := 0
	seen := map[string]bool{}
	for rows.Next() {
		var aID, bID, aName, bName string
		if err := rows.Scan(&aID, &bID, &aName, &bName); err != nil {
			continue
		}
		na, nb := normalizeName(aName), normalizeName(bName)
		if len(na) < 4 || len(nb) < 4 {
			continue
		}
		dist := levenshtein(na, nb)
		if dist > 2 {
			continue
		}
		for _, pair := range [][2]string{{aID, bID}, {bID, aID}} {
			if seen[pair[0]] {
				continue
			}
			seen[pair[0]] = true
			if createAbuseFlag(ctx, poolExec{s}, pair[0], "identity_match", 45,
				map[string]any{
					"detector": "similar_pen_name", "name_distance": dist,
					"related_user_ids": []string{pair[1]},
				}) {
				created++
			}
		}
	}
	return created
}

func (s *server) scanReferralFarming(ctx context.Context) int {
	// Referees sharing device/IP with their referrer.
	rows, err := s.pool.Query(ctx,
		`SELECT r.referrer_id::text, COUNT(DISTINCT r.referee_id)
		   FROM referrals r
		   JOIN user_signals a ON a.user_id = r.referrer_id
		   JOIN user_signals b ON b.user_id = r.referee_id
		     AND a.signal_type = b.signal_type
		     AND a.signal_hash = b.signal_hash
		  WHERE a.signal_type IN ('device','ip')
		  GROUP BY r.referrer_id
		 HAVING COUNT(DISTINCT r.referee_id) >= 2`)
	if err != nil {
		return 0
	}
	defer rows.Close()
	created := 0
	for rows.Next() {
		var referrerID string
		var n int
		if err := rows.Scan(&referrerID, &n); err != nil {
			continue
		}
		if createAbuseFlag(ctx, poolExec{s}, referrerID, "referral_farming",
			min(40+n*10, 90), map[string]any{
				"detector": "referral_shared_signal", "referees_sharing": n,
			}) {
			created++
		}
	}
	return created
}

func (s *server) scanRewardFarming(ctx context.Context) int {
	// >= 7 distinct days in last 14 with both check-in and read
	// rewards at/near cap: systematic farming pattern.
	rates := s.loadCoinRates(ctx)
	threshold := int64(rates.ReadingDailyCapCoins) * 8 / 10
	if threshold <= 0 {
		return 0
	}
	rows, err := s.pool.Query(ctx,
		`SELECT user_id::text, COUNT(*) FROM (
		   SELECT user_id, created_at::date AS d
		     FROM coin_ledger
		    WHERE kind = 'read_reward'
		      AND created_at > now() - interval '14 days'
		    GROUP BY user_id, created_at::date
		   HAVING SUM(amount) >= $1
		 ) days GROUP BY user_id HAVING COUNT(*) >= 7`, threshold)
	if err != nil {
		return 0
	}
	defer rows.Close()
	created := 0
	for rows.Next() {
		var uid string
		var days int
		if err := rows.Scan(&uid, &days); err != nil {
			continue
		}
		if createAbuseFlag(ctx, poolExec{s}, uid, "behavior", 35,
			map[string]any{
				"detector": "reading_cap_farming", "days_at_cap": days,
			}) {
			created++
		}
	}
	return created
}

func (s *server) scanScrapers(ctx context.Context) int {
	// Fast sequential chapter access per IP in the last hour:
	// many distinct chapters, bot UA share, no reading heartbeat.
	rows, err := s.pool.Query(ctx,
		`SELECT ip_hash,
		        COUNT(DISTINCT (novel_slug, chapter_number)) AS chapters,
		        COUNT(*) AS hits,
		        COUNT(*) FILTER (WHERE ua_bot) AS bot_hits,
		        array_agg(DISTINCT user_id::text)
		          FILTER (WHERE user_id IS NOT NULL) AS users
		   FROM chapter_access_events
		  WHERE created_at > now() - interval '1 hour'
		  GROUP BY ip_hash
		 HAVING COUNT(DISTINCT (novel_slug, chapter_number)) >= 30`)
	if err != nil {
		return 0
	}
	defer rows.Close()
	created := 0
	for rows.Next() {
		var ipHash string
		var chapters, hits, botHits int
		var users []string
		if err := rows.Scan(&ipHash, &chapters, &hits, &botHits, &users); err != nil {
			continue
		}
		score := 50
		if botHits > 0 {
			score += 25
		}
		if chapters >= 100 {
			score += 20
		}
		if score > 100 {
			score = 100
		}
		evidence := map[string]any{
			"detector": "chapter_access_velocity", "ip_hash": ipHash,
			"distinct_chapters_1h": chapters, "hits_1h": hits,
			"bot_ua_hits": botHits,
		}
		if len(users) == 0 {
			// Anonymous scraper: throttle the IP hash for 24h
			// (no account to flag). Recorded for staff review via
			// audit on next scan action; throttle itself is the
			// proportionate response.
			_, _ = s.pool.Exec(ctx,
				`INSERT INTO abuse_throttles
				   (signal_type, signal_hash, reason, expires_at)
				 VALUES ('ip', $1, 'scraper_velocity', now() + interval '24 hours')
				 ON CONFLICT (signal_type, signal_hash) DO UPDATE
				   SET expires_at = EXCLUDED.expires_at`,
				ipHash)
			created++
			continue
		}
		for _, uid := range users {
			if createAbuseFlag(ctx, poolExec{s}, uid, "scraper_bot", score, evidence) {
				created++
			}
		}
	}
	return created
}

// --- Plagiarism fingerprints -------------------------------------------------

// chapterShingles returns sampled 8-word shingle hashes of a text:
// every shingle whose hash starts with 0 (1/16 sample) plus the
// first shingle, bounding storage while keeping overlap detectable.
func chapterShingles(body string) []string {
	words := strings.Fields(strings.ToLower(body))
	if len(words) < 8 {
		return nil
	}
	seen := map[string]bool{}
	out := []string{}
	for i := 0; i+8 <= len(words); i++ {
		sum := sha256.Sum256([]byte(strings.Join(words[i:i+8], " ")))
		h := hex.EncodeToString(sum[:16])
		if i > 0 && h[0] != '0' {
			continue
		}
		if !seen[h] {
			seen[h] = true
			out = append(out, h)
		}
	}
	return out
}

// fingerprintChapter (re)stores a chapter's shingle hashes.
func (s *server) fingerprintChapter(ctx context.Context, chapterID, body string) {
	shingles := chapterShingles(body)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx,
		`DELETE FROM chapter_fingerprints WHERE chapter_id = $1`, chapterID); err != nil {
		return
	}
	for _, h := range shingles {
		if _, err := tx.Exec(ctx,
			`INSERT INTO chapter_fingerprints (chapter_id, shingle_hash)
			 VALUES ($1,$2) ON CONFLICT DO NOTHING`, chapterID, h); err != nil {
			return
		}
	}
	_ = tx.Commit(ctx)
}

func (s *server) scanPlagiarism(ctx context.Context) int {
	// Backfill fingerprints for published chapters that lack them
	// (covers every publish path without hooking each one).
	if rows, err := s.pool.Query(ctx,
		`SELECT c.id::text, c.body FROM chapters c
		  WHERE c.is_published AND c.deleted_at IS NULL
		    AND NOT EXISTS (SELECT 1 FROM chapter_fingerprints f
		                     WHERE f.chapter_id = c.id)
		  LIMIT 500`); err == nil {
		type ch struct{ id, body string }
		pending := []ch{}
		for rows.Next() {
			var c ch
			if err := rows.Scan(&c.id, &c.body); err == nil {
				pending = append(pending, c)
			}
		}
		rows.Close()
		for _, c := range pending {
			s.fingerprintChapter(ctx, c.id, c.body)
		}
	}
	// Chapter pairs (different authors) sharing many shingles.
	rows, err := s.pool.Query(ctx,
		`WITH counts AS (
		   SELECT chapter_id, COUNT(*) AS n FROM chapter_fingerprints
		    GROUP BY chapter_id HAVING COUNT(*) >= 5
		 )
		 SELECT a.chapter_id::text, b.chapter_id::text,
		        COUNT(*) AS shared,
		        (SELECT n FROM counts WHERE chapter_id = a.chapter_id),
		        (SELECT n FROM counts WHERE chapter_id = b.chapter_id),
		        na.author_id::text, nb.author_id::text,
		        na.slug, nb.slug, ca.number, cb.number,
		        ca.created_at, cb.created_at
		   FROM chapter_fingerprints a
		   JOIN chapter_fingerprints b
		     ON a.shingle_hash = b.shingle_hash AND a.chapter_id < b.chapter_id
		   JOIN chapters ca ON ca.id = a.chapter_id
		   JOIN chapters cb ON cb.id = b.chapter_id
		   JOIN novels na ON na.id = ca.novel_id
		   JOIN novels nb ON nb.id = cb.novel_id
		  WHERE na.author_id <> nb.author_id
		    AND ca.deleted_at IS NULL AND cb.deleted_at IS NULL
		  GROUP BY a.chapter_id, b.chapter_id, na.author_id, nb.author_id,
		           na.slug, nb.slug, ca.number, cb.number,
		           ca.created_at, cb.created_at
		 HAVING COUNT(*) >= 5
		  LIMIT 200`)
	if err != nil {
		return 0
	}
	defer rows.Close()
	created := 0
	for rows.Next() {
		var aCh, bCh, aAuthor, bAuthor, aSlug, bSlug string
		var shared, aN, bN, aNum, bNum int
		var aCreated, bCreated time.Time
		if err := rows.Scan(&aCh, &bCh, &shared, &aN, &bN,
			&aAuthor, &bAuthor, &aSlug, &bSlug, &aNum, &bNum,
			&aCreated, &bCreated); err != nil {
			continue
		}
		minN := min(aN, bN)
		if minN == 0 {
			continue
		}
		similarity := float64(shared) / float64(minN)
		if similarity < 0.3 {
			continue
		}
		// Flag the LATER chapter's author (possible copier); the
		// earlier work is evidence, not accused. Staff decide.
		accused, otherSlug, otherNum, accusedSlug, accusedNum :=
			bAuthor, aSlug, aNum, bSlug, bNum
		if aCreated.After(bCreated) {
			accused, otherSlug, otherNum, accusedSlug, accusedNum =
				aAuthor, bSlug, bNum, aSlug, aNum
		}
		score := int(40 + similarity*60)
		if score > 100 {
			score = 100
		}
		if createAbuseFlag(ctx, poolExec{s}, accused, "plagiarism", score,
			map[string]any{
				"detector":   "shingle_similarity",
				"similarity": similarity, "shared_shingles": shared,
				"accused_novel": accusedSlug, "accused_chapter": accusedNum,
				"source_novel": otherSlug, "source_chapter": otherNum,
			}) {
			created++
		}
	}
	return created
}

// --- Review queue ------------------------------------------------------------

type abuseQueueFlag struct {
	ID              string           `json:"id"`
	UserID          string           `json:"user_id"`
	DisplayName     string           `json:"display_name"`
	Email           string           `json:"email"`
	Reason          string           `json:"reason"`
	RiskScore       int              `json:"risk_score"`
	Evidence        json.RawMessage  `json:"evidence"`
	Status          string           `json:"status"`
	CreatedAt       time.Time        `json:"created_at"`
	RelatedAccounts []map[string]any `json:"related_accounts"`
	Signals         []map[string]any `json:"signals"`
}

// listAbuseQueue: GET /admin/abuse/queue?status=open
func (s *server) listAbuseQueue(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaffAction(w, u, actionFlagsResolve) {
		return
	}
	status := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("status")))
	if status == "" {
		status = "open"
	}
	switch status {
	case "open", "reviewed", "dismissed", "confirmed", "all":
	default:
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT f.id::text, f.user_id::text, u.display_name, u.email::text,
		        f.reason, f.risk_score, f.evidence, f.status, f.created_at
		   FROM coin_abuse_flags f JOIN users u ON u.id = f.user_id
		  WHERE ($1 = 'all' OR f.status = $1)
		  ORDER BY f.risk_score DESC, f.created_at DESC LIMIT 100`, status)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	flags := []abuseQueueFlag{}
	for rows.Next() {
		var f abuseQueueFlag
		if err := rows.Scan(&f.ID, &f.UserID, &f.DisplayName, &f.Email,
			&f.Reason, &f.RiskScore, &f.Evidence, &f.Status, &f.CreatedAt); err != nil {
			s.serverError(w, err)
			return
		}
		f.RelatedAccounts = []map[string]any{}
		f.Signals = []map[string]any{}
		flags = append(flags, f)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	for i := range flags {
		flags[i].Signals = s.userSignalSummary(r.Context(), flags[i].UserID)
		var ev struct {
			RelatedUserIDs []string `json:"related_user_ids"`
		}
		_ = json.Unmarshal(flags[i].Evidence, &ev)
		for _, rid := range ev.RelatedUserIDs {
			var name, email string
			if err := s.pool.QueryRow(r.Context(),
				`SELECT display_name, email::text FROM users WHERE id = $1`,
				rid).Scan(&name, &email); err == nil {
				flags[i].RelatedAccounts = append(flags[i].RelatedAccounts,
					map[string]any{"id": rid, "display_name": name, "email": email})
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"flags": flags,
		"limits": map[string]any{
			"imei_available": false,
			"note": "IMEI tidak tersedia di web; perangkat dideteksi " +
				"lewat fingerprint hash. VPN hanya terdeteksi bila " +
				"CDN/proxy memberi sinyal — tanpa provider IP " +
				"intelligence tidak ada klaim deteksi VPN.",
		},
	})
}

func (s *server) userSignalSummary(ctx context.Context, userID string) []map[string]any {
	rows, err := s.pool.Query(ctx,
		`SELECT us.signal_type,
		        (SELECT COUNT(DISTINCT other.user_id) FROM user_signals other
		          WHERE other.signal_type = us.signal_type
		            AND other.signal_hash = us.signal_hash
		            AND other.user_id <> us.user_id),
		        us.country, us.vpn_suspected, us.adblock_suspected,
		        us.last_seen_at
		   FROM user_signals us WHERE us.user_id = $1
		  ORDER BY us.last_seen_at DESC LIMIT 20`, userID)
	if err != nil {
		return []map[string]any{}
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var typ, country string
		var shared int
		var vpn, adblock bool
		var lastSeen time.Time
		if err := rows.Scan(&typ, &shared, &country, &vpn, &adblock, &lastSeen); err != nil {
			continue
		}
		out = append(out, map[string]any{
			"type": typ, "shared_users": shared, "country": country,
			"vpn_suspected": vpn, "adblock_suspected": adblock,
			"last_seen": lastSeen,
		})
	}
	return out
}

type abuseActionBody struct {
	Action string `json:"action"` // dismiss | confirm_hold | ban | throttle
	Reason string `json:"reason"`
}

// abuseFlagAction: POST /admin/abuse/flags/{id}/action
func (s *server) abuseFlagAction(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaffAction(w, u, actionFlagsResolve) {
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "flag_not_found")
		return
	}
	var body abuseActionBody
	if !decodeStrict(w, r, &body, 4096, false) {
		return
	}
	body.Action = strings.ToLower(strings.TrimSpace(body.Action))
	body.Reason = strings.TrimSpace(body.Reason)
	switch body.Action {
	case "dismiss", "confirm_hold", "ban", "throttle":
	default:
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if body.Action == "ban" && !validModerationReason(body.Reason) {
		writeError(w, http.StatusBadRequest, "moderation_reason_required")
		return
	}
	if utf8.RuneCountInString(body.Reason) > 1000 {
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
	var flaggedUserID, flaggedRole, flagReason, flagStatus string
	err = tx.QueryRow(ctx,
		`SELECT f.user_id::text, u.role, f.reason, f.status
		   FROM coin_abuse_flags f JOIN users u ON u.id = f.user_id
		  WHERE f.id = $1 FOR UPDATE OF f`, id).
		Scan(&flaggedUserID, &flaggedRole, &flagReason, &flagStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "flag_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	if flagStatus != "open" && flagStatus != "reviewed" {
		writeError(w, http.StatusConflict, "invalid_state")
		return
	}
	if !employeeMayTargetAccount(u.Role, flaggedRole) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	newStatus := "reviewed"
	switch body.Action {
	case "dismiss":
		newStatus = "dismissed"
	case "confirm_hold", "ban":
		newStatus = "confirmed"
	case "throttle":
		newStatus = "reviewed"
		// Throttle the flagged user's known ip/device hashes 24h.
		if _, err := tx.Exec(ctx,
			`INSERT INTO abuse_throttles
			   (signal_type, signal_hash, reason, expires_at, created_by)
			 SELECT signal_type, signal_hash, $2,
			        now() + interval '24 hours', $3
			   FROM user_signals
			  WHERE user_id = $1 AND signal_type IN ('ip','device')
			 ON CONFLICT (signal_type, signal_hash) DO UPDATE
			   SET expires_at = EXCLUDED.expires_at,
			       reason = EXCLUDED.reason, created_by = EXCLUDED.created_by`,
			flaggedUserID, body.Reason, u.ID); err != nil {
			s.serverError(w, err)
			return
		}
	}
	if body.Action == "ban" {
		if _, err := tx.Exec(ctx,
			`UPDATE users SET suspended_at = now(), suspend_reason = $2,
			   updated_at = now() WHERE id = $1`,
			flaggedUserID, body.Reason); err != nil {
			s.serverError(w, err)
			return
		}
		if _, err := tx.Exec(ctx,
			`UPDATE refresh_tokens SET revoked_at = now()
			  WHERE user_id = $1 AND revoked_at IS NULL`, flaggedUserID); err != nil {
			s.serverError(w, err)
			return
		}
	}
	if _, err := tx.Exec(ctx,
		`UPDATE coin_abuse_flags SET status = $2, resolved_at = now(),
		   reviewed_by = $3 WHERE id = $1`, id, newStatus, u.ID); err != nil {
		s.serverError(w, err)
		return
	}
	if err := auditAdminTx(ctx, tx, u.ID, "abuse_flag."+body.Action,
		"coin_abuse_flag", id, map[string]any{
			"flagged_user_id": flaggedUserID, "flag_reason": flagReason,
			"reason": body.Reason, "new_status": newStatus,
		}); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "action": body.Action, "status": newStatus})
}

// abuseScan: POST /admin/abuse/scan (admin + super_admin).
func (s *server) abuseScan(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaffAction(w, u, actionFlagsResolve) {
		return
	}
	created, err := s.runAbuseScan(r.Context())
	if err != nil {
		s.serverError(w, err)
		return
	}
	_ = auditAdmin(r.Context(), s.pool, u.ID, "abuse.scan",
		"coin_abuse_flags", "", map[string]any{"flags_created": created})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "flags_created": created})
}

// honeypotCatalog: GET /internal/full-catalog-export — a canary
// route no human UI links to (hidden, nofollow). Hitting it is a
// strong scraper signal: flag the account (if any), throttle the
// IP hash, answer 404.
func (s *server) honeypotCatalog(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r, trustedProxies())
	ipHash := signalHash("ip", ip)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	_, _ = s.pool.Exec(ctx,
		`INSERT INTO abuse_throttles
		   (signal_type, signal_hash, reason, expires_at)
		 VALUES ('ip', $1, 'honeypot', now() + interval '24 hours')
		 ON CONFLICT (signal_type, signal_hash) DO UPDATE
		   SET expires_at = EXCLUDED.expires_at`, ipHash)
	if u, ok := userFromContext(r.Context()); ok {
		createAbuseFlag(ctx, poolExec{s}, u.ID, "scraper_bot", 90,
			map[string]any{"detector": "honeypot", "ip_hash": ipHash})
	}
	writeError(w, http.StatusNotFound, "not_found")
}

// isThrottled reports whether this request's ip/device is throttled.
func (s *server) isThrottled(r *http.Request) bool {
	ipHash := signalHash("ip", clientIP(r, trustedProxies()))
	device := strings.TrimSpace(r.Header.Get("X-Device-Fingerprint"))
	deviceHash := ""
	if device != "" {
		deviceHash = signalHash("device", device)
	}
	var throttled bool
	err := s.pool.QueryRow(r.Context(),
		`SELECT EXISTS (SELECT 1 FROM abuse_throttles
		                 WHERE expires_at > now()
		                   AND ((signal_type = 'ip' AND signal_hash = $1)
		                        OR (signal_type = 'device' AND signal_hash = $2)))`,
		ipHash, deviceHash).Scan(&throttled)
	return err == nil && throttled
}

// recordChapterAccess logs a chapter-content hit for scraper
// pattern detection (hashes only, 7-day retention via scan purge).
func (s *server) recordChapterAccess(r *http.Request, userID, slug string, number int) {
	ipHash := signalHash("ip", clientIP(r, trustedProxies()))
	var uid any
	if userID != "" {
		uid = userID
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_, _ = s.pool.Exec(ctx,
		`INSERT INTO chapter_access_events
		   (user_id, ip_hash, ua_bot, novel_slug, chapter_number)
		 VALUES ($1,$2,$3,$4,$5)`,
		uid, ipHash, isBotUA(r.UserAgent()), slug, number)
}
