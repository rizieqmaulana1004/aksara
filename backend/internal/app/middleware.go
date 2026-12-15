package app

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

type ctxKey int

const userCtxKey ctxKey = iota

type profileStats struct {
	Followers int64 `json:"followers"`
	Following int64 `json:"following"`
	Likes     int64 `json:"likes"`
	Novels    int64 `json:"novels"`
}

type user struct {
	ID                string            `json:"id"`
	DisplayName       string            `json:"display_name"`
	Username          *string           `json:"username"`
	PenName           string            `json:"pen_name"`
	Bio               string            `json:"bio"`
	AvatarURL         *string           `json:"avatar_url"`
	SocialLinks       map[string]string `json:"social_links"`
	Stats             *profileStats     `json:"stats,omitempty"`
	Email             string            `json:"email"`
	Role              string            `json:"role"`
	PreferredLanguage string            `json:"preferred_language"`
	// ShowAdultContent is the "Tampilkan cerita dewasa" opt-in
	// (000050): false (default) hides age_rating/age-18 novels from
	// catalogue/search/detail/reader; guests never see them.
	ShowAdultContent bool `json:"show_adult_content"`
	// Roles is the activity-derived display list, populated by /me.
	Roles []string `json:"roles,omitempty"`
	// EmailVerified mirrors users.email_verified_at. Pointer +
	// omitempty: only handlers that actually loaded it (/me, auth
	// responses) expose it, so other user payloads never claim a
	// false "unverified".
	EmailVerified *bool `json:"email_verified,omitempty"`
	// Console-only staff shape (Batch B): admin/super_admin
	// accounts land on /admin and cannot use the ordinary-user
	// surface. Filled by decorateUser on every auth load.
	// Permissions is the granular admin grant set (000047), loaded
	// per request for admin accounts. nil = default employee set;
	// non-nil (possibly empty) = exactly these grants.
	Permissions []string `json:"permissions,omitempty"`
	IsStaff     bool     `json:"is_staff,omitempty"`
	ConsoleOnly bool     `json:"console_only,omitempty"`
	LandingPath string   `json:"landing_path,omitempty"`
}

func userFromContext(ctx context.Context) (user, bool) {
	u, ok := ctx.Value(userCtxKey).(user)
	return u, ok && u.ID != ""
}

// requireAuth verifies the Bearer access token and loads the current user
// row, so role changes / deleted accounts take effect immediately instead
// of waiting for token expiry.
func (s *server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		token, ok := strings.CutPrefix(header, "Bearer ")
		if !ok || token == "" {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		claims, err := verifyAccessToken(s.cfg.JWTSecret, token)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		var u user
		err = s.pool.QueryRow(r.Context(),
			`SELECT id::text, display_name, email::text, role, preferred_language,
			        show_adult_content
			   FROM users WHERE id = $1 AND deleted_at IS NULL`, claims.Subject).
			Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage,
				&u.ShowAdultContent)
		if errors.Is(err, pgx.ErrNoRows) {
			// Account deleted: session really is over.
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		if err != nil {
			// Transient DB failure is not an expired session:
			// 401 sends the client into refresh/logout, 500 lets
			// it retry with the same token once the API is back.
			s.serverError(w, err)
			return
		}
		if u.Role == "admin" {
			// Granular permissions (000047): rows present = custom
			// set; a read failure fails closed to no grants beyond
			// overview rather than widening access.
			perms, perr := s.loadAdminPermissions(r.Context(), u.ID)
			if perr != nil {
				perms = []string{}
			}
			u.Permissions = perms
		}
		u = decorateUser(u)
		go s.recordRequestSignals(r, u)
		s.requireNotSuspended(next).ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userCtxKey, u)))
	})
}

// optionalAuth attaches the user when a valid Bearer token is present
// and otherwise lets the request through anonymously. Used by the
// search log: no login required, but a logged-in search is attributed.
// An invalid/expired token never blocks the request.
func (s *server) optionalAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		token, ok := strings.CutPrefix(header, "Bearer ")
		if ok && token != "" {
			if claims, err := verifyAccessToken(s.cfg.JWTSecret, token); err == nil {
				var u user
				err = s.pool.QueryRow(r.Context(),
					`SELECT id::text, display_name, email::text, role, preferred_language,
					        show_adult_content
					   FROM users WHERE id = $1 AND deleted_at IS NULL`, claims.Subject).
					Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage,
						&u.ShowAdultContent)
				if err == nil {
					r = r.WithContext(context.WithValue(r.Context(), userCtxKey, decorateUser(u)))
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

// isAdmin reports staff status: admin (employee) or super_admin
// (platform owner). Employee powers are a strict subset of the
// owner's — see staffCan. Clara's hierarchy (2026-12-14):
// super_admin owns the website, admin is staff.
func isAdmin(u user) bool { return u.Role == "admin" || u.Role == "super_admin" }

func isSuperAdmin(u user) bool { return u.Role == "super_admin" }

// adminAction names one staff capability for the permission matrix.
// Route guards (server.go) are the first line; handlers re-check via
// requireStaffAction so a mis-wired route cannot widen access.
type adminAction string

const (
	// Employee (admin) + owner. Maulana 2026-12-15 loosened the old
	// owner-only set: user management (list/create/delete), ban,
	// coin adjustment, payout confirmation, taxonomy, and content
	// moderation are admin work too. Money policy (pricing, rates,
	// gateway/integration secrets, finance/orders), role/partner
	// changes, retainers, and admin management stay owner-only and
	// can never be granted to an employee.
	actionAdminOverview        adminAction = "overview"
	actionReportsRead          adminAction = "reports_read"
	actionReportsResolve       adminAction = "reports_resolve"
	actionDisputesResolve      adminAction = "disputes_resolve"
	actionHoldsRelease         adminAction = "holds_release"
	actionFlagsResolve         adminAction = "flags_resolve"
	actionHeroManage           adminAction = "hero_manage"
	actionAuditLogRead         adminAction = "audit_log_read"
	actionCoinPackagesRead     adminAction = "coin_packages_read"
	actionPlatformSettingsRead adminAction = "platform_settings_read"
	actionUsersList            adminAction = "users_list"
	actionUsersManage          adminAction = "users_manage"
	actionCoinAdjust           adminAction = "coin_adjust"
	actionSuspendUser          adminAction = "suspend_user"
	actionTaxonomyManage       adminAction = "taxonomy_manage"
	actionContentModeration    adminAction = "content_moderation"
	actionPayoutsManage        adminAction = "payouts_manage"
	// Owner (super_admin) only, never grantable.
	actionRoleChange     adminAction = "role_change"
	actionPartnerChange  adminAction = "partner_change"
	actionRetainersBatch adminAction = "retainers_batch"
	actionAdminsManage   adminAction = "admins_manage"
	// Console money policy: pricing, rates, gateway/integration
	// config, revenue/orders — owner only.
	actionCoinPackagesManage     adminAction = "coin_packages_manage"
	actionPlatformSettingsManage adminAction = "platform_settings_manage"
	actionPaymentConfigManage    adminAction = "payment_config_manage"
	actionIntegrationsManage     adminAction = "integrations_manage"
	actionFinanceRead            adminAction = "finance_read"
	actionOrdersRead             adminAction = "orders_read"
)

// allAdminActionsList is every known permission key, in console
// display order. Unknown keys are denied for everyone.
var allAdminActionsList = []adminAction{
	actionAdminOverview, actionReportsRead, actionReportsResolve,
	actionDisputesResolve, actionHoldsRelease, actionFlagsResolve,
	actionHeroManage, actionAuditLogRead, actionCoinPackagesRead,
	actionPlatformSettingsRead, actionUsersList, actionUsersManage,
	actionCoinAdjust, actionSuspendUser, actionTaxonomyManage,
	actionContentModeration, actionPayoutsManage,
	actionRoleChange, actionPartnerChange, actionRetainersBatch,
	actionAdminsManage, actionCoinPackagesManage,
	actionPlatformSettingsManage, actionPaymentConfigManage,
	actionIntegrationsManage, actionFinanceRead, actionOrdersRead,
}

// defaultEmployeeActions is what an admin may do when the owner has
// not set a custom grant set (no admin_permissions rows).
var defaultEmployeeActions = map[adminAction]bool{
	actionAdminOverview: true, actionReportsRead: true,
	actionReportsResolve: true, actionDisputesResolve: true,
	actionHoldsRelease: true, actionFlagsResolve: true,
	actionHeroManage: true, actionAuditLogRead: true,
	actionCoinPackagesRead: true, actionPlatformSettingsRead: true,
	actionUsersList: true, actionUsersManage: true,
	actionCoinAdjust: true, actionSuspendUser: true,
	actionTaxonomyManage: true, actionContentModeration: true,
	actionPayoutsManage: true,
}

// grantableToEmployee reports whether the owner may put this
// permission in an admin's custom set. Owner-only actions are not
// grantable: granting one would silently make an employee an owner.
func grantableToEmployee(action adminAction) bool {
	return defaultEmployeeActions[action]
}

func knownAdminAction(action adminAction) bool {
	for _, a := range allAdminActionsList {
		if a == action {
			return true
		}
	}
	return false
}

// staffCan is the pure role-level permission matrix (unit-tested
// without a DB): owner = everything known, employee = the default
// set. Per-admin custom grants narrow/widen within the grantable
// set via userCan below.
func staffCan(actorRole string, action adminAction) bool {
	if !knownAdminAction(action) {
		return false
	}
	switch actorRole {
	case "super_admin":
		return true
	case "admin":
		return defaultEmployeeActions[action]
	}
	return false
}

// userCan applies the actor's custom grant set when present
// (admin_permissions rows loaded in requireAuth). Overview is
// always allowed for staff so a stripped admin can still land on
// the console and see why everything else is closed.
func userCan(u user, action adminAction) bool {
	if u.Role == "super_admin" {
		return knownAdminAction(action)
	}
	if u.Role != "admin" {
		return false
	}
	if u.Permissions == nil {
		return defaultEmployeeActions[action]
	}
	if action == actionAdminOverview {
		return true
	}
	for _, p := range u.Permissions {
		if adminAction(p) == action {
			return grantableToEmployee(action)
		}
	}
	return false
}

// customPermissionSentinel marks "owner set a custom grant set"
// even when that set is empty (no rows would mean default set).
const customPermissionSentinel = "custom_set"

// loadAdminPermissions returns nil,nil when the admin has no custom
// rows (default set), else the exact granted keys.
func (s *server) loadAdminPermissions(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.pool.Query(ctx,
		`SELECT permission FROM admin_permissions WHERE user_id = $1
		  ORDER BY permission`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var perms []string
	custom := false
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		if p == customPermissionSentinel {
			custom = true
			continue
		}
		perms = append(perms, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if custom && perms == nil {
		perms = []string{}
	}
	return perms, nil
}

// requireStaffAction writes 403 forbidden and returns false when the
// actor's role may not perform action.
func requireStaffAction(w http.ResponseWriter, u user, action adminAction) bool {
	if !userCan(u, action) {
		writeError(w, http.StatusForbidden, "forbidden")
		return false
	}
	return true
}

// employeeMayTargetAccount guards the employee-allowed actions: an
// employee may never act on a staff account (super_admin or another
// admin, including themselves through a staff endpoint). The owner
// may target staff accounts; self-target bans for adjust/suspend/
// partner live in those handlers. Non-staff actors never pass.
func employeeMayTargetAccount(actorRole, targetRole string) bool {
	switch actorRole {
	case "super_admin":
		return true
	case "admin":
		return targetRole != "admin" && targetRole != "super_admin"
	}
	return false
}

func requireRole(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, ok := userFromContext(r.Context())
			if !ok {
				writeError(w, http.StatusUnauthorized, "unauthorized")
				return
			}
			if u.Role == "super_admin" {
				next.ServeHTTP(w, r)
				return
			}
			for _, role := range roles {
				if u.Role == role {
					next.ServeHTTP(w, r)
					return
				}
			}
			writeError(w, http.StatusForbidden, "forbidden")
		})
	}
}

func (s *server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Cross-Origin-Resource-Policy", "same-site")
		next.ServeHTTP(w, r)
	})
}

// cors is a strict allowlist: only exact origins from CORS_ALLOWED_ORIGINS
// get CORS headers. No wildcard, no reflection of arbitrary origins.
func (s *server) cors(next http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range s.cfg.CORSOrigins {
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && allowed[origin] {
			h := w.Header()
			h.Set("Access-Control-Allow-Origin", origin)
			h.Add("Vary", "Origin")
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			// X-Device-Fingerprint / X-Adblock-Suspected are the
			// anti-abuse signal headers lib/deviceSignals.ts sends
			// on every authFetch; without them here the browser
			// preflight fails and every authenticated page (e.g.
			// Marketplace) dies as "cannot reach the API" while
			// public pages keep working.
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Device-Fingerprint, X-Adblock-Suspected")
			// Export downloads read the filename from here; without
			// exposing it the browser hides it cross-origin.
			h.Set("Access-Control-Expose-Headers", "Content-Disposition")
			h.Set("Access-Control-Max-Age", "600")
		}
		if r.Method == http.MethodOptions {
			// Preflight: allowed origins got headers above; others get a
			// bare 204 with no CORS grant, so the browser blocks them.
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// --- In-memory rate limiting (Fase 1) -----------------------------------
//
// Fixed-window counters in process memory. This is acceptable for a
// single Fase 1 instance and is documented as such in backend/README.md:
// with multiple replicas the effective limit multiplies per replica, and
// counters reset on restart. Move to Redis (already in docker-compose)
// before scaling out. Keys use the client IP: the TCP peer, unless the
// peer is a configured trusted proxy (TRUSTED_PROXY), in which case
// X-Forwarded-For is honoured. Without TRUSTED_PROXY, XFF is ignored
// entirely — a client could otherwise spoof it to dodge every limit.

type rateLimiter struct {
	mu        sync.Mutex
	buckets   map[string]*bucket
	lastSweep time.Time
}

type bucket struct {
	count int
	reset time.Time
}

func newRateLimiter() *rateLimiter {
	return &rateLimiter{buckets: map[string]*bucket{}}
}

// allow reports whether one more request fits in the window, and how long
// to wait when it does not.
func (l *rateLimiter) allow(key string, limit int, window time.Duration) (bool, time.Duration) {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	// Sweep expired buckets at most once a minute: sweeping on
	// every request once the map is large would make the limiter
	// itself the DoS (full-map scan per request under the mutex).
	if len(l.buckets) > 10000 && now.Sub(l.lastSweep) > time.Minute {
		l.lastSweep = now
		for k, b := range l.buckets {
			if now.After(b.reset) {
				delete(l.buckets, k)
			}
		}
	}
	b := l.buckets[key]
	if b == nil || now.After(b.reset) {
		l.buckets[key] = &bucket{count: 1, reset: now.Add(window)}
		return true, 0
	}
	if b.count >= limit {
		return false, time.Until(b.reset)
	}
	b.count++
	return true, 0
}

type keyFunc func(r *http.Request) string

// trustedProxies parses TRUSTED_PROXY once: a comma-separated list
// of proxy IPs or CIDRs (e.g. "127.0.0.1,10.0.0.0/8"). Empty/unset
// (the default) trusts nobody. "*" trusts any peer — only safe when
// the process is unreachable except through the proxy.
var trustedProxies = sync.OnceValue(func() []netip.Prefix {
	return parseTrustedProxies(os.Getenv("TRUSTED_PROXY"))
})

func parseTrustedProxies(raw string) []netip.Prefix {
	var out []netip.Prefix
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" || strings.EqualFold(part, "false") {
			continue
		}
		if part == "*" || strings.EqualFold(part, "true") {
			out = append(out,
				netip.MustParsePrefix("0.0.0.0/0"),
				netip.MustParsePrefix("::/0"))
			continue
		}
		if prefix, err := netip.ParsePrefix(part); err == nil {
			out = append(out, prefix.Masked())
			continue
		}
		if addr, err := netip.ParseAddr(part); err == nil {
			out = append(out, netip.PrefixFrom(addr, addr.BitLen()))
		}
		// Unparseable entries are ignored (fail closed: that proxy
		// simply is not trusted).
	}
	return out
}

func isTrustedProxy(addr netip.Addr, trusted []netip.Prefix) bool {
	for _, prefix := range trusted {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

// clientIP resolves the rate-limit IP. X-Forwarded-For is consulted
// ONLY when the direct peer is a trusted proxy; then the chain is
// walked right-to-left past trusted hops and the first untrusted
// address is the client (spoofed entries left of the real client
// are ignored).
func clientIP(r *http.Request, trusted []netip.Prefix) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil || len(trusted) == 0 || !isTrustedProxy(peer, trusted) {
		return host
	}
	xff := r.Header.Get("X-Forwarded-For")
	if xff == "" {
		return host
	}
	parts := strings.Split(xff, ",")
	for i := len(parts) - 1; i >= 0; i-- {
		addr, err := netip.ParseAddr(strings.TrimSpace(parts[i]))
		if err != nil {
			return host
		}
		if !isTrustedProxy(addr, trusted) {
			return addr.String()
		}
		if i == 0 {
			return addr.String()
		}
	}
	return host
}

func ipKey(r *http.Request) string {
	return clientIP(r, trustedProxies())
}

func userKey(r *http.Request) string {
	if u, ok := userFromContext(r.Context()); ok {
		return "u:" + u.ID
	}
	return "ip:" + ipKey(r)
}

func userIPKey(r *http.Request) string {
	return userKey(r) + "|" + ipKey(r)
}

func (s *server) rateLimit(name string, limit int, window time.Duration, key keyFunc) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if s.cfg.RateLimitDisabled {
				next.ServeHTTP(w, r)
				return
			}
			ok, retry := s.limiter.allow(name+":"+key(r), limit, window)
			if !ok {
				secs := int(retry.Seconds()) + 1
				w.Header().Set("Retry-After", strconv.Itoa(secs))
				writeError(w, http.StatusTooManyRequests, "rate_limited")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// blocked reports whether key is already at limit in its current
// window, without consuming a slot. Paired with record for
// failure-only limiting (login): successes never consume, so a
// busy legitimate session (or an audit cycling through accounts)
// cannot lock itself out, while credential stuffing still hits
// the ceiling on failures alone.
func (l *rateLimiter) blocked(key string, limit int) (bool, time.Duration) {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.buckets[key]
	if b == nil || now.After(b.reset) || b.count < limit {
		return false, 0
	}
	return true, time.Until(b.reset)
}

// record consumes one slot in key's window (starting it if needed).
func (l *rateLimiter) record(key string, window time.Duration) {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.buckets[key]
	if b == nil || now.After(b.reset) {
		l.buckets[key] = &bucket{count: 1, reset: now.Add(window)}
		return
	}
	b.count++
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Write(b []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(b)
}

// rateLimitFailures is rateLimit for credential endpoints: only
// 401 responses consume the budget. A client already at the
// failure ceiling gets 429 even with the right password (that is
// the stuffing lockout), but successful logins are free, so
// normal use and multi-account auditing never trip it.
func (s *server) rateLimitFailures(name string, limit int, window time.Duration, key keyFunc) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if s.cfg.RateLimitDisabled {
				next.ServeHTTP(w, r)
				return
			}
			k := name + ":" + key(r)
			if blocked, retry := s.limiter.blocked(k, limit); blocked {
				secs := int(retry.Seconds()) + 1
				w.Header().Set("Retry-After", strconv.Itoa(secs))
				writeError(w, http.StatusTooManyRequests, "rate_limited")
				return
			}
			rec := &statusRecorder{ResponseWriter: w}
			next.ServeHTTP(rec, r)
			if rec.status == http.StatusUnauthorized {
				s.limiter.record(k, window)
			}
		})
	}
}
