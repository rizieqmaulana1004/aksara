// Package app is the Aksara Fase 1 HTTP API: auth (JWT access + rotating
// refresh tokens), public novel reads, anti-scrape chapter content
// (paragraph chunks, no-store, locked chapters leak nothing), author
// writes, and the coin endpoints from internal/coins.
//
// Security posture: strict JSON decoding everywhere (unknown fields are
// rejected, so a client can never smuggle an "amount"), server-side
// validation on every input, generic error messages, per-IP/per-user
// rate limiting, strict CORS allowlist, security headers, body size
// limits, and request timeouts.
package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	"aksara/backend/internal/coins"
	"aksara/backend/internal/config"
)

type server struct {
	pool    *pgxpool.Pool
	sqlDB   *sql.DB
	cfg     config.Config
	limiter *rateLimiter
}

// New builds the full HTTP handler. pool serves app queries; sqlDB (pgx
// stdlib) serves the reused coin package.
func New(pool *pgxpool.Pool, sqlDB *sql.DB, cfg config.Config) http.Handler {
	s := &server{pool: pool, sqlDB: sqlDB, cfg: cfg, limiter: newRateLimiter()}

	coinHandler := coins.Handler{
		DB: sqlDB,
		// The user comes only from RequireAuth's verified JWT context.
		Auth: func(r *http.Request) (string, bool) {
			u, ok := userFromContext(r.Context())
			return u.ID, ok
		},
	}
	coinMux := coinHandler.Routes()

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(s.securityHeaders)
	r.Use(s.cors)
	r.Use(requestTimeout(15 * time.Second))
	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed")
	})

	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})
	})

	r.Route("/api/v1", func(r chi.Router) {
		// Auth: rate limited per IP (credential stuffing / signup spam).
		r.Group(func(r chi.Router) {
			r.Use(s.rateLimit("auth", 30, time.Minute, ipKey))
			r.Post("/auth/register", s.register)
			r.Post("/auth/login", s.login)
			r.Post("/auth/refresh", s.refresh)
			r.Post("/auth/logout", s.logout)
		})

		r.With(s.requireAuth).Get("/me", s.me)

		// Public catalogue reads (metadata only, never chapter bodies).
		r.Get("/novels", s.listNovels)
		r.Get("/novels/{slug}", s.getNovel)
		r.Get("/novels/{slug}/chapters", s.listChapters)

		// Chapter content: authenticated, rate limited per user+IP.
		r.With(s.requireAuth, s.rateLimit("content", 180, time.Minute, userIPKey)).
			Get("/novels/{slug}/chapters/{number}", s.getChapterContent)

		// Author writes.
		r.Group(func(r chi.Router) {
			r.Use(s.requireAuth)
			r.Use(requireRole("author", "admin"))
			r.Use(s.rateLimit("author", 60, time.Minute, userKey))
			r.Post("/author/novels", s.createNovel)
			r.Post("/author/novels/{slug}/chapters", s.createChapter)
		})

		// Coin endpoints (internal/coins), authenticated + rate limited.
		r.Group(func(r chi.Router) {
			r.Use(s.requireAuth)
			r.Use(s.rateLimit("coins", 120, time.Minute, userKey))
			r.Post("/coins/check-in", coinMux.ServeHTTP)
			r.Get("/me/coins", coinMux.ServeHTTP)
			r.Post("/reading/heartbeat", coinMux.ServeHTTP)
			r.Post("/reading/complete", coinMux.ServeHTTP)
			r.Post("/chapters/{id}/unlock", coinMux.ServeHTTP)
		})
	})
	return r
}

func requestTimeout(d time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), d)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// writeError sends the contract error shape: {"error": "<code>"}.
func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, map[string]any{"error": code})
}

func (s *server) serverError(w http.ResponseWriter, err error) {
	// Log the detail server-side; the client only ever sees "internal".
	log.Printf("aksara: internal error: %v", err)
	writeError(w, http.StatusInternalServerError, "internal")
}

// decodeStrict decodes one JSON object with a size cap and unknown-field
// rejection. An empty body is allowed only when allowEmpty is true.
func decodeStrict(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64, allowEmpty bool) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		if allowEmpty && errors.Is(err, io.EOF) {
			return true
		}
		writeError(w, http.StatusBadRequest, "invalid_body")
		return false
	}
	if dec.More() {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return false
	}
	return true
}
