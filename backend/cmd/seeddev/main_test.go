package main

import (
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
