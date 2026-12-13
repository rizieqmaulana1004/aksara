package app

// Library: a reader's saved novels + last-read position. Reuses the
// Fase 1 tables library_entries / reading_progress (migration 000001) —
// no new migration needed. Maulana's rule: last-read lives HERE, in the
// library, not as a "continue reading" strip on the homepage.
//
// Everything is scoped to the caller: entries and progress are keyed by
// user_id from the verified JWT, never by a client-supplied id.

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// saveToLibrary adds a novel to the caller's library. Idempotent:
// saving an already-saved novel is a no-op success.
func (s *server) saveToLibrary(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body struct{}
	if !decodeStrict(w, r, &body, 1024, true) {
		return
	}
	slug := chi.URLParam(r, "slug")
	novelID, _, visible, found, err := s.novelVisibility(r, slug)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if !found || !visible {
		writeError(w, http.StatusNotFound, "novel_not_found")
		return
	}
	if _, err := s.pool.Exec(r.Context(),
		`INSERT INTO library_entries (user_id, novel_id) VALUES ($1, $2)
		 ON CONFLICT (user_id, novel_id) DO NOTHING`,
		u.ID, novelID); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"saved": true, "novel_slug": slug,
	})
}

// removeFromLibrary removes a novel from the caller's library.
// Idempotent: removing a novel that is not saved (or no longer exists)
// still succeeds with saved=false — the desired end state holds either
// way, so a double-tap or a stale UI can never error here.
func (s *server) removeFromLibrary(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	slug := chi.URLParam(r, "slug")
	if _, err := s.pool.Exec(r.Context(),
		`DELETE FROM library_entries
		  WHERE user_id = $1
		    AND novel_id = (SELECT id FROM novels WHERE slug = $2)`,
		u.ID, slug); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"saved": false, "novel_slug": slug,
	})
}

type lastRead struct {
	ChapterNumber int       `json:"chapter_number"`
	ChapterTitle  string    `json:"chapter_title"`
	Percent       int       `json:"percent"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type libraryEntry struct {
	Novel    novel     `json:"novel"`
	SavedAt  time.Time `json:"saved_at"`
	LastRead *lastRead `json:"last_read"`
}

// myLibrary lists the caller's saved novels, most recently saved first,
// each with the caller's last-read position in that novel (the most
// recently updated reading_progress row among its chapters, or null).
func (s *server) myLibrary(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	rows, err := s.pool.Query(r.Context(),
		`SELECT n.slug, le.created_at,
		        lr.number, lr.title, lr.percent, lr.updated_at
		   FROM library_entries le
		   JOIN novels n ON n.id = le.novel_id
		   LEFT JOIN LATERAL (
		         SELECT c.number, c.title, rp.percent, rp.updated_at
		           FROM reading_progress rp
		           JOIN chapters c ON c.id = rp.chapter_id
		          WHERE rp.user_id = le.user_id AND c.novel_id = le.novel_id
		           AND c.is_published
		           AND (c.scheduled_at IS NULL OR c.scheduled_at <= now())
		          ORDER BY rp.updated_at DESC
		          LIMIT 1
		        ) lr ON true
		  WHERE le.user_id = $1
		    AND (n.fanfic_of_novel_id IS NULL OR n.fanfic_status = 'accepted'
		         OR n.author_id = $1
		         OR EXISTS (SELECT 1 FROM novels fo
		                     WHERE fo.id = n.fanfic_of_novel_id
		                       AND fo.author_id = $1)
		         OR EXISTS (SELECT 1 FROM users su WHERE su.id = $1
		                      AND su.role IN ('admin', 'super_admin')))
		  ORDER BY le.created_at DESC`, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	type row struct {
		slug    string
		savedAt time.Time
		last    *lastRead
	}
	var all []row
	for rows.Next() {
		var (
			rw            row
			number        *int
			title         *string
			percent       *int
			progressStamp *time.Time
		)
		if err := rows.Scan(&rw.slug, &rw.savedAt, &number, &title,
			&percent, &progressStamp); err != nil {
			rows.Close()
			s.serverError(w, err)
			return
		}
		if number != nil {
			rw.last = &lastRead{
				ChapterNumber: *number, ChapterTitle: *title,
				Percent: *percent, UpdatedAt: *progressStamp,
			}
		}
		all = append(all, rw)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	entries := []libraryEntry{}
	for _, rw := range all {
		// Canonical novel projection (tags/country included), same as
		// the public catalogue and the studio list.
		n, err := s.novelBySlug(r, rw.slug)
		if err != nil {
			s.serverError(w, err)
			return
		}
		entries = append(entries, libraryEntry{
			Novel: n, SavedAt: rw.savedAt, LastRead: rw.last,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries})
}

type readingProgressBody struct {
	NovelSlug     string `json:"novel_slug"`
	ChapterNumber int    `json:"chapter_number"`
	Percent       *int   `json:"percent"`
}

// recordReadingProgress upserts the caller's progress in one chapter —
// called when the reader opens a chapter (percent defaults to 0) and
// as they scroll. The chapter must exist and be published: progress on
// a draft would leak that the draft exists, so it is a clean 404.
func (s *server) recordReadingProgress(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	var body readingProgressBody
	if !decodeStrict(w, r, &body, 4096, false) {
		return
	}
	percent := 0
	if body.Percent != nil {
		percent = *body.Percent
	}
	if body.ChapterNumber < 1 || percent < 0 || percent > 100 {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	var novelID, authorID string
	err := s.pool.QueryRow(r.Context(),
		`SELECT id::text, author_id::text FROM novels WHERE slug = $1`, body.NovelSlug).
		Scan(&novelID, &authorID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "novel_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	// Visibility follows chapter content: an unaccepted-fanfic or
	// future-scheduled chapter is a 404 for non-privileged callers,
	// so progress cannot leak its existence. A locked-but-visible
	// chapter may take progress (opening it shows the paywall and
	// the library last-read points there by design).
	var chapterID string
	var isLocked, entitled bool
	err = s.pool.QueryRow(r.Context(),
		`SELECT c.id::text, c.is_locked,
		        EXISTS (SELECT 1 FROM chapter_unlocks cu
		                 WHERE cu.user_id = $3 AND cu.chapter_id = c.id)
		   FROM chapters c
		   JOIN novels n ON n.id = c.novel_id
		   LEFT JOIN novels fo ON fo.id = n.fanfic_of_novel_id
		  WHERE c.novel_id = $1 AND c.number = $2 AND c.is_published
		    AND (c.scheduled_at IS NULL OR c.scheduled_at <= now()
		         OR n.author_id = $3
		         OR EXISTS (SELECT 1 FROM users su WHERE su.id = $3
		                      AND su.role IN ('admin', 'super_admin')))
		    AND (n.fanfic_of_novel_id IS NULL OR n.fanfic_status = 'accepted'
		         OR n.author_id = $3 OR fo.author_id = $3
		         OR EXISTS (SELECT 1 FROM users su WHERE su.id = $3
		                      AND su.role IN ('admin', 'super_admin')))`,
		novelID, body.ChapterNumber, u.ID).Scan(&chapterID, &isLocked, &entitled)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "chapter_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	var updatedAt time.Time
	err = s.pool.QueryRow(r.Context(),
		`INSERT INTO reading_progress (user_id, chapter_id, percent)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (user_id, chapter_id) DO UPDATE
		   SET percent = EXCLUDED.percent, updated_at = now()
		 RETURNING updated_at`,
		u.ID, chapterID, percent).Scan(&updatedAt)
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"progress": map[string]any{
		"novel_slug":     body.NovelSlug,
		"chapter_number": body.ChapterNumber,
		"percent":        percent,
		"updated_at":     updatedAt,
	}})
}
