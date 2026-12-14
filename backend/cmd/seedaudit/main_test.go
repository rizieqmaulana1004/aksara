package main

import "testing"

const (
	goodPassword = "kata-sandi-audit-panjang"
	localDB      = "postgres://aksara:secret@localhost:5432/aksara?sslmode=disable"
)

func TestGuardAcceptsLocalDev(t *testing.T) {
	for _, env := range []string{"dev", "development", "local", "test", "DEV", " dev "} {
		if err := guardError(env, localDB, goodPassword); err != nil {
			t.Fatalf("APP_ENV=%q: unexpected refusal: %v", env, err)
		}
	}
	for _, db := range []string{
		"postgres://aksara@localhost/aksara",
		"postgresql://aksara@127.0.0.1:5432/aksara",
		"postgres://aksara@[::1]:5432/aksara",
	} {
		if err := guardError("dev", db, goodPassword); err != nil {
			t.Fatalf("DATABASE_URL=%q: unexpected refusal: %v", db, err)
		}
	}
}

func TestGuardRejectsNonDevEnv(t *testing.T) {
	for _, env := range []string{"", "production", "prod", "staging", "devv"} {
		if err := guardError(env, localDB, goodPassword); err == nil {
			t.Fatalf("APP_ENV=%q: expected refusal", env)
		}
	}
}

func TestGuardRejectsRemoteDatabase(t *testing.T) {
	for _, db := range []string{
		"postgres://aksara@db.example.com:5432/aksara",
		"postgres://aksara@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres",
		"postgres://aksara@192.168.1.10:5432/aksara",
		"postgres://aksara@localhost.evil.example/aksara",
		"host=localhost user=aksara dbname=aksara", // keyword DSN refuses
		"",
		"not a url",
	} {
		if err := guardError("dev", db, goodPassword); err == nil {
			t.Fatalf("DATABASE_URL=%q: expected refusal", db)
		}
	}
}

func TestGuardRejectsWeakPassword(t *testing.T) {
	for _, password := range []string{
		"",
		"pendek",
		"sebelas123", // 10 chars
		"aaaaaaaaaaaa",
		"password1234",
		"Novelovia123",
	} {
		if err := guardError("dev", localDB, password); err == nil {
			t.Fatalf("password %q: expected refusal", password)
		}
	}
	long := make([]byte, 73)
	for i := range long {
		long[i] = byte('a' + i%26)
	}
	if err := guardError("dev", localDB, string(long)); err == nil {
		t.Fatal("password >72 bytes: expected refusal")
	}
}

func TestAccountsCoverAllRoles(t *testing.T) {
	roles := map[string]bool{}
	capabilities := map[string]bool{}
	emails := map[string]bool{}
	for _, account := range accounts {
		roles[account.role] = true
		if account.capability != "" {
			capabilities[account.capability] = true
		}
		if emails[account.email()] {
			t.Fatalf("duplicate audit email %s", account.email())
		}
		emails[account.email()] = true
	}
	for _, role := range []string{"reader", "author", "admin", "super_admin"} {
		if !roles[role] {
			t.Fatalf("missing audit account for role %s", role)
		}
	}
	for _, capability := range []string{
		"translator", "editor", "voice_over", "illustrator", "partner",
	} {
		if !capabilities[capability] {
			t.Fatalf("missing audit account for capability %s", capability)
		}
	}
}
