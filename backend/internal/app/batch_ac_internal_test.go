package app

// Batch A+C pure-logic tests: sandbox fail-closed at the provider
// switch, chargeback mapping, proportional partial-refund math,
// event reward cap, and the scheduled-chapter word gate.

import (
	"strings"
	"testing"
	"time"

	"novelovia/backend/internal/config"
)

func TestSandboxProviderFailClosed(t *testing.T) {
	cases := []struct {
		cfg  config.Config
		want string
	}{
		{config.Config{AppEnv: "dev", PaymentProvider: "sandbox"}, "sandbox"},
		{config.Config{PaymentProvider: "sandbox"}, "disabled"},
		{config.Config{AppEnv: "production", PaymentProvider: "sandbox"}, "disabled"},
		{config.Config{}, "disabled"},
		{config.Config{AppEnv: "dev"}, "disabled"},
		{config.Config{PaymentProvider: "midtrans"}, "midtrans"},
	}
	for _, tc := range cases {
		s := &server{cfg: tc.cfg}
		if got := s.paymentProvider().Name(); got != tc.want {
			t.Errorf("cfg %+v: provider=%q, want %q", tc.cfg, got, tc.want)
		}
		if s.sandboxEnabled() != (tc.want == "sandbox") {
			t.Errorf("cfg %+v: sandboxEnabled mismatch", tc.cfg)
		}
	}
}

func TestMidtransChargebackOutcome(t *testing.T) {
	for _, status := range []string{"refund", "partial_refund",
		"chargeback", "partial_chargeback"} {
		if got := midtransOutcome(status, ""); got != "refunded" {
			t.Errorf("midtransOutcome(%q) = %q, want refunded", status, got)
		}
	}
}

func TestRefundCoinsProportional(t *testing.T) {
	cases := []struct {
		coins         int
		price, refund int64
		want          int
	}{
		{100, 50000, 0, 0},
		{100, 50000, 50000, 100},
		{100, 50000, 25000, 50},
		{50, 15000, 5000, 17},  // 16.67 rounds to 17
		{50, 15000, 10000, 33}, // cumulative, no drift
		{50, 15000, 999999, 50},
	}
	for _, tc := range cases {
		if got := refundCoinsForIDR(tc.coins, tc.price, tc.refund); got != tc.want {
			t.Errorf("refundCoinsForIDR(%d,%d,%d) = %d, want %d",
				tc.coins, tc.price, tc.refund, got, tc.want)
		}
	}
}

func TestRefundAmountIDR(t *testing.T) {
	order := coinOrder{Coins: 100, PriceIDR: 50000}
	// Webhook partial: gross is the slice, an increment.
	amt, cum := refundAmountIDR(midtransNotification{
		TransactionStatus: "partial_refund", GrossAmount: "10000.00"}, order)
	if amt != 10000 || cum {
		t.Errorf("partial webhook: (%d,%v), want (10000,false)", amt, cum)
	}
	// Full chargeback: whole price, cumulative.
	amt, cum = refundAmountIDR(midtransNotification{
		TransactionStatus: "chargeback", GrossAmount: "50000.00"}, order)
	if amt != 50000 || !cum {
		t.Errorf("chargeback: (%d,%v), want (50000,true)", amt, cum)
	}
	// Status API refunds[] sum is cumulative.
	n := midtransNotification{TransactionStatus: "partial_refund",
		GrossAmount: "50000.00"}
	n.Refunds = append(n.Refunds,
		struct {
			RefundAmount string `json:"refund_amount"`
		}{"10000.00"},
		struct {
			RefundAmount string `json:"refund_amount"`
		}{"5000.00"})
	amt, cum = refundAmountIDR(n, order)
	if amt != 15000 || !cum {
		t.Errorf("status refunds: (%d,%v), want (15000,true)", amt, cum)
	}
}

func TestCoinEventRewardCap(t *testing.T) {
	ev := coinEvent{
		TitleID: "Event", TitleEN: "Event", EventType: "read_chapters",
		Target: 3, RewardCoins: maxEventRewardCoins,
		StartsAt: time.Now(), EndsAt: time.Now().Add(time.Hour),
	}
	if !validCoinEvent(ev) {
		t.Error("reward at cap must be valid")
	}
	ev.RewardCoins = maxEventRewardCoins + 1
	if validCoinEvent(ev) {
		t.Error("reward above cap must be invalid")
	}
}

func TestScheduledChapterWordGate(t *testing.T) {
	s := &server{cfg: config.Config{MinChapterWords: 1000}}
	future := time.Now().Add(24 * time.Hour)
	past := time.Now().Add(-time.Hour)
	short := strings.Repeat("kata ", 100)
	long := strings.Repeat("kata ", 1000)
	if _, _, ok := s.scheduledChapterWordsOK(true, &future, short); ok {
		t.Error("scheduled chapter shrunk below floor must block")
	}
	if _, _, ok := s.scheduledChapterWordsOK(true, &future, long); !ok {
		t.Error("scheduled chapter at floor must pass")
	}
	if _, _, ok := s.scheduledChapterWordsOK(true, &past, short); !ok {
		t.Error("already-live chapter is grandfathered")
	}
	if _, _, ok := s.scheduledChapterWordsOK(false, &future, short); !ok {
		t.Error("draft may be short")
	}
}
