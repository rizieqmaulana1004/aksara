package app

// Translator workbench APIs (migration 000029): read the source
// chapter beside the target draft, autosave the draft server-side.
// Access is contract-party only; the source body is served only for
// chapters inside an active translation contract, and drafts never
// become publishable chapters except through deliver -> accept.

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func contractChapterNumber(w http.ResponseWriter, r *http.Request) (int, bool) {
	number, err := strconv.Atoi(chi.URLParam(r, "number"))
	if err != nil || number < 1 || number > 100000 {
		writeError(w, http.StatusBadRequest, "invalid_chapter_number")
		return 0, false
	}
	return number, true
}

// translationSourceChapter: GET
// /marketplace/contracts/{id}/chapters/{number}/source
func (s *server) translationSourceChapter(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	c, ok := s.loadContract(w, r, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if c.Type != "translation" ||
		(u.ID != c.Writer.ID && u.ID != c.Worker.ID && !isAdmin(u)) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	number, ok := contractChapterNumber(w, r)
	if !ok {
		return
	}
	var title, body string
	var wordCount int
	err := s.pool.QueryRow(r.Context(), `
		SELECT title, body, word_count FROM chapters
		 WHERE novel_id = $1 AND number = $2`,
		c.Novel.ID, number).Scan(&title, &body, &wordCount)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "chapter_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"source": map[string]any{
		"chapter_number": number, "title": title, "body": body,
		"word_count": wordCount, "language": c.SourceLanguage,
	}})
}

// getTranslationDraft: GET /marketplace/contracts/{id}/drafts/{number}
// Worker-only; falls back to the delivered (quarantined) chapter
// body so a rejected chapter reopens with its text intact.
func (s *server) getTranslationDraft(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	c, ok := s.loadContract(w, r, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if c.Worker.ID != u.ID {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	number, ok := contractChapterNumber(w, r)
	if !ok {
		return
	}
	var title, body string
	err := s.pool.QueryRow(r.Context(), `
		SELECT title, body FROM translation_drafts
		 WHERE contract_id = $1 AND chapter_number = $2`,
		c.ID, number).Scan(&title, &body)
	if errors.Is(err, pgx.ErrNoRows) {
		// Reopen a delivered/rejected chapter from its quarantined row.
		err = s.pool.QueryRow(r.Context(), `
			SELECT ch.title, ch.body
			  FROM contract_milestones m
			  JOIN chapters ch ON ch.id = m.translated_chapter_id
			 WHERE m.contract_id = $1 AND m.chapter_number = $2`,
			c.ID, number).Scan(&title, &body)
		if errors.Is(err, pgx.ErrNoRows) {
			title, body = "", ""
			err = nil
		}
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"draft": map[string]any{
		"chapter_number": number, "title": title, "body": body,
	}})
}

type translationDraftBody struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

// putTranslationDraft: PUT /marketplace/contracts/{id}/drafts/{number}
func (s *server) putTranslationDraft(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	c, ok := s.loadContract(w, r, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if c.Worker.ID != u.ID || c.Type != "translation" {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if c.Status != "active" && c.Status != "payment_failed" {
		writeError(w, http.StatusConflict, "invalid_state")
		return
	}
	number, ok := contractChapterNumber(w, r)
	if !ok {
		return
	}
	var body translationDraftBody
	if !decodeStrict(w, r, &body, 512*1024, false) {
		return
	}
	if utf8.RuneCountInString(body.Title) > 200 ||
		utf8.RuneCountInString(body.Body) > 200000 {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if _, err := s.pool.Exec(r.Context(), `
		INSERT INTO translation_drafts (contract_id, chapter_number, title, body, updated_at)
		VALUES ($1, $2, $3, $4, now())
		ON CONFLICT (contract_id, chapter_number)
		DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body,
		              updated_at = now()`,
		c.ID, number, strings.TrimSpace(body.Title), body.Body); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
