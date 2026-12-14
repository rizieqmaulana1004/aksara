package app

// Self-service profile endpoints (Pengaturan): display name /
// language, password change, and email change. Credential changes
// require the current password and revoke every refresh token, so
// other sessions must log in again with the new credential. (The
// stateless access token still lives out its <=15min TTL.)

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

type patchProfileBody struct {
	DisplayName       *string `json:"display_name"`
	PreferredLanguage *string `json:"preferred_language"`
}

// patchProfile: PATCH /me/profile {display_name?, preferred_language?}
func (s *server) patchProfile(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body patchProfileBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	if body.DisplayName == nil && body.PreferredLanguage == nil {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	name := u.DisplayName
	if body.DisplayName != nil {
		name = strings.TrimSpace(*body.DisplayName)
		if n := utf8.RuneCountInString(name); n < 1 || n > 80 {
			writeError(w, http.StatusBadRequest, "invalid_body")
			return
		}
	}
	lang := u.PreferredLanguage
	if body.PreferredLanguage != nil {
		lang = strings.ToLower(strings.TrimSpace(*body.PreferredLanguage))
		if lang != "id" && lang != "en" {
			writeError(w, http.StatusBadRequest, "invalid_body")
			return
		}
	}
	var updated user
	err := s.pool.QueryRow(r.Context(),
		`UPDATE users SET display_name = $2, preferred_language = $3,
		        updated_at = now()
		  WHERE id = $1
		  RETURNING id::text, display_name, email::text, role,
		            preferred_language`,
		u.ID, name, lang).
		Scan(&updated.ID, &updated.DisplayName, &updated.Email,
			&updated.Role, &updated.PreferredLanguage)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

// verifyCurrentPassword checks the caller's current password with
// the same dummy-hash timing guard as login. Writes the error and
// returns false on mismatch.
func (s *server) verifyCurrentPassword(w http.ResponseWriter, r *http.Request, u user, password string) bool {
	if password == "" || len(password) > 72 {
		writeError(w, http.StatusUnauthorized, "invalid_credentials")
		return false
	}
	var passwordHash *string
	err := s.pool.QueryRow(r.Context(),
		`SELECT password_hash FROM users WHERE id = $1`, u.ID).
		Scan(&passwordHash)
	stored := dummyHash
	if err == nil && passwordHash != nil {
		stored = *passwordHash
	}
	compareErr := bcrypt.CompareHashAndPassword([]byte(stored), []byte(password))
	if err != nil || passwordHash == nil || compareErr != nil {
		writeError(w, http.StatusUnauthorized, "invalid_credentials")
		return false
	}
	return true
}

type changePasswordBody struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// changePassword: POST /me/change-password
// {current_password, new_password}. Revokes all refresh tokens.
func (s *server) changePassword(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body changePasswordBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	if len(body.NewPassword) < 8 || len(body.NewPassword) > 72 {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if !s.verifyCurrentPassword(w, r, u, body.CurrentPassword) {
		return
	}
	if body.NewPassword == body.CurrentPassword {
		writeError(w, http.StatusBadRequest, "password_unchanged")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), bcryptCost)
	if err != nil {
		s.serverError(w, err)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	if _, err := tx.Exec(r.Context(),
		`UPDATE users SET password_hash = $2, updated_at = now()
		  WHERE id = $1`, u.ID, string(hash)); err != nil {
		s.serverError(w, err)
		return
	}
	if _, err := tx.Exec(r.Context(),
		`UPDATE refresh_tokens
		    SET revoked_at = now(), revoked_reason = 'password_change'
		  WHERE user_id = $1 AND revoked_at IS NULL`, u.ID); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

type changeEmailBody struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// changeEmail: PATCH /me/email {email, password}. Password-confirmed;
// the new address starts unverified (email_verified_at cleared,
// 000021) and all refresh tokens are revoked.
func (s *server) changeEmail(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body changeEmailBody
	if !decodeStrict(w, r, &body, 8192, false) {
		return
	}
	body.Email = strings.ToLower(strings.TrimSpace(body.Email))
	if len(body.Email) > 254 || !emailRe.MatchString(body.Email) {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if !s.verifyCurrentPassword(w, r, u, body.Password) {
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	var updated user
	err = tx.QueryRow(r.Context(),
		`UPDATE users SET email = $2, email_verified_at = NULL,
		        updated_at = now()
		  WHERE id = $1
		  RETURNING id::text, display_name, email::text, role,
		            preferred_language`,
		u.ID, body.Email).
		Scan(&updated.ID, &updated.DisplayName, &updated.Email,
			&updated.Role, &updated.PreferredLanguage)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeError(w, http.StatusConflict, "email_taken")
			return
		}
		s.serverError(w, err)
		return
	}
	if _, err := tx.Exec(r.Context(),
		`UPDATE refresh_tokens
		    SET revoked_at = now(), revoked_reason = 'password_change'
		  WHERE user_id = $1 AND revoked_at IS NULL`, u.ID); err != nil {
		s.serverError(w, err)
		return
	}
	// The new address starts unverified: issue its verification
	// token in the same tx and email it (best-effort; the raw
	// token is never returned in the response here).
	verifyToken, err := issueEmailVerificationToken(r.Context(), tx, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		s.serverError(w, err)
		return
	}
	sendVerificationEmail(updated.Email, verifyToken)
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}
