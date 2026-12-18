package coins

import "testing"

// P1-2 pure logic: which fresh movements sweep chargeback debt,
// and the collection bucket composition. The DB behaviour
// (sweep in the same transaction, replay never double-collects)
// is covered by the app integration test
// TestChargebackDebtSweptOnEarnedCreditAndSpend, which needs
// the full schema (payment_clawback_allocations is 000056, past
// this package's minimal test schema).
func TestShouldSweepChargebackDebt(t *testing.T) {
	cases := []struct {
		kind   string
		amount int64
		delta  BucketDelta
		want   bool
	}{
		// Earned credits sweep right after landing, whatever
		// the kind that carried the earned bucket.
		{KindRevenueShare, 70, BucketDelta{Paid: 70, Earned: 70}, true},
		{KindGiftReceive, 70, BucketDelta{Paid: 70, Earned: 70}, true},
		{KindEscrowRelease, 70, BucketDelta{Paid: 70, Earned: 35, Free: 35}, true},
		{KindPayoutReturn, 70, BucketDelta{Paid: 70, Earned: 70}, true},
		// Credits without earned do not sweep (scope: earned
		// income; free/purchased balances are still collected
		// by the payout sweep and by any later earned credit,
		// whose collection takes the whole balance).
		{KindRevenueShare, 70, BucketDelta{Free: 70}, false},
		{KindPurchase, 700, BucketDelta{Paid: 700}, false},
		{KindCheckin, 10, BucketDelta{Free: 10}, false},
		{KindPlatformFee, 30, BucketDelta{Paid: 30}, false},
		// Debits consuming earned sweep first: the escape
		// routes (gift/unlock to another account) and every
		// other transfer of earned value.
		{KindGiftSend, -70, BucketDelta{Paid: -70, Earned: -70}, true},
		{KindUnlockSpend, -70, BucketDelta{Paid: -70, Earned: -20, Free: -50}, true},
		{KindEscrowHold, -70, BucketDelta{Paid: -70, Earned: -70}, true},
		{KindRetainer, -70, BucketDelta{Paid: -70, Earned: -70}, true},
		{KindPayoutHold, -70, BucketDelta{Paid: -70, Earned: -70}, true},
		// Debits that only touch free/purchased leave the
		// earned bucket (and the debt) where they are.
		{KindGiftSend, -70, BucketDelta{Free: -70}, false},
		{KindUnlockSpend, -70, BucketDelta{Paid: -70}, false},
		// Excluded: refund IS the collection, penalty destroys
		// (no onward transfer), dispute_release pays out coins
		// held for someone else.
		{KindRefund, -70, BucketDelta{Paid: -70, Earned: -70}, false},
		{KindPenalty, -70, BucketDelta{Paid: -70, Earned: -70}, false},
		{KindDisputeRelease, -70, BucketDelta{Paid: -70, Earned: -70}, false},
	}
	for _, c := range cases {
		if got := ShouldSweepChargebackDebt(c.kind, c.amount, c.delta); got != c.want {
			t.Errorf("ShouldSweepChargebackDebt(%q, %d, %+v) = %v, want %v",
				c.kind, c.amount, c.delta, got, c.want)
		}
	}
}

func TestChargebackBucketDelta(t *testing.T) {
	cases := []struct {
		amount, earnedShare int64
		paid, free, earned  int64
		want                BucketDelta
	}{
		// Attributed earned first.
		{70, 70, 100, 50, 70, BucketDelta{Paid: -70, Earned: -70}},
		// Earned share capped by the earned balance, then
		// purchased, then free.
		{100, 70, 100, 50, 40, BucketDelta{Paid: -100, Earned: -40}},
		// No earned attribution: purchased before free, earned
		// only as the last resort.
		{120, 0, 100, 50, 70, BucketDelta{Paid: -70, Free: -50, Earned: -40}},
		// Whole balance: every bucket empties exactly.
		{150, 70, 100, 50, 70, BucketDelta{Paid: -100, Free: -50, Earned: -70}},
	}
	for _, c := range cases {
		got := chargebackBucketDelta(c.amount, c.earnedShare,
			c.paid, c.free, c.earned)
		if got != c.want {
			t.Errorf("chargebackBucketDelta(%d, %d, paid=%d free=%d earned=%d) = %+v, want %+v",
				c.amount, c.earnedShare, c.paid, c.free, c.earned, got, c.want)
		}
		if got.Paid+got.Free != -c.amount {
			t.Errorf("delta %+v does not sum to %d", got, -c.amount)
		}
	}
}
