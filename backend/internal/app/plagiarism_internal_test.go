package app

import "testing"

// P1-4: body-change detection primitives. These run without a
// database; the end-to-end paths are in plagiarism_test.go
// (TEST_DATABASE_URL integration tests).

func TestChapterBodyHashNormalization(t *testing.T) {
	base := chapterBodyHash("Angin membawa surat melewati menara kertas")
	if len(base) != 64 {
		t.Fatalf("hash len = %d, want 64 hex chars", len(base))
	}
	// Case and whitespace-only edits are not a body change.
	for _, same := range []string{
		"angin membawa surat melewati menara kertas",
		"  Angin   membawa\nsurat\tmelewati menara kertas  ",
	} {
		if got := chapterBodyHash(same); got != base {
			t.Fatalf("hash(%q) = %s, want %s (normalized equal)", same, got, base)
		}
	}
	// Any word change is a body change.
	for _, diff := range []string{
		"Angin membawa surat melewati menara batu",
		"Angin membawa surat melewati menara kertas sunyi",
		"",
	} {
		if got := chapterBodyHash(diff); got == base {
			t.Fatalf("hash(%q) unexpectedly equals base", diff)
		}
	}
}

func TestPlagiarismPairAboveThreshold(t *testing.T) {
	cases := []struct {
		shared, accused, source int
		want                    bool
	}{
		{8, 8, 8, true},      // exactly at every floor
		{7, 8, 8, false},     // shared below floor
		{8, 7, 100, false},   // accused sampled below floor
		{8, 100, 7, false},   // source sampled below floor
		{8, 100, 100, false}, // similarity 0.08 < 0.20
		{20, 100, 100, true}, // similarity exactly 0.20
		{19, 100, 100, false},
		{0, 0, 0, false}, // no fingerprints: never a match, no div0
	}
	for _, c := range cases {
		if got := plagiarismPairAboveThreshold(c.shared, c.accused, c.source); got != c.want {
			t.Fatalf("aboveThreshold(%d,%d,%d) = %v, want %v",
				c.shared, c.accused, c.source, got, c.want)
		}
	}
}

func TestPlagiarismMatchAction(t *testing.T) {
	cases := []struct {
		status, storedAccused, storedSource, newAccused, newSource, want string
	}{
		// Still in the queue: refresh evidence, never duplicate.
		{"open", "a1", "s1", "a1", "s1", "refresh"},
		{"open", "a1", "s1", "a2", "s1", "refresh"},
		{"reviewing", "a1", "s1", "a2", "s2", "refresh"},
		// Rejected same text: staff verdict stands across rescans.
		{"rejected", "a1", "s1", "a1", "s1", "keep"},
		// Rejected, then a body changed: new evidence, reopen.
		{"rejected", "a1", "s1", "a2", "s1", "reopen"},
		{"rejected", "a1", "s1", "a1", "s2", "reopen"},
		// Legacy rejected case without recorded hashes: reopen
		// once so staff judge the current text.
		{"rejected", "", "", "a1", "s1", "reopen"},
		// Confirmed is never rewritten by detection.
		{"confirmed", "a1", "s1", "a1", "s1", "keep"},
		{"confirmed", "a1", "s1", "a2", "s2", "keep"},
	}
	for _, c := range cases {
		got := plagiarismMatchAction(c.status, c.storedAccused,
			c.storedSource, c.newAccused, c.newSource)
		if got != c.want {
			t.Fatalf("action(%q,%q,%q -> %q,%q) = %q, want %q",
				c.status, c.storedAccused, c.storedSource,
				c.newAccused, c.newSource, got, c.want)
		}
	}
}
