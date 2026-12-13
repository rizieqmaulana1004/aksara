package app

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

const (
	accessTokenTTL  = 15 * time.Minute
	refreshTokenTTL = 30 * 24 * time.Hour
	jwtIssuer       = "novelovia"
	bcryptCost      = 12
)

// dummyHash lets login run a bcrypt comparison even when the account does
// not exist (or has no password), so response timing does not reveal
// which emails are registered. It is a hash of a random throwaway value.
const dummyHash = "$2a$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"

var emailRe = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)

// --- JWT (HS256 only) -----------------------------------------------------

type accessClaims struct {
	Subject   string `json:"sub"`
	Role      string `json:"role"`
	Issuer    string `json:"iss"`
	IssuedAt  int64  `json:"iat"`
	ExpiresAt int64  `json:"exp"`
	ID        string `json:"jti"`
}

func b64url(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func signAccessToken(secret string, u user) (string, error) {
	jti := make([]byte, 16)
	if _, err := rand.Read(jti); err != nil {
		return "", err
	}
	now := time.Now()
	header := b64url([]byte(`{"alg":"HS256","typ":"JWT"}`))
	payload, err := json.Marshal(accessClaims{
		Subject: u.ID, Role: u.Role, Issuer: jwtIssuer,
		IssuedAt: now.Unix(), ExpiresAt: now.Add(accessTokenTTL).Unix(),
		ID: hex.EncodeToString(jti),
	})
	if err != nil {
		return "", err
	}
	signing := header + "." + b64url(payload)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(signing))
	return signing + "." + b64url(mac.Sum(nil)), nil
}

var errInvalidToken = errors.New("invalid token")

// verifyAccessToken pins alg=HS256 (no alg confusion), checks the HMAC in
// constant time, and validates exp/iss/sub.
func verifyAccessToken(secret, token string) (accessClaims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return accessClaims{}, errInvalidToken
	}
	headerBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return accessClaims{}, errInvalidToken
	}
	var header struct {
		Alg string `json:"alg"`
		Typ string `json:"typ"`
	}
	if err := json.Unmarshal(headerBytes, &header); err != nil || header.Alg != "HS256" {
		return accessClaims{}, errInvalidToken
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(parts[0] + "." + parts[1]))
	expected := mac.Sum(nil)
	got, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || subtle.ConstantTimeCompare(got, expected) != 1 {
		return accessClaims{}, errInvalidToken
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return accessClaims{}, errInvalidToken
	}
	var claims accessClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return accessClaims{}, errInvalidToken
	}
	now := time.Now().Unix()
	if claims.Issuer != jwtIssuer || claims.Subject == "" ||
		claims.ExpiresAt <= now || claims.IssuedAt > now+60 {
		return accessClaims{}, errInvalidToken
	}
	return claims, nil
}

// --- Refresh tokens -------------------------------------------------------

// newRefreshToken returns the raw opaque token (sent to the client once)
// and its SHA-256 hash (the only thing stored).
func newRefreshToken() (raw, hash string, err error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", err
	}
	raw = base64.RawURLEncoding.EncodeToString(b)
	return raw, hashRefreshToken(raw), nil
}

func hashRefreshToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func newFamilyID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return hex.EncodeToString(b[0:4]) + "-" + hex.EncodeToString(b[4:6]) + "-" +
		hex.EncodeToString(b[6:8]) + "-" + hex.EncodeToString(b[8:10]) + "-" +
		hex.EncodeToString(b[10:16]), nil
}

type authResponse struct {
	User         user   `json:"user"`
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
}

// issueTokens creates a refresh token row (in tx) and signs an access token.
func (s *server) issueTokens(ctx context.Context, tx pgx.Tx, u user, familyID string) (authResponse, error) {
	raw, hash, err := newRefreshToken()
	if err != nil {
		return authResponse{}, err
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
		 VALUES ($1, $2, $3, $4)`,
		u.ID, hash, familyID, time.Now().Add(refreshTokenTTL)); err != nil {
		return authResponse{}, err
	}
	access, err := signAccessToken(s.cfg.JWTSecret, u)
	if err != nil {
		return authResponse{}, err
	}
	return authResponse{
		User: u, AccessToken: access, RefreshToken: raw,
		TokenType: "Bearer", ExpiresIn: int(accessTokenTTL.Seconds()),
	}, nil
}

// startSession issues tokens in a fresh refresh-token family.
func (s *server) startSession(ctx context.Context, u user) (authResponse, error) {
	familyID, err := newFamilyID()
	if err != nil {
		return authResponse{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return authResponse{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	resp, err := s.issueTokens(ctx, tx, u, familyID)
	if err != nil {
		return authResponse{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return authResponse{}, err
	}
	return resp, nil
}

// --- Handlers -------------------------------------------------------------

type registerBody struct {
	DisplayName       string `json:"display_name"`
	Email             string `json:"email"`
	Password          string `json:"password"`
	PreferredLanguage string `json:"preferred_language"`
	Role              string `json:"role"`
}

func (s *server) register(w http.ResponseWriter, r *http.Request) {
	var body registerBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	body.DisplayName = strings.TrimSpace(body.DisplayName)
	body.Email = strings.ToLower(strings.TrimSpace(body.Email))
	if body.Role == "" {
		body.Role = "reader"
	}
	if body.PreferredLanguage == "" {
		body.PreferredLanguage = "id"
	}
	// Admin/super_admin are NEVER self-assignable; only reader/author may register.
	if body.Role != "reader" && body.Role != "author" {
		writeError(w, http.StatusBadRequest, "invalid_role")
		return
	}
	if utf8.RuneCountInString(body.DisplayName) < 1 || utf8.RuneCountInString(body.DisplayName) > 80 ||
		len(body.Email) > 254 || !emailRe.MatchString(body.Email) ||
		len(body.Password) < 8 || len(body.Password) > 72 ||
		(body.PreferredLanguage != "id" && body.PreferredLanguage != "en") {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(body.Password), bcryptCost)
	if err != nil {
		s.serverError(w, err)
		return
	}
	var u user
	err = s.pool.QueryRow(r.Context(),
		`INSERT INTO users (display_name, email, password_hash, role, preferred_language)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id::text, display_name, email::text, role, preferred_language`,
		body.DisplayName, body.Email, string(hash), body.Role, body.PreferredLanguage).
		Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeError(w, http.StatusConflict, "email_taken")
			return
		}
		s.serverError(w, err)
		return
	}
	resp, err := s.startSession(r.Context(), u)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, resp)
}

type loginBody struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var body loginBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	body.Email = strings.ToLower(strings.TrimSpace(body.Email))
	if body.Email == "" || body.Password == "" || len(body.Password) > 72 {
		writeError(w, http.StatusUnauthorized, "invalid_credentials")
		return
	}
	var u user
	var passwordHash *string
	err := s.pool.QueryRow(r.Context(),
		`SELECT id::text, display_name, email::text, role, preferred_language, password_hash
		   FROM users WHERE email = $1`, body.Email).
		Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage, &passwordHash)
	stored := dummyHash
	if err == nil && passwordHash != nil {
		stored = *passwordHash
	}
	// Always run bcrypt (against the dummy hash when there is no usable
	// account) and answer with one generic error either way.
	compareErr := bcrypt.CompareHashAndPassword([]byte(stored), []byte(body.Password))
	if err != nil || passwordHash == nil || compareErr != nil {
		writeError(w, http.StatusUnauthorized, "invalid_credentials")
		return
	}
	resp, err := s.startSession(r.Context(), u)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

type refreshBody struct {
	RefreshToken string `json:"refresh_token"`
}

// refresh rotates the refresh token: the presented token is revoked and a
// new one in the same family is issued. Presenting an already-revoked
// token means reuse (possible theft): the whole family is revoked.
func (s *server) refresh(w http.ResponseWriter, r *http.Request) {
	var body refreshBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	if body.RefreshToken == "" {
		writeError(w, http.StatusUnauthorized, "invalid_refresh_token")
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		userID, familyID string
		expiresAt        time.Time
		revokedAt        *time.Time
	)
	err = tx.QueryRow(ctx,
		`SELECT user_id::text, family_id::text, expires_at, revoked_at
		   FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
		hashRefreshToken(body.RefreshToken)).
		Scan(&userID, &familyID, &expiresAt, &revokedAt)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid_refresh_token")
		return
	}
	if revokedAt != nil {
		// Reuse of a rotated/revoked token: kill the entire family.
		if _, err := tx.Exec(ctx,
			`UPDATE refresh_tokens SET revoked_at = now()
			  WHERE family_id = $1 AND revoked_at IS NULL`, familyID); err != nil {
			s.serverError(w, err)
			return
		}
		if err := tx.Commit(ctx); err != nil {
			s.serverError(w, err)
			return
		}
		writeError(w, http.StatusUnauthorized, "invalid_refresh_token")
		return
	}
	if time.Now().After(expiresAt) {
		writeError(w, http.StatusUnauthorized, "invalid_refresh_token")
		return
	}
	if _, err := tx.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`,
		hashRefreshToken(body.RefreshToken)); err != nil {
		s.serverError(w, err)
		return
	}
	var u user
	if err := tx.QueryRow(ctx,
		`SELECT id::text, display_name, email::text, role, preferred_language
		   FROM users WHERE id = $1`, userID).
		Scan(&u.ID, &u.DisplayName, &u.Email, &u.Role, &u.PreferredLanguage); err != nil {
		writeError(w, http.StatusUnauthorized, "invalid_refresh_token")
		return
	}
	resp, err := s.issueTokens(ctx, tx, u, familyID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// logout revokes the presented refresh token. Idempotent: unknown or
// already-revoked tokens still get 204 (no existence oracle).
func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	var body refreshBody
	if !decodeStrict(w, r, &body, 8192, true) {
		return
	}
	if body.RefreshToken != "" {
		if _, err := s.pool.Exec(r.Context(),
			`UPDATE refresh_tokens SET revoked_at = now()
			  WHERE token_hash = $1 AND revoked_at IS NULL`,
			hashRefreshToken(body.RefreshToken)); err != nil {
			s.serverError(w, err)
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) me(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if roles, err := s.derivedRoles(r.Context(), u); err == nil {
		u.Roles = roles
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}
