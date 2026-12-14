package main

import (
	"strings"
	"testing"
	"time"
)

func testNow() time.Time { return time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC) }

// Hard guard: SEED_DEV=true AND explicit dev APP_ENV, both required.
func TestSeedGuardError(t *testing.T) {
	cases := []struct {
		seedDev, appEnv string
		wantErr         bool
	}{
		{"true", "dev", false},
		{"true", "development", false},
		{"true", "local", false},
		{"true", "test", false},
		{"true", " DEV ", false},
		{"true", "", true},           // unset APP_ENV fails closed
		{"true", "production", true}, // never production
		{"true", "staging", true},    // not an explicit dev env
		{"", "dev", true},            // SEED_DEV required too
		{"false", "dev", true},
		{"1", "dev", true},
		{"", "", true},
	}
	for _, c := range cases {
		err := seedGuardError(c.seedDev, c.appEnv)
		if (err != nil) != c.wantErr {
			t.Errorf("seedGuardError(%q, %q) err=%v, wantErr=%v",
				c.seedDev, c.appEnv, err, c.wantErr)
		}
	}
}

// Generated stats stay plausible: no million-reader novels, and a
// big audience always carries a strong rating (audit 2026-12-14).
func TestGenerateStatsPlausible(t *testing.T) {
	novels := generate(testNow(), map[string][]string{})
	if len(novels) != novelCount {
		t.Fatalf("novels = %d, want %d", len(novels), novelCount)
	}
	for _, n := range novels {
		if n.reads > 400_000 {
			t.Errorf("%s reads = %d, want <= 400k", n.slug, n.reads)
		}
		if n.reads >= 60_000 && n.rating < 4.3 {
			t.Errorf("%s reads = %d rating = %.1f, want rating >= 4.3",
				n.slug, n.reads, n.rating)
		}
		if n.rating == 0 && n.baseLikes != 0 {
			t.Errorf("%s unrated but baseLikes = %d", n.slug, n.baseLikes)
		}
		if n.rating > 0 {
			derived := float64(n.baseLikes) / float64(n.reads) * 5
			if derived < n.rating-0.3 || derived > n.rating+0.3 {
				t.Errorf("%s derived rating %.2f vs rating %.1f",
					n.slug, derived, n.rating)
			}
		}
	}
}

// Synopses are clean and distinct (re-audit 2026-12-14): the old
// 3-templates-per-language generator repeated near-identical blurbs
// across the catalogue, sometimes starring the same name twice, and
// an earlier fmt-verb mismatch leaked "%!(EXTRA ...)" into rows.
func TestGenerateSynopsesCleanAndUnique(t *testing.T) {
	novels := generate(testNow(), map[string][]string{})
	seen := map[string]string{}
	firstSentences := map[string]int{}
	for _, n := range novels {
		if prev, dup := seen[n.synopsis]; dup {
			t.Errorf("synopsis duplicated: %s and %s share %q", prev, n.slug, n.synopsis)
		}
		seen[n.synopsis] = n.slug
		for _, artifact := range []string{"%!", "{mc}", "{other}", "{place}", "{object}", "  "} {
			if strings.Contains(n.synopsis, artifact) {
				t.Errorf("%s synopsis contains artifact %q: %q", n.slug, artifact, n.synopsis)
			}
		}
		if len(n.synopsis) < 80 || len(n.synopsis) > 600 {
			t.Errorf("%s synopsis length %d out of range: %q", n.slug, len(n.synopsis), n.synopsis)
		}
		// Old-template signature phrases must be gone, so migration
		// 000026 can tell pre-fix rows from a fresh seed.
		for _, old := range []string{
			"menyeret janji lama ke permukaan", "tidak pernah berencana tinggal lama",
			"potongan yang selama ini dikira hilang", "drags an old promise back into the light",
			"never planned to stay", "the one piece everyone thought was lost",
		} {
			if strings.Contains(n.synopsis, old) {
				t.Errorf("%s synopsis reuses old template phrase %q", n.slug, old)
			}
		}
		if i := strings.Index(n.synopsis, ". "); i > 0 {
			firstSentences[n.synopsis[:i]]++
		}
	}
	// Variety, not 3 blurbs with names swapped: most first sentences
	// should be distinct across the 60-novel catalogue.
	if len(firstSentences) < 40 {
		t.Errorf("only %d distinct synopsis openings for %d novels", len(firstSentences), len(novels))
	}
}
