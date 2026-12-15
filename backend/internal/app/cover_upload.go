package app

// Manual cover upload for the writer studio (Maulana, 2026-12-13):
// authors who already have a cover upload it directly instead of
// commissioning an illustrator.
//
// Storage: files land on disk under <UPLOAD_DIR>/covers/ with random
// names and are served read-only at /uploads/covers/<name>. That fits
// the full-VPS deployment (compose volume); object storage (R2) can
// replace the disk later without changing cover_url semantics much.
//
// Security: auth + author role, ownership checked for attach/remove,
// 5MB cap, content-type sniffed from the bytes (jpg/png/webp only —
// the client-supplied name/type are never trusted), random filename,
// served with nosniff + immutable caching. Nothing executable can be
// stored or served.

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const maxCoverBytes = 5 << 20 // 5MB

// Sniffed content type -> stored extension. Only raster covers.
var coverTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
}

var coverNameRe = regexp.MustCompile(`^[a-f0-9]{32}\.(jpg|png|webp)$`)

// validCoverURL accepts external http(s) covers plus our own uploaded
// cover paths (create-novel flow attaches an upload by path).
// validExternalCoverURL accepts an external http(s) cover URL, the
// same rule createNovel applies; fanfic creation shares it so the
// two flows cannot drift apart.
func validExternalCoverURL(cover string) bool {
	if len(cover) > 2048 {
		return false
	}
	parsed, err := url.Parse(cover)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") &&
		parsed.Host != ""
}

func validCoverURL(cover string) bool {
	if strings.HasPrefix(cover, "/uploads/covers/") {
		return coverNameRe.MatchString(strings.TrimPrefix(cover, "/uploads/covers/"))
	}
	return false
}

func (s *server) uploadsSubdir(subdir string) string {
	dir := s.cfg.UploadDir
	if dir == "" {
		dir = "uploads"
	}
	return filepath.Join(dir, subdir)
}

func (s *server) coversDir() string { return s.uploadsSubdir("covers") }

// saveCoverUpload validates and stores the multipart "cover" file,
// returning its public path (/uploads/covers/<random>.<ext>).
func (s *server) saveCoverUpload(w http.ResponseWriter, r *http.Request) (string, bool) {
	return s.saveImageUpload(w, r, "cover", "covers")
}

// saveImageUpload is the shared raster-upload guard (cover/avatar):
// sniffed jpg/png/webp only, random name, 5MB cap.
func (s *server) saveImageUpload(w http.ResponseWriter, r *http.Request, field, subdir string) (string, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxCoverBytes+(1<<20))
	if err := r.ParseMultipartForm(maxCoverBytes); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_upload")
		return "", false
	}
	file, _, err := r.FormFile(field)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_upload")
		return "", false
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxCoverBytes+1))
	if err != nil || len(data) == 0 {
		writeError(w, http.StatusBadRequest, "invalid_upload")
		return "", false
	}
	if len(data) > maxCoverBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "cover_too_large")
		return "", false
	}
	ext, ok := coverTypes[http.DetectContentType(data)]
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_cover_type")
		return "", false
	}
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		s.serverError(w, err)
		return "", false
	}
	name := hex.EncodeToString(random) + ext
	dir := s.uploadsSubdir(subdir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		s.serverError(w, err)
		return "", false
	}
	if err := os.WriteFile(filepath.Join(dir, name), data, 0o644); err != nil {
		s.serverError(w, err)
		return "", false
	}
	return "/uploads/" + subdir + "/" + name, true
}

// uploadCover: POST /author/cover-upload — upload-then-attach for the
// create-novel flow. Returns {"cover_url": "/uploads/covers/…"}.
func (s *server) uploadCover(w http.ResponseWriter, r *http.Request) {
	path, ok := s.saveCoverUpload(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"cover_url": path})
}

// ownNovel resolves slug + ownership for cover attach/remove.
func (s *server) ownNovel(w http.ResponseWriter, r *http.Request, u user) (string, bool) {
	slug := chi.URLParam(r, "slug")
	var novelID, authorID string
	err := s.pool.QueryRow(r.Context(),
		`SELECT id::text, author_id::text FROM novels WHERE slug = $1`, slug).
		Scan(&novelID, &authorID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "novel_not_found")
		return "", false
	}
	if err != nil {
		s.serverError(w, err)
		return "", false
	}
	if authorID != u.ID && !isAdmin(u) {
		writeError(w, http.StatusForbidden, "forbidden")
		return "", false
	}
	return novelID, true
}

// uploadNovelCover: POST /author/novels/{slug}/cover — upload and set
// novels.cover_url in one step (novel manager).
func (s *server) uploadNovelCover(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	novelID, ok := s.ownNovel(w, r, u)
	if !ok {
		return
	}
	path, ok := s.saveCoverUpload(w, r)
	if !ok {
		return
	}
	if _, err := s.pool.Exec(r.Context(),
		`UPDATE novels SET cover_url = $1, updated_at = now() WHERE id = $2`,
		path, novelID); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"cover_url": path})
}

// removeNovelCover: DELETE /author/novels/{slug}/cover — clears
// cover_url (the file stays on disk; orphan cleanup is a later job).
func (s *server) removeNovelCover(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	novelID, ok := s.ownNovel(w, r, u)
	if !ok {
		return
	}
	if _, err := s.pool.Exec(r.Context(),
		`UPDATE novels SET cover_url = NULL, updated_at = now() WHERE id = $1`,
		novelID); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "cover_url": nil})
}

// serveCover: GET /uploads/covers/{name} — public, immutable, nosniff.
// Only our random names are served; anything else 404s.
func (s *server) serveCover(w http.ResponseWriter, r *http.Request) {
	s.serveUploadedImage(w, r, "covers")
}

func (s *server) serveAvatar(w http.ResponseWriter, r *http.Request) {
	s.serveUploadedImage(w, r, "avatars")
}

func (s *server) serveUploadedImage(w http.ResponseWriter, r *http.Request, subdir string) {
	name := chi.URLParam(r, "name")
	if !coverNameRe.MatchString(name) {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	data, err := os.ReadFile(filepath.Join(s.uploadsSubdir(subdir), name))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found")
		return
	}
	contentType := "image/jpeg"
	switch filepath.Ext(name) {
	case ".png":
		contentType = "image/png"
	case ".webp":
		contentType = "image/webp"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
