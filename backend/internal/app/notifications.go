package app

// In-app notification center (migration 000028). Events insert one
// row for the counterparty — never for the actor themself — and the
// bell renders kind + payload through i18n templates, so copy lives
// in the dictionaries, not in stored rows. Payload is display
// context only (actor name, novel title, chapter number); locked
// chapter text is never copied here. Notification failure must
// never fail the business action that caused it: notify() is
// best-effort and swallows its own errors after the action commits.

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
)

var notificationCategories = []string{
	"comments", "contracts", "marketplace", "fanfic",
	"suggestions", "cover", "audiobook", "system",
}

func validNotificationCategory(category string) bool {
	for _, c := range notificationCategories {
		if c == category {
			return true
		}
	}
	return false
}

// notify inserts one notification for recipientID unless it is the
// actor themself or the recipient disabled the category. href is an
// internal path the bell deep-links to.
func (s *server) notify(ctx context.Context, recipientID, actorID, kind, category, href string, payload map[string]any) {
	if recipientID == "" || recipientID == actorID {
		return
	}
	if !validNotificationCategory(category) {
		category = "system"
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		raw = []byte("{}")
	}
	var actor any
	if actorID != "" {
		actor = actorID
	}
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO notifications (user_id, actor_id, kind, category, href, payload)
		SELECT $1, $2, $3, $4, $5, $6
		WHERE NOT EXISTS (
		  SELECT 1 FROM notification_preferences
		   WHERE user_id = $1 AND category = $4 AND enabled = false)`,
		recipientID, actor, kind, category, href, raw)
}

type notificationJSON struct {
	ID        string          `json:"id"`
	Kind      string          `json:"kind"`
	Category  string          `json:"category"`
	Href      string          `json:"href"`
	Payload   json.RawMessage `json:"payload"`
	Read      bool            `json:"read"`
	CreatedAt time.Time       `json:"created_at"`
}

// listNotifications: GET /me/notifications?limit=30 — newest first,
// plus the unread badge count in the same response.
func (s *server) listNotifications(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	limit := 30
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			limit = parsed
		}
	}
	if limit > 100 {
		limit = 100
	}
	rows, err := s.pool.Query(r.Context(), `
		SELECT id::text, kind, category, href, payload,
		       read_at IS NOT NULL, created_at
		  FROM notifications
		 WHERE user_id = $1
		 ORDER BY created_at DESC
		 LIMIT $2`, u.ID, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	items := []notificationJSON{}
	for rows.Next() {
		var item notificationJSON
		if err := rows.Scan(&item.ID, &item.Kind, &item.Category, &item.Href,
			&item.Payload, &item.Read, &item.CreatedAt); err != nil {
			s.serverError(w, err)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	var unread int64
	if err := s.pool.QueryRow(r.Context(), `
		SELECT COUNT(*) FROM notifications
		 WHERE user_id = $1 AND read_at IS NULL`, u.ID).Scan(&unread); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"notifications": items, "unread_count": unread,
	})
}

// markNotificationsRead: POST /me/notifications/read
// Body {ids:[...]} marks those, {all:true} marks everything.
func (s *server) markNotificationsRead(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body struct {
		IDs []string `json:"ids"`
		All bool     `json:"all"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil && !body.All {
		// Empty body is treated as mark-all for bell UX simplicity.
		body.All = true
	}
	var err error
	if body.All {
		_, err = s.pool.Exec(r.Context(), `
			UPDATE notifications SET read_at = now()
			 WHERE user_id = $1 AND read_at IS NULL`, u.ID)
	} else if len(body.IDs) > 0 {
		_, err = s.pool.Exec(r.Context(), `
			UPDATE notifications SET read_at = now()
			 WHERE user_id = $1 AND read_at IS NULL AND id = ANY($2::uuid[])`,
			u.ID, body.IDs)
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	var unread int64
	if err := s.pool.QueryRow(r.Context(), `
		SELECT COUNT(*) FROM notifications
		 WHERE user_id = $1 AND read_at IS NULL`, u.ID).Scan(&unread); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"unread_count": unread})
}

// notificationPreferences: GET /me/notification-preferences
func (s *server) getNotificationPreferences(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	rows, err := s.pool.Query(r.Context(), `
		SELECT category, enabled FROM notification_preferences
		 WHERE user_id = $1`, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	prefs := map[string]bool{}
	for _, category := range notificationCategories {
		prefs[category] = true
	}
	for rows.Next() {
		var category string
		var enabled bool
		if err := rows.Scan(&category, &enabled); err != nil {
			s.serverError(w, err)
			return
		}
		prefs[category] = enabled
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preferences": prefs})
}

// updateNotificationPreference: PUT /me/notification-preferences/{category}
func (s *server) updateNotificationPreference(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	category := chi.URLParam(r, "category")
	if !validNotificationCategory(category) {
		writeError(w, http.StatusBadRequest, "invalid_category")
		return
	}
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if _, err := s.pool.Exec(r.Context(), `
		INSERT INTO notification_preferences (user_id, category, enabled, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (user_id, category)
		DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
		u.ID, category, body.Enabled); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"category": category, "enabled": body.Enabled,
	})
}

// notifyNovelAuthor resolves a chapter's novel/author and notifies
// the author about reader activity on it. Best-effort like notify.
func (s *server) notifyNovelAuthor(ctx context.Context, chapterID, actorID, actorName, kind string) {
	var authorID, slug, title string
	var number int
	err := s.pool.QueryRow(ctx, `
		SELECT n.author_id::text, n.slug, n.title, c.number
		  FROM chapters c JOIN novels n ON n.id = c.novel_id
		 WHERE c.id = $1`, chapterID).Scan(&authorID, &slug, &title, &number)
	if err != nil {
		return
	}
	s.notify(ctx, authorID, actorID, kind, "comments",
		"/studio?view=comments",
		map[string]any{
			"actor_name": actorName, "novel_title": title,
			"novel_slug": slug, "chapter_number": number,
		})
}

// notifyContractCounterparty notifies the other party of a
// marketplace contract about an event the actor just caused.
func (s *server) notifyContractCounterparty(ctx context.Context, contractID, actorID, actorName, kind string) {
	var writerID, workerID, title string
	err := s.pool.QueryRow(ctx, `
		SELECT c.writer_id::text, c.worker_id::text, n.title
		  FROM contracts c JOIN novels n ON n.id = c.novel_id
		 WHERE c.id = $1`, contractID).Scan(&writerID, &workerID, &title)
	if err != nil {
		return
	}
	recipient := writerID
	if actorID == writerID {
		recipient = workerID
	}
	s.notify(ctx, recipient, actorID, kind, "contracts",
		"/contracts/"+contractID,
		map[string]any{"actor_name": actorName, "novel_title": title})
}
