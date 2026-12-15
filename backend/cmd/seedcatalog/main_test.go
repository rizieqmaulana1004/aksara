package main

import (
	"encoding/json"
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
	raw, err := assets.ReadFile("catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	var books []book
	if err := json.Unmarshal(raw, &books); err != nil {
		t.Fatal(err)
	}
	if len(books) != 10 {
		t.Fatalf("want 10 books, got %d", len(books))
	}
	for _, b := range books {
		if len(b.Chapters) != 5 || b.GutenbergID == 0 || b.Year > 1923 {
			t.Fatalf("%s: chapters=%d gutenberg=%d year=%d", b.Slug, len(b.Chapters), b.GutenbergID, b.Year)
		}
		for _, c := range b.Chapters {
			if len(strings.Fields(c.Body)) < 200 {
				t.Fatalf("%s ch%d body too short", b.Slug, c.Number)
			}
		}
		if _, err := assets.ReadFile("covers/" + b.Slug + ".svg"); err != nil {
			t.Fatalf("%s cover: %v", b.Slug, err)
		}
	}
}
