package app

import (
	"context"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type ctxKey int

const userCtxKey ctxKey = iota

type user struct {
	ID                string `json:"id"`
	DisplayName       string `json:"display_name"`
	Email             string `json:"email"`
	Role              string `json:"role"`
	PreferredLanguage string `json:"preferred_language"`
	// Roles is the activity-derived display list, populated by /me.
	Roles []string `json:"roles,omitempty"`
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
			`SELECT id::text, display_name, email::text, role, preferred_language
			   FROM users WHERE id = $1`, claims.Subject).
			Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userCtxKey, u)))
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
					`SELECT id::text, display_name, email::text, role, preferred_language
					   FROM users WHERE id = $1`, claims.Subject).
					Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage)
				if err == nil {
					r = r.WithContext(context.WithValue(r.Context(), userCtxKey, u))
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

// isAdmin reports staff status: admin or super_admin (the top staff
// role; for now it simply passes every admin check, platform-level
// powers like fee/config changes come later).
func isAdmin(u user) bool { return u.Role == "admin" || u.Role == "super_admin" }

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
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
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
// before scaling out. Keys use the TCP peer IP only — X-Forwarded-For is
// deliberately not trusted until a trusted-proxy config exists.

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

func ipKey(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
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
