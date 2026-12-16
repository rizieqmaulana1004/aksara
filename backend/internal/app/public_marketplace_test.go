package app_test

// Pasar Kerja katalog publik read-only (audit UI konsistensi
// 2026-12-16): tamu melihat lowongan terbuka + talenta tanpa login,
// bid tetap privat, lowongan non-open tidak tampil untuk tamu, dan
// rekrut langsung (?talent=) mengirim notifikasi undangan.

import (
	"net/http"
	"testing"
)

func TestPublicMarketplaceCatalogue(t *testing.T) {
	setup(t)
	authorToken, _, _ := register(t, "author", "id")
	translatorToken, _, translator := register(t, "reader", "en")
	slug := makeNovel(t, authorToken, []int{100}, []bool{false})

	// Rekrut langsung: invited_talent_id -> notifikasi talent_invited.
	job := postJob(t, authorToken, map[string]any{
		"novel_slug": slug, "type": "translation", "scheme": "bidding",
		"target_language": "en", "chapters_count": 1,
		"description":       "translate please",
		"invited_talent_id": translator["id"].(string),
	})
	jobID := job["id"].(string)

	res := do(t, "GET", "/api/v1/me/notifications", translatorToken, nil)
	if res.status != http.StatusOK {
		t.Fatalf("notifications: %d %s", res.status, res.raw)
	}
	found := false
	if items, ok := res.body["notifications"].([]any); ok {
		for _, item := range items {
			if n, ok := item.(map[string]any); ok && n["kind"] == "talent_invited" {
				found = true
			}
		}
	}
	if !found {
		t.Fatalf("talent_invited notification missing: %s", res.raw)
	}

	// Talenta menawar; bid-nya tidak boleh bocor ke tamu.
	setCapability(t, translatorToken, "translator")
	res = do(t, "POST", "/api/v1/marketplace/jobs/"+jobID+"/bids",
		translatorToken, map[string]any{"price_per_1000_words": 40, "message": "siap"})
	if res.status != http.StatusCreated {
		t.Fatalf("bid: %d %s", res.status, res.raw)
	}

	// Tamu: daftar + detail lowongan terbuka bisa dibaca, bid kosong.
	res = do(t, "GET", "/api/v1/marketplace/jobs", "", nil)
	if res.status != http.StatusOK {
		t.Fatalf("guest job list: %d %s", res.status, res.raw)
	}
	res = do(t, "GET", "/api/v1/marketplace/jobs/"+jobID, "", nil)
	if res.status != http.StatusOK {
		t.Fatalf("guest job detail: %d %s", res.status, res.raw)
	}
	if bids, ok := res.body["bids"].([]any); !ok || len(bids) != 0 {
		t.Fatalf("guest must see zero bids: %s", res.raw)
	}
	// Tamu meminta status lain tetap hanya dapat yang terbuka.
	res = do(t, "GET", "/api/v1/marketplace/jobs?status=cancelled", "", nil)
	if res.status != http.StatusOK {
		t.Fatalf("guest cancelled list: %d %s", res.status, res.raw)
	}
	if jobs, ok := res.body["jobs"].([]any); ok {
		for _, item := range jobs {
			if j, ok := item.(map[string]any); ok && j["status"] != "open" {
				t.Fatalf("guest saw non-open job: %s", res.raw)
			}
		}
	}
	// Katalog talenta + lowongan role lain juga publik read-only.
	for _, path := range []string{"/api/v1/talent", "/api/v1/cover-jobs", "/api/v1/audiobook/jobs"} {
		if res := do(t, "GET", path, "", nil); res.status != http.StatusOK {
			t.Fatalf("guest GET %s: %d %s", path, res.status, res.raw)
		}
	}
	// Mutasi tetap butuh akun.
	if res := do(t, "POST", "/api/v1/marketplace/jobs/"+jobID+"/bids", "",
		map[string]any{"price_per_1000_words": 10}); res.status != http.StatusUnauthorized {
		t.Fatalf("guest bid: %d, want 401", res.status)
	}

	// Lowongan dibatalkan penulis: tamu tidak bisa membukanya lagi.
	res = do(t, "POST", "/api/v1/marketplace/jobs/"+jobID+"/cancel",
		authorToken, map[string]any{})
	if res.status != http.StatusOK {
		t.Fatalf("cancel job: %d %s", res.status, res.raw)
	}
	if res := do(t, "GET", "/api/v1/marketplace/jobs/"+jobID, "", nil); res.status != http.StatusNotFound {
		t.Fatalf("guest cancelled job detail: %d, want 404", res.status)
	}
}
