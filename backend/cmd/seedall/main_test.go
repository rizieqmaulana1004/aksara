package main

import (
	"strings"
	"testing"
)

func TestSeedGuard(t *testing.T) {
	if err := seedGuardError("", "dev"); err == nil {
		t.Fatal("missing SEED_ALL must refuse")
	}
	if err := seedGuardError("true", "production"); err == nil {
		t.Fatal("production APP_ENV must refuse")
	}
	if err := seedGuardError("true", ""); err == nil {
		t.Fatal("unset APP_ENV must refuse")
	}
	if err := seedGuardError("true", "dev"); err != nil {
		t.Fatalf("dev must pass: %v", err)
	}
}

func TestPeopleFivePerRole(t *testing.T) {
	counts := map[string]int{}
	usernames := map[string]bool{}
	for _, p := range people {
		counts[p.role]++
		if usernames[p.username] {
			t.Fatalf("duplicate username %s", p.username)
		}
		usernames[p.username] = true
		if len([]rune(p.bio)) > 500 {
			t.Fatalf("bio too long for %s", p.username)
		}
	}
	for _, role := range []string{"reader", "author", "editor", "translator", "voice", "illustrator", "partner"} {
		if counts[role] != 5 {
			t.Fatalf("role %s has %d people, want 5", role, counts[role])
		}
	}
}

func TestNovelsAndChapters(t *testing.T) {
	if len(seedNovels) != 10 {
		t.Fatalf("want 10 novels, got %d", len(seedNovels))
	}
	for _, n := range seedNovels {
		if !strings.HasPrefix(n.slug, slugPrefix) {
			t.Fatalf("slug %s missing seed prefix", n.slug)
		}
		if w := len(strings.Fields(n.title)); w > 15 {
			t.Fatalf("title %q has %d words > 15", n.title, w)
		}
		if w := len(strings.Fields(n.synopsis)); w > 200 {
			t.Fatalf("synopsis %s has %d words > 200", n.slug, w)
		}
		for c := 1; c <= 12; c++ {
			body := chapterBody(n, c)
			if w := len(strings.Fields(body)); w < 700 {
				t.Fatalf("%s chapter %d has %d words < 700", n.slug, c, w)
			}
			if strings.Contains(body, "{hero}") || strings.Contains(body, "{place}") ||
				strings.Contains(body, "%!") {
				t.Fatalf("%s chapter %d has unfilled placeholder", n.slug, c)
			}
		}
	}
}

func TestUnlockSplit(t *testing.T) {
	for gross, wantWriter := range map[int64]int64{5: 4, 10: 7, 15: 11, 100: 70} {
		writer, platform := unlockSplit(gross)
		if writer != wantWriter || writer+platform != gross {
			t.Fatalf("split %d = writer %d platform %d", gross, writer, platform)
		}
	}
}

func TestCoverMarkerAndAvatar(t *testing.T) {
	cover := typographicCover("Surat di Peron Terakhir", "Aksara Senja", "romance", 0)
	if !strings.Contains(cover, coverMarker) {
		t.Fatal("cover missing seedall marker for -clean revert")
	}
	if !strings.HasPrefix(cover, "data:image/svg+xml,") {
		t.Fatal("cover must be an SVG data URI")
	}
	if a := avatarSVG("Aksara Senja", 0); len(a) > 2048 {
		t.Fatalf("avatar_url too long: %d", len(a))
	}
}
