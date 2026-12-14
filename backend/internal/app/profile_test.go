package app_test

// Public profile (GET /users/{id}/profile) must render evenly for
// every role: structured voice/illustrator fields, reviews, and the
// author's public novels — without email or private drafts.

import (
	"net/http"
	"testing"
)

func getProfile(t *testing.T, token, userID string) map[string]any {
	t.Helper()
	res := do(t, "GET", "/api/v1/users/"+userID+"/profile", token, nil)
	if res.status != http.StatusOK {
		t.Fatalf("get profile: %d %s", res.status, res.raw)
	}
	profile, _ := res.body["profile"].(map[string]any)
	if profile == nil {
		t.Fatalf("profile missing: %s", res.raw)
	}
	if _, leaked := profile["email"]; leaked {
		t.Fatalf("public profile leaked email: %s", res.raw)
	}
	return profile
}

func TestPublicProfileVoiceAndIllustratorFields(t *testing.T) {
	setup(t)
	viewerToken, _, _ := register(t, "reader", "id")

	voiceToken, _, voiceUser := register(t, "reader", "id")
	res := do(t, "PUT", "/api/v1/me/voice-profile", voiceToken, map[string]any{
		"languages":       []string{"id", "en"},
		"bio":             "narator tes",
		"vocal_range":     "alto hangat",
		"accent":          "Jakarta netral",
		"equipment":       "mikrofon kondenser",
		"rate_note":       "50 koin per bab",
		"accepting_jobs":  true,
		"turnaround_days": 7,
	})
	if res.status != http.StatusOK {
		t.Fatalf("voice profile setup: %d %s", res.status, res.raw)
	}
	profile := getProfile(t, viewerToken, voiceUser["id"].(string))
	voice, _ := profile["voice_profile"].(map[string]any)
	if voice == nil {
		t.Fatalf("voice_profile missing: %v", profile)
	}
	if voice["vocal_range"] != "alto hangat" ||
		voice["accent"] != "Jakarta netral" ||
		voice["equipment"] != "mikrofon kondenser" ||
		voice["rate_note"] != "50 koin per bab" ||
		voice["accepting_jobs"] != true ||
		voice["turnaround_days"] != float64(7) ||
		voice["has_sample"] != false {
		t.Fatalf("voice_profile fields: %v", voice)
	}
	if _, leaked := voice["sample_audio_name"]; leaked {
		t.Fatalf("voice_profile leaked internal file name: %v", voice)
	}
	if profile["illustrator_profile"] != nil {
		t.Fatalf("illustrator_profile should be null: %v", profile)
	}
	if reviews, _ := profile["reviews"].([]any); reviews == nil {
		t.Fatalf("reviews should be an empty array, not null: %v", profile)
	}

	illustratorToken, _, illustratorUser := register(t, "reader", "id")
	res = do(t, "PUT", "/api/v1/me/illustrator-profile", illustratorToken,
		map[string]any{
			"portfolio_urls":  []string{"https://example.com/karya-1.png"},
			"styles":          []string{"anime"},
			"bio":             "ilustrator tes",
			"rate_note":       "200 koin per sampul",
			"accepting_jobs":  false,
			"turnaround_days": 5,
		})
	if res.status != http.StatusOK {
		t.Fatalf("illustrator profile setup: %d %s", res.status, res.raw)
	}
	profile = getProfile(t, viewerToken, illustratorUser["id"].(string))
	illustrator, _ := profile["illustrator_profile"].(map[string]any)
	if illustrator == nil {
		t.Fatalf("illustrator_profile missing: %v", profile)
	}
	urls, _ := illustrator["portfolio_urls"].([]any)
	if len(urls) != 1 || urls[0] != "https://example.com/karya-1.png" ||
		illustrator["rate_note"] != "200 koin per sampul" ||
		illustrator["accepting_jobs"] != false ||
		illustrator["turnaround_days"] != float64(5) {
		t.Fatalf("illustrator_profile fields: %v", illustrator)
	}
}

func TestPublicProfileAuthorNovelsPublicOnly(t *testing.T) {
	setup(t)
	authorToken, _, author := register(t, "author", "id")
	publicSlug := makeNovel(t, authorToken, []int{100}, []bool{false})
	// A private draft (no published chapter) must never appear.
	res := do(t, "POST", "/api/v1/author/novels", authorToken, map[string]any{
		"title": "Draf Rahasia", "slug": publicSlug + "-draf",
		"genre": "fantasy", "language": "id", "synopsis": "rahasia",
	})
	if res.status != http.StatusCreated {
		t.Fatalf("create draft novel: %d %s", res.status, res.raw)
	}
	profile := getProfile(t, authorToken, author["id"].(string))
	novels, _ := profile["novels"].([]any)
	if len(novels) != 1 {
		t.Fatalf("expected exactly the public novel, got %v", novels)
	}
	novel, _ := novels[0].(map[string]any)
	if novel["slug"] != publicSlug || novel["chapter_count"] != float64(1) {
		t.Fatalf("public novel fields: %v", novel)
	}
	if profile["joined_at"] == nil || profile["joined_at"] == "" {
		t.Fatalf("joined_at missing: %v", profile)
	}
}
