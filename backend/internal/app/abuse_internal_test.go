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
