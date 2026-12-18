package coins

import "testing"

// Self-paid revenue (P1-1): a beneficiary unlocking their own work
// (or a self-paid retainer/dispute release) still receives the
// share, but its earned part is stripped so purchased coins can
// never be laundered into cashable coins by paying yourself.
func TestZeroEarnedIfSelfPaid(t *testing.T) {
	comp := BucketDelta{Paid: 20, Free: 5, Earned: 20}
	if got := ZeroEarnedIfSelfPaid(comp, "editor-1", "editor-1"); got != (BucketDelta{Paid: 20, Free: 5}) {
		t.Fatalf("self-paid comp = %+v, want paid/free kept, earned 0", got)
	}
	if got := ZeroEarnedIfSelfPaid(comp, "editor-1", "reader-1"); got != comp {
		t.Fatalf("third-party comp = %+v, want unchanged %+v", got, comp)
	}
	// Unknown payer/recipient must not strip earned by matching "".
	if got := ZeroEarnedIfSelfPaid(comp, "", ""); got != comp {
		t.Fatalf("empty IDs comp = %+v, want unchanged %+v", got, comp)
	}
	if got := ZeroEarnedIfSelfPaid(comp, "editor-1", ""); got != comp {
		t.Fatalf("empty payer comp = %+v, want unchanged %+v", got, comp)
	}
}

// The dispute-hold release recovers the funding reader from the
// hold's unlock-split idempotency key; anything else yields "".
func TestUnlockSplitReaderID(t *testing.T) {
	if got := unlockSplitReaderID("unlock-split:reader-1:chapter-1:editor"); got != "reader-1" {
		t.Fatalf("reader = %q, want reader-1", got)
	}
	for _, key := range []string{
		"", "dispute-release:hold-1:recipient",
		"unlock-split:reader-1", "unlock-split:reader-1:chapter-1:editor:extra",
	} {
		if got := unlockSplitReaderID(key); got != "" {
			t.Fatalf("unlockSplitReaderID(%q) = %q, want empty", key, got)
		}
	}
}

// Escrow release earned is scaled down by the worker's own share of
// the pool's paid funding; fully self-funded releases earn nothing.
func TestEscrowSelfFundedEarned(t *testing.T) {
	comp := BucketDelta{Paid: 700, Earned: 700}
	if got := escrowSelfFundedEarned(comp, 1000, 0); got != comp {
		t.Fatalf("no self funding = %+v, want unchanged", got)
	}
	if got := escrowSelfFundedEarned(comp, 1000, 1000); got.Earned != 0 || got.Paid != 700 {
		t.Fatalf("fully self-funded = %+v, want earned 0 paid kept", got)
	}
	// Half the paid pool is the worker's own: half the earned stays.
	if got := escrowSelfFundedEarned(comp, 1000, 500); got.Earned != 350 {
		t.Fatalf("half self-funded earned = %d, want 350", got.Earned)
	}
	// Over-reported self funding clamps to zero, never negative.
	if got := escrowSelfFundedEarned(comp, 1000, 1500); got.Earned != 0 {
		t.Fatalf("over self-funded earned = %d, want 0", got.Earned)
	}
	// Nothing earned to begin with stays untouched.
	free := BucketDelta{Free: 700}
	if got := escrowSelfFundedEarned(free, 0, 1000); got != free {
		t.Fatalf("free comp = %+v, want unchanged", got)
	}
}
