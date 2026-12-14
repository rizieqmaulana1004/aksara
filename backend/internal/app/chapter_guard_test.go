package app

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"novelovia/backend/internal/config"
)

func TestChapterBodyEmptied(t *testing.T) {
	long := strings.Repeat("isi bab yang panjang ", 20)
	cases := []struct {
		name string
		old  string
		new  string
		want bool
	}{
		{"blanked", long, "", true},
		{"whitespace only", long, "  \n ", true},
		{"stub", long, "dihapus", true},
		{"typo fix", long, long + "sunting", false},
		{"rewrite similar length", long, strings.Repeat("bab ditulis ulang ", 20), false},
		{"was already empty", "", "isi baru", false},
		{"half trimmed is an edit", long, long[:len(long)/2], false},
	}
	for _, c := range cases {
		if got := chapterBodyEmptied(c.old, c.new); got != c.want {
			t.Errorf("%s: chapterBodyEmptied = %v, want %v", c.name, got, c.want)
		}
	}
}

// Publish word floor (Maulana, 2026-12-15): 1,000 words minimum to
// publish/schedule, drafts exempt (handlers only call this on the
// publish transition).
func TestChapterPublishWordsFloor(t *testing.T) {
	if config.DefaultMinChapterWords != 1000 {
		t.Fatalf("DefaultMinChapterWords = %d, want 1000",
			config.DefaultMinChapterWords)
	}
	// Zero-value config still gets the default floor.
	s := &server{}
	if got := s.minChapterPublishWords(); got != 1000 {
		t.Fatalf("minChapterPublishWords zero cfg = %d, want 1000", got)
	}
	s.cfg.MinChapterWords = 5
	if got := s.minChapterPublishWords(); got != 5 {
		t.Fatalf("minChapterPublishWords cfg 5 = %d, want 5", got)
	}

	short := strings.Repeat("kata ", 999)
	if words, ok := chapterPublishWordsOK(short, 1000); ok || words != 999 {
		t.Fatalf("999 words: got (%d, %v), want (999, false)", words, ok)
	}
	exact := strings.Repeat("kata ", 1000)
	if words, ok := chapterPublishWordsOK(exact, 1000); !ok || words != 1000 {
		t.Fatalf("1000 words: got (%d, %v), want (1000, true)", words, ok)
	}
	// Markup-only tokens are not words (same counter as word_count).
	if words, ok := chapterPublishWordsOK("## > ***\n"+exact, 1000); !ok || words != 1000 {
		t.Fatalf("markup + 1000 words: got (%d, %v), want (1000, true)", words, ok)
	}

	rec := httptest.NewRecorder()
	writeChapterTooShort(rec, 640, 1000)
	if rec.Code != 400 {
		t.Fatalf("writeChapterTooShort status = %d, want 400", rec.Code)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode error body: %v", err)
	}
	if body["error"] != "chapter_too_short" ||
		body["word_count"] != float64(640) ||
		body["min_words"] != float64(1000) ||
		body["missing_words"] != float64(360) {
		t.Fatalf("error body = %v, want chapter_too_short 640/1000/360", body)
	}
}
