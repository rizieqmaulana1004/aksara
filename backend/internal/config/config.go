// Package config loads backend configuration from environment variables,
// falling back to a local .env file (./.env or backend/.env) for values
// not set in the real environment. No secret has a default:
// DATABASE_URL and JWT_SECRET must be provided.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	DatabaseURL string
	JWTSecret   string
	Port        int
	// CORSOrigins is the exact allowlist for browser origins.
	CORSOrigins []string
	AutoMigrate bool
	// UploadDir holds user uploads (novel covers) on disk. Full-VPS
	// deployment mounts a volume here; object storage (R2) later.
	UploadDir string
	// RateLimitDisabled turns off the in-memory rate limiter.
	// Test-only: never set from the environment.
	RateLimitDisabled bool
	// MinChapterWords is the minimum word count a chapter needs
	// before it may be published or scheduled (Maulana,
	// 2026-12-15: Novelovia is a novel platform, so 1,000 words
	// per chapter). Drafts may be shorter; chapters already live
	// are never pulled back. Load() sets the default; only tests
	// lower it (short fixture chapters), never the environment.
	MinChapterWords int
	// PaymentProvider selects the coin-purchase provider:
	// "sandbox" (local, no real money — checkout is a frontend
	// page that calls the sandbox-pay endpoint), "midtrans"
	// (Snap), or "xendit" (stub). Default: midtrans when
	// MIDTRANS_SERVER_KEY is set, otherwise the clearly-labelled
	// local sandbox. PAYMENT_PROVIDER overrides either way; a
	// provider selected without its key fails loudly at order
	// time instead of pretending to charge (payments.go).
	PaymentProvider string
	// Midtrans keys come ONLY from the environment, never from
	// code or the repo. ServerKey authenticates Snap transaction
	// creation + webhook signature verification; ClientKey is
	// the public key the frontend needs for Snap.js.
	// MidtransIsProduction picks app.midtrans.com (true) vs
	// app.sandbox.midtrans.com (false).
	MidtransServerKey    string
	MidtransClientKey    string
	MidtransIsProduction bool
	// XenditSecretKey: empty = Xendit not configured (stub).
	XenditSecretKey string
	// PaymentWebhookSecret verifies provider webhooks
	// (HMAC-SHA256 hex of the raw body, X-Webhook-Signature).
	// Empty = webhooks are refused (fail closed), never trusted.
	PaymentWebhookSecret string
	// FrontendBaseURL prefixes relative checkout paths when set
	// (e.g. https://novelovia.com); empty keeps them relative.
	FrontendBaseURL string
}

// DefaultMinChapterWords is the publish/schedule word floor.
const DefaultMinChapterWords = 1000

// DatabaseURL returns DATABASE_URL or an error (used by cmd/migrate,
// which does not need the JWT secret).
func DatabaseURL() (string, error) {
	if err := LoadDotEnv(); err != nil {
		return "", err
	}
	u := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if u == "" {
		return "", errors.New("DATABASE_URL is required")
	}
	return u, nil
}

func Load() (Config, error) {
	if err := LoadDotEnv(); err != nil {
		return Config{}, err
	}
	var cfg Config
	var err error
	if cfg.DatabaseURL, err = DatabaseURL(); err != nil {
		return cfg, err
	}
	cfg.JWTSecret = os.Getenv("JWT_SECRET")
	if len(cfg.JWTSecret) < 32 {
		return cfg, errors.New("JWT_SECRET is required and must be at least 32 characters")
	}
	cfg.Port = 8080
	if v := strings.TrimSpace(os.Getenv("PORT")); v != "" {
		p, err := strconv.Atoi(v)
		if err != nil || p < 1 || p > 65535 {
			return cfg, fmt.Errorf("PORT must be a valid port number, got %q", v)
		}
		cfg.Port = p
	}
	cfg.CORSOrigins = []string{"http://localhost:3000"}
	if v := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS")); v != "" {
		cfg.CORSOrigins = nil
		for _, o := range strings.Split(v, ",") {
			if o = strings.TrimSpace(o); o != "" {
				cfg.CORSOrigins = append(cfg.CORSOrigins, o)
			}
		}
		if len(cfg.CORSOrigins) == 0 {
			return cfg, errors.New("CORS_ALLOWED_ORIGINS must list at least one origin")
		}
	}
	if v := strings.TrimSpace(os.Getenv("AUTO_MIGRATE")); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return cfg, fmt.Errorf("AUTO_MIGRATE must be true or false, got %q", v)
		}
		cfg.AutoMigrate = b
	}
	cfg.MinChapterWords = DefaultMinChapterWords
	cfg.UploadDir = "uploads"
	if v := strings.TrimSpace(os.Getenv("UPLOAD_DIR")); v != "" {
		cfg.UploadDir = v
	}
	cfg.MidtransServerKey = strings.TrimSpace(os.Getenv("MIDTRANS_SERVER_KEY"))
	cfg.MidtransClientKey = strings.TrimSpace(os.Getenv("MIDTRANS_CLIENT_KEY"))
	if v := strings.TrimSpace(os.Getenv("MIDTRANS_IS_PRODUCTION")); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return cfg, fmt.Errorf("MIDTRANS_IS_PRODUCTION must be true or false, got %q", v)
		}
		cfg.MidtransIsProduction = b
	}
	cfg.PaymentProvider = "sandbox"
	if cfg.MidtransServerKey != "" {
		cfg.PaymentProvider = "midtrans"
	}
	if v := strings.ToLower(strings.TrimSpace(os.Getenv("PAYMENT_PROVIDER"))); v != "" {
		switch v {
		case "sandbox", "midtrans", "xendit":
			cfg.PaymentProvider = v
		default:
			return cfg, fmt.Errorf("PAYMENT_PROVIDER must be sandbox, midtrans, or xendit, got %q", v)
		}
	}
	cfg.XenditSecretKey = strings.TrimSpace(os.Getenv("XENDIT_SECRET_KEY"))
	cfg.PaymentWebhookSecret = strings.TrimSpace(os.Getenv("PAYMENT_WEBHOOK_SECRET"))
	cfg.FrontendBaseURL = strings.TrimSuffix(
		strings.TrimSpace(os.Getenv("FRONTEND_BASE_URL")), "/")
	return cfg, nil
}
