package app_test

// Public profile (GET /users/{id}/profile) must render evenly for
// every role: structured voice/illustrator fields, reviews, and the
// author's public novels — without email or private drafts.

import (
	"context"
	"net/http"
	"strings"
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

// Anonymous visitors can read a public profile (discovery), and the
// payload carries no private fields. Unknown / malformed ids 404.
func TestPublicProfileAnonymous(t *testing.T) {
	setup(t)
	token, _, worker := register(t, "reader", "id")
	res := do(t, "PUT", "/api/v1/me/worker-profile/translator", token,
		map[string]any{"headline": "Penerjemah tes", "rate_note": "10 koin"})
	if res.status != http.StatusOK {
		t.Fatalf("worker profile setup: %d %s", res.status, res.raw)
	}
	// No token at all.
	profile := getProfile(t, "", worker["id"].(string))
	if profile["display_name"] == "" || profile["joined_at"] == nil {
		t.Fatalf("anonymous profile missing public fields: %v", profile)
	}
	raw := do(t, "GET", "/api/v1/users/"+worker["id"].(string)+"/profile", "", nil).raw
	for _, leaked := range []string{
		`"email"`, `"balance"`, `"coins"`, `"password`, `"suspended`,
		`"sample_audio_name"`, `"preferred_language"`, `"is_dev_seed"`,
	} {
		if strings.Contains(raw, leaked) {
			t.Fatalf("anonymous profile leaked %s: %s", leaked, raw)
		}
	}
	for _, id := range []string{
		"00000000-0000-0000-0000-000000000000", "bukan-uuid",
	} {
		res := do(t, "GET", "/api/v1/users/"+id+"/profile", "", nil)
		if res.status != http.StatusNotFound {
			t.Fatalf("anonymous profile %s: %d %s, want 404", id, res.status, res.raw)
		}
	}
}

// Capability matrix: holding a worker/voice/illustrator profile is
// enough to read Active in /me roles (Studio hub), /me/capabilities,
// and the public profile — even with the stored capability row
// deleted (legacy/seed data), because status derives from activity.
func TestCapabilityMatrixProfileImpliesActive(t *testing.T) {
	setup(t)
	cases := []struct {
		capability string
		path       string
		body       map[string]any
	}{
		{"translator", "/api/v1/me/worker-profile/translator",
			map[string]any{"headline": "Penerjemah"}},
		{"editor", "/api/v1/me/worker-profile/editor",
			map[string]any{"headline": "Editor"}},
		{"voice_over", "/api/v1/me/voice-profile",
			map[string]any{"languages": []string{"id"}, "bio": "suara"}},
		{"illustrator", "/api/v1/me/illustrator-profile",
			map[string]any{"styles": []string{"anime"}, "bio": "gambar"}},
	}
	for _, tc := range cases {
		token, _, worker := register(t, "reader", "id")
		res := do(t, "PUT", tc.path, token, tc.body)
		if res.status != http.StatusOK {
			t.Fatalf("%s profile setup: %d %s", tc.capability, res.status, res.raw)
		}
		// Simulate a profile whose stored capability row is missing.
		if _, err := testPool.Exec(context.Background(),
			`DELETE FROM user_capabilities
			  WHERE user_id = $1 AND capability = $2`,
			worker["id"], tc.capability); err != nil {
			t.Fatalf("%s delete capability row: %v", tc.capability, err)
		}
		me := do(t, "GET", "/api/v1/me", token, nil)
		roles, _ := me.body["user"].(map[string]any)["roles"].([]any)
		if !hasString(roles, tc.capability) {
			t.Fatalf("%s: /me roles = %v, want %s active from profile alone",
				tc.capability, roles, tc.capability)
		}
		capsRes := do(t, "GET", "/api/v1/me/capabilities", token, nil)
		found := false
		for _, c := range capsRes.body["capabilities"].([]any) {
			if c.(map[string]any)["capability"] == tc.capability {
				found = true
			}
		}
		if !found {
			t.Fatalf("%s: /me/capabilities = %s", tc.capability, capsRes.raw)
		}
		profile := getProfile(t, "", worker["id"].(string))
		profileRoles, _ := profile["roles"].([]any)
		if !hasString(profileRoles, tc.capability) {
			t.Fatalf("%s: public profile roles = %v", tc.capability, profileRoles)
		}
	}
	// And a fresh reader is none of them.
	token, _, _ := register(t, "reader", "id")
	me := do(t, "GET", "/api/v1/me", token, nil)
	roles, _ := me.body["user"].(map[string]any)["roles"].([]any)
	for _, capability := range []string{
		"translator", "editor", "voice_over", "illustrator",
	} {
		if hasString(roles, capability) {
			t.Fatalf("fresh reader roles = %v, must not contain %s", roles, capability)
		}
	}
}

func hasString(values []any, want string) bool {
	for _, v := range values {
		if v == want {
			return true
		}
	}
	return false
}
