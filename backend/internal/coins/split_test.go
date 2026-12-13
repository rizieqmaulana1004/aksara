package coins_test

import (
	"testing"

	"novelovia/backend/internal/coins"
)

// Fanfic split math (Fase 3): gross 100, platform 10%, original
// author 20%, translator 20%, editor 5% -> fanfic writer keeps 45.
func TestComputeSplitFanfic(t *testing.T) {
	shares := coins.ComputeSplitFanfic(100, "writer",
		&coins.SplitShare{UserID: "translator", Role: "translator", Percent: 20},
		&coins.SplitShare{UserID: "editor", Role: "editor", Percent: 5},
		&coins.SplitShare{UserID: "original", Role: "original_author", Percent: 20})
	want := map[string]int64{
		"writer": 45, "translator": 20, "editor": 5,
		"original_author": 20, "platform": 10,
	}
	var sum int64
	for _, s := range shares {
		sum += s.Amount
		if want[s.Role] != s.Amount {
			t.Fatalf("share %s = %d, want %d (%+v)", s.Role, s.Amount, want[s.Role], shares)
		}
		delete(want, s.Role)
	}
	if sum != 100 || len(want) != 0 {
		t.Fatalf("shares sum %d missing %v (%+v)", sum, want, shares)
	}
}

// Over-promised percents (translator 50 + editor 30 + original 30 =
// 110 > 90 available) scale down proportionally; writer never
// negative and shares still sum exactly to gross.
func TestComputeSplitFanficOverPromised(t *testing.T) {
	shares := coins.ComputeSplitFanfic(1000, "writer",
		&coins.SplitShare{UserID: "translator", Role: "translator", Percent: 50},
		&coins.SplitShare{UserID: "editor", Role: "editor", Percent: 30},
		&coins.SplitShare{UserID: "original", Role: "original_author", Percent: 30})
	var sum int64
	for _, s := range shares {
		if s.Amount < 0 {
			t.Fatalf("negative share %+v", s)
		}
		sum += s.Amount
	}
	if sum != 1000 {
		t.Fatalf("shares sum %d, want 1000 (%+v)", sum, shares)
	}
}

// Legacy split unchanged: 65 + 20 + 5 + 10 on gross 100.
func TestComputeSplitLegacy(t *testing.T) {
	shares := coins.ComputeSplit(100, "writer",
		&coins.SplitShare{UserID: "translator", Role: "translator", Percent: 20},
		&coins.SplitShare{UserID: "editor", Role: "editor", Percent: 5})
	want := map[string]int64{"writer": 65, "translator": 20, "editor": 5, "platform": 10}
	for _, s := range shares {
		if want[s.Role] != s.Amount {
			t.Fatalf("share %s = %d, want %d", s.Role, s.Amount, want[s.Role])
		}
	}
}
