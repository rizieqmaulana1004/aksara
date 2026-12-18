package app

import "testing"

func TestParseUserAgentAndRawSignalEncryption(t *testing.T) {
	device, browser, osName := parseUserAgent(
		"Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
	if device != "SM-A145F (HP)" || browser != "Chrome 131" || osName != "Android" {
		t.Fatalf("android UA = %q %q %q", device, browser, osName)
	}
	device, browser, _ = parseUserAgent(
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")
	if device != "iPhone" || browser != "Safari 17" {
		t.Fatalf("iphone UA = %q %q", device, browser)
	}
	// Hash-only flag (no UA stored) must not read as a bot device.
	if device, browser, osName := parseUserAgent(""); device != "" || browser != "" || osName != "" {
		t.Fatalf("empty UA = %q %q %q, want all empty", device, browser, osName)
	}
	// A real bot UA still labels as bot.
	if _, browser, _ := parseUserAgent("curl/8.0"); browser != "Bot / alat otomatis" {
		t.Fatalf("bot UA browser = %q", browser)
	}
	s := &server{}
	s.cfg.JWTSecret = "test-secret-for-signal-encryption-0123456789"
	enc, err := encryptPaymentSecret(s.signalEncryptionKey(), "signal:ip", "203.0.113.7")
	if err != nil {
		t.Fatal(err)
	}
	if enc == "203.0.113.7" {
		t.Fatal("raw IP stored plaintext")
	}
	if got := s.decryptRawSignal("ip", &enc); got != "203.0.113.7" {
		t.Fatalf("decrypt = %q", got)
	}
	// Hash-only / non-raw kinds never decrypt.
	if got := s.decryptRawSignal("email_alias", &enc); got != "" {
		t.Fatalf("email_alias raw leaked: %q", got)
	}
	if got := s.decryptRawSignal("ip", nil); got != "" {
		t.Fatalf("nil raw = %q", got)
	}
}

// P1-3: identity signals (payout destination etc.) are keyed
// HMACs, never the legacy unkeyed SHA-256 a staff-visible prefix
// would let an employee brute-force offline; abuse kinds keep
// the legacy hash so throttles/honeypot matching is untouched.
func TestIdentitySignalHashIsKeyedHMAC(t *testing.T) {
	s := &server{}
	s.cfg.JWTSecret = "test-secret-for-identity-signal-0123456789"
	other := &server{}
	other.cfg.JWTSecret = "different-secret-for-identity-signal-0123"

	for _, kind := range []string{
		"payout_destination", "payment_account", "email_alias", "pen_name",
	} {
		if !identitySignalKind(kind) {
			t.Fatalf("%s must be an identity kind", kind)
		}
		got := s.signalHashFor(kind, "dana|081234567890")
		if len(got) != 64 {
			t.Fatalf("%s hash len = %d, want 64 hex", kind, len(got))
		}
		if got == signalHash(kind, "dana|081234567890") {
			t.Fatalf("%s still uses unkeyed signalHash", kind)
		}
		// Deterministic under one key (clustering still matches),
		// different under another key (offline brute-force needs
		// the server secret, not just method+last4).
		if again := s.signalHashFor(kind, "dana|081234567890"); again != got {
			t.Fatalf("%s hash not deterministic", kind)
		}
		if other.signalHashFor(kind, "dana|081234567890") == got {
			t.Fatalf("%s hash does not depend on the key", kind)
		}
		// No staff-visible prefix for identity kinds.
		if prefix := signalHashPrefix(kind, got); prefix != "" {
			t.Fatalf("%s exposes hash prefix %q", kind, prefix)
		}
	}
	// Kind separation: same value, different identity kind.
	if s.signalHashFor("payout_destination", "x") ==
		s.signalHashFor("payment_account", "x") {
		t.Fatal("identity hash not separated by kind")
	}
	// Abuse kinds unchanged: legacy hash + 12-char prefix, so
	// abuse_throttles / honeypot / chapter events keep matching.
	for _, kind := range []string{"ip", "user_agent", "device", "ip_ua"} {
		if identitySignalKind(kind) {
			t.Fatalf("%s must stay an abuse kind", kind)
		}
		if got := s.signalHashFor(kind, "203.0.113.7"); got != signalHash(kind, "203.0.113.7") {
			t.Fatalf("%s hash changed from legacy signalHash", kind)
		}
		if prefix := signalHashPrefix(kind, signalHash(kind, "203.0.113.7")); len(prefix) != 12 {
			t.Fatalf("%s prefix = %q, want 12 chars", kind, prefix)
		}
	}
}
