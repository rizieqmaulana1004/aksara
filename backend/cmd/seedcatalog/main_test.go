package main

import (
	"strings"
	"testing"
)

func TestReplaceGuard(t *testing.T) {
	if err := replaceGuardError(true, ""); err == nil {
		t.Fatal("replace without confirmation must refuse")
	}
	if err := replaceGuardError(true, "true"); err != nil {
		t.Fatal(err)
	}
	if err := replaceGuardError(false, ""); err != nil {
		t.Fatal(err)
	}
}

func TestCatalogComplete(t *testing.T) {
	entries, err := assets.ReadDir("catalog")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			t.Fatal(err)
		}
		if info.Size() >= 1_000_000 {
			t.Fatalf("catalog/%s is %d bytes; per-book files must stay under 1MB to push", e.Name(), info.Size())
		}
	}
	books, err := loadCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if len(books) != 36 {
		t.Fatalf("want 36 books, got %d", len(books))
	}
	for _, b := range books {
		// Seed writes bypass the API, but catalog synopses must
		// still respect the 200-word novel synopsis cap.
		if n := len(strings.Fields(b.Synopsis)); n > 200 {
			t.Fatalf("%s: synopsis %d words, over the 200-word cap", b.Slug, n)
		}
		if len(b.Chapters) != 20 || b.GutenbergID == 0 || b.Year > 1923 {
			t.Fatalf("%s: chapters=%d gutenberg=%d year=%d", b.Slug, len(b.Chapters), b.GutenbergID, b.Year)
		}
		for _, c := range b.Chapters {
			if len(strings.Fields(c.Body)) < 150 {
				t.Fatalf("%s ch%d body too short", b.Slug, c.Number)
			}
		}
		if _, err := assets.ReadFile("covers/" + b.Slug + ".svg"); err != nil {
			t.Fatalf("%s cover: %v", b.Slug, err)
		}
	}
}
