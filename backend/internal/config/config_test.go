package config

import "testing"

// Sandbox fail-closed (Batch A): the local sandbox provider exists
// only with APP_ENV=dev explicitly; non-dev without a Midtrans key
// disables payments instead of minting free coins.
func TestResolvePaymentProvider(t *testing.T) {
	cases := []struct {
		env, requested, key, want string
	}{
		{"dev", "", "", "sandbox"},
		{"dev", "sandbox", "", "sandbox"},
		{"DEV", "", "", "sandbox"},
		{"", "", "", "disabled"},
		{"production", "", "", "disabled"},
		{"staging", "sandbox", "", "disabled"},
		{"", "sandbox", "key", "disabled"},
		{"production", "", "key", "midtrans"},
		{"dev", "", "key", "midtrans"},
		{"production", "midtrans", "", "midtrans"},
		{"production", "xendit", "", "xendit"},
		{"dev", "disabled", "", "disabled"},
		{"dev", "bogus", "", ""},
	}
	for _, tc := range cases {
		if got := ResolvePaymentProvider(tc.env, tc.requested, tc.key); got != tc.want {
			t.Errorf("ResolvePaymentProvider(%q,%q,%q) = %q, want %q",
				tc.env, tc.requested, tc.key, got, tc.want)
		}
	}
	if !(Config{AppEnv: "dev"}).IsDev() || (Config{}).IsDev() ||
		(Config{AppEnv: "production"}).IsDev() {
		t.Error("IsDev must be true only for explicit dev")
	}
}
