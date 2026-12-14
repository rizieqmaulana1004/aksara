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

// Broken synopsis shapes from the re-audit must never be generated:
// "Harapan dan Luka" started "Di Rani tidak pernah…" with a
// duplicated sentence, and the object-initial opening produced
// lowercase sentence starts ("...selesai. tiket kereta ternyata…").
// Titles must not repeat a noun or use a descriptive place phrase.
func TestGenerateNoBrokenSynopsesOrTitles(t *testing.T) {
	for _, n := range generate(testNow(), map[string][]string{}) {
		if synopsisBroken(n.synopsis) {
			t.Errorf("%s broken synopsis: %q", n.slug, n.synopsis)
		}
		if strings.HasPrefix(n.synopsis, "Di ") &&
			!strings.Contains(n.synopsis[:min(40, len(n.synopsis))], ",") {
			t.Errorf("%s synopsis opens with Di + no comma: %q", n.slug, n.synopsis)
		}
		words := strings.Fields(n.title)
		for i := 0; i+2 < len(words); i++ {
			if (words[i+1] == "dan" || words[i+1] == "and") && words[i] == words[i+2] {
				t.Errorf("title repeats a noun: %q", n.title)
			}
		}
		for _, bad := range []string{"pelabuhan tua itu", "kota kecil di kaki gunung",
			"kampung halaman", "stasiun terakhir", "the old harbor town",
			"a village by the river", "the town at the end of the line"} {
			if strings.Contains(n.title, bad) {
				t.Errorf("title uses descriptive place phrase: %q", n.title)
			}
		}
	}
}

func TestSynopsisBrokenShapes(t *testing.T) {
	broken := []string{
		"Di Rani tidak pernah menyangka kepulangannya akan membuka luka lama. Sebuah kisah tentang harapan.",
		"Rani pulang ke Bogor. Rani pulang ke Bogor. Sebuah kisah tentang harapan dan luka.",
		"Urusannya dengan Makassar selesai. tiket kereta ternyata berpendapat lain.",
		"In Maya never planned to return. A story about hope.",
		"Sinopsis dengan artefak %!(EXTRA string=Rani)",
	}
	for _, s := range broken {
		if !synopsisBroken(s) {
			t.Errorf("synopsisBroken(%q) = false, want true", s)
		}
	}
	clean := []string{
		"Di Malang, Laras menemukan buku kas yang hilang. Yang terkubur bisa digali lagi.",
		"Ketika Rani kembali ke Bogor, kabar lama beredar lagi. Sebuah kisah tentang pulang.",
		"In Kyoto, Lucas finds a handwritten recipe. The past is patient.",
	}
	for _, s := range clean {
		if synopsisBroken(s) {
			t.Errorf("synopsisBroken(%q) = true, want false", s)
		}
	}
}
