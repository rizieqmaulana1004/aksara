package app_test

// P1-2: chargeback debt must not be escapable by earning fresh
// coins and gifting/unlocking them onward before a payout sweep.
// The grant cores sweep debt in the same transaction as a fresh
// earned credit and before a fresh earned-consuming debit.

import (
	"context"
	"fmt"
	"testing"
	"time"
)

func insertChargebackDebt(t *testing.T, orderID, userID string, coins int64) {
	t.Helper()
	if _, err := testPool.Exec(context.Background(),
		`INSERT INTO payment_clawback_allocations
		   (order_id, user_id, source_key, kind, attributed_coins,
		    attributed_earned_coins, target_coins, collected_coins,
		    debt_coins)
		 VALUES ($1, $2, $3, 'revenue', $4, $4, $4, 0, $4)`,
		orderID, userID,
		fmt.Sprintf("ledger:sweep-test-%d", time.Now().UnixNano()),
		coins); err != nil {
		t.Fatalf("insert debt allocation: %v", err)
	}
}

func chargebackDebtOf(t *testing.T, userID string) (debt, collected int64) {
	t.Helper()
	if err := testPool.QueryRow(context.Background(),
		`SELECT COALESCE(SUM(debt_coins),0),
		        COALESCE(SUM(collected_coins),0)
		   FROM payment_clawback_allocations WHERE user_id = $1`,
		userID).Scan(&debt, &collected); err != nil {
		t.Fatal(err)
	}
	return debt, collected
}

// Fresh earned income pays the debt in the unlock transaction
// itself; there is nothing left to gift onward, and replaying
// the unlock collects nothing twice.
func TestChargebackDebtSweptOnEarnedCredit(t *testing.T) {
	setup(t)
	ownerAccess, _ := makeStaff(t, "super_admin")
	authorAccess, _, author := register(t, "author", "id")
	buyerAccess, _, buyer := register(t, "reader", "id")
	buyer2Access, _, buyer2 := register(t, "reader", "id")
	_, _, other := register(t, "author", "id")
	authorID, buyerID := author["id"].(string), buyer["id"].(string)
	ageAndVerify(t, buyerID)
	ageAndVerify(t, buyer2["id"].(string))
	ageAndVerify(t, authorID)
	_, chapterID := makePricedChapter(t, authorID, 700)

	orderID := buyPackageCoins(t, buyerAccess, 700)
	if res := do(t, "POST", "/api/v1/chapters/"+chapterID+"/unlock",
		buyerAccess, map[string]any{}); res.status != 200 {
		t.Fatalf("unlock: %d %s", res.status, res.raw)
	}
	// Author spends the earned coins onward, so the chargeback
	// can only record debt (490).
	_, otherChapterID := makePricedChapter(t, other["id"].(string), 490)
	if res := do(t, "POST", "/api/v1/chapters/"+otherChapterID+"/unlock",
		authorAccess, map[string]any{}); res.status != 200 {
		t.Fatalf("author spend earned: %d %s", res.status, res.raw)
	}
	if res := do(t, "POST", "/api/v1/admin/coin-orders/"+orderID+"/refund",
		ownerAccess, map[string]any{}); res.status != 409 {
		t.Fatalf("refund with debt: %d %s, want 409", res.status, res.raw)
	}
	if debt, _ := chargebackDebtOf(t, authorID); debt != 490 {
		t.Fatalf("author debt = %d, want 490", debt)
	}

	// A new reader unlocks the author's chapter: the author's
	// fresh 490 earned is swept in that same transaction.
	buyPackageCoins(t, buyer2Access, 700)
	if res := do(t, "POST", "/api/v1/chapters/"+chapterID+"/unlock",
		buyer2Access, map[string]any{}); res.status != 200 {
		t.Fatalf("second unlock: %d %s", res.status, res.raw)
	}
	if got := balanceOf(t, authorID); got != 0 {
		t.Fatalf("author balance after earned credit = %d, want 0 (swept)", got)
	}
	if got := earnedOf(t, authorID); got != 0 {
		t.Fatalf("author earned after credit = %d, want 0 (swept)", got)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 0 || collected != 490 {
		t.Fatalf("author debt/collected = %d/%d, want 0/490", debt, collected)
	}
	// Nothing left to escape with.
	res := do(t, "POST", "/api/v1/coins/gift", authorAccess, map[string]any{
		"author_id":       other["id"].(string),
		"amount":          10,
		"idempotency_key": fmt.Sprintf("sweep-gift-%d", time.Now().UnixNano()),
	})
	if res.status != 409 {
		t.Fatalf("gift after sweep: %d %s, want 409 insufficient", res.status, res.raw)
	}
	// Replay of the second unlock: no charge, no second sweep.
	if res := do(t, "POST", "/api/v1/chapters/"+chapterID+"/unlock",
		buyer2Access, map[string]any{}); res.status != 200 {
		t.Fatalf("unlock replay: %d %s", res.status, res.raw)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 0 || collected != 490 {
		t.Fatalf("after replay debt/collected = %d/%d, want 0/490", debt, collected)
	}
	if got := balanceOf(t, authorID); got != 0 {
		t.Fatalf("author balance after replay = %d, want 0", got)
	}
}

// Earned balance that coexists with debt (seeded directly here,
// bypassing the credit sweep, as legacy data could) is swept
// before a gift debit that would consume earned: a gift that no
// longer fits after collection fails whole, a fitting gift
// collects first and only the remainder moves.
func TestChargebackDebtSweptBeforeEarnedGift(t *testing.T) {
	setup(t)
	authorAccess, _, author := register(t, "author", "id")
	buyerAccess, _, _ := register(t, "reader", "id")
	_, _, other := register(t, "author", "id")
	authorID, otherID := author["id"].(string), other["id"].(string)
	ageAndVerify(t, authorID)

	orderID := buyPackageCoins(t, buyerAccess, 700)
	seedEarned(t, authorID, 490, 20,
		fmt.Sprintf("sweep-seed-%d", time.Now().UnixNano()))
	insertChargebackDebt(t, orderID, authorID, 300)

	gift := func(amount int64, key string) response {
		return do(t, "POST", "/api/v1/coins/gift", authorAccess,
			map[string]any{
				"author_id":       otherID,
				"amount":          amount,
				"idempotency_key": key,
			})
	}
	// 490 gift: sweep would take 300, leaving 190 < 490, so the
	// gift fails and rolls back — debt and balance untouched,
	// recipient gets nothing.
	res := gift(490, fmt.Sprintf("sweep-gift-big-%d", time.Now().UnixNano()))
	if res.status != 409 {
		t.Fatalf("oversized gift: %d %s, want 409 insufficient", res.status, res.raw)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 300 || collected != 0 {
		t.Fatalf("after failed gift debt/collected = %d/%d, want 300/0", debt, collected)
	}
	if got := balanceOf(t, authorID); got != 490 {
		t.Fatalf("author balance after failed gift = %d, want 490", got)
	}
	if got := balanceOf(t, otherID); got != 0 {
		t.Fatalf("recipient balance after failed gift = %d, want 0", got)
	}

	// 190 gift fits after collection: 300 swept, 190 moves.
	key := fmt.Sprintf("sweep-gift-fit-%d", time.Now().UnixNano())
	if res := gift(190, key); res.status != 200 {
		t.Fatalf("fitting gift: %d %s", res.status, res.raw)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 0 || collected != 300 {
		t.Fatalf("after gift debt/collected = %d/%d, want 0/300", debt, collected)
	}
	if got := balanceOf(t, authorID); got != 0 {
		t.Fatalf("author balance after gift = %d, want 0", got)
	}
	if got := earnedOf(t, otherID); got != 190 {
		t.Fatalf("recipient earned = %d, want 190", got)
	}
	// Gift replay: no second debit, no second collection.
	if res := gift(190, key); res.status != 200 {
		t.Fatalf("gift replay: %d %s", res.status, res.raw)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 0 || collected != 300 {
		t.Fatalf("after replay debt/collected = %d/%d, want 0/300", debt, collected)
	}
	if got := balanceOf(t, otherID); got != 190 {
		t.Fatalf("recipient balance after replay = %d, want 190", got)
	}
}

// The app grant core (pgx) sweeps too: rejecting a payout
// returns the hold as an earned credit, and the debt is
// collected from it in that transaction.
func TestChargebackDebtSweptOnPayoutReturn(t *testing.T) {
	setup(t)
	ownerAccess, _ := makeStaff(t, "super_admin")
	authorAccess, _, author := register(t, "author", "id")
	buyerAccess, _, _ := register(t, "reader", "id")
	authorID := author["id"].(string)
	ageAndVerify(t, authorID)

	seedEarned(t, authorID, 600, 20,
		fmt.Sprintf("sweep-payout-seed-%d", time.Now().UnixNano()))
	res := do(t, "POST", "/api/v1/me/payouts", authorAccess, map[string]any{
		"coins": 500, "method": "BCA", "account_name": "Penulis Tes",
		"destination":     "1234567890",
		"idempotency_key": fmt.Sprintf("sweep-payout-%d", time.Now().UnixNano()),
	})
	if res.status != 201 {
		t.Fatalf("create payout: %d %s", res.status, res.raw)
	}
	payoutID := res.body["payout"].(map[string]any)["id"].(string)

	// Debt lands while 500 is held and 100 sits in balance.
	orderID := buyPackageCoins(t, buyerAccess, 700)
	insertChargebackDebt(t, orderID, authorID, 400)

	res = do(t, "POST", "/api/v1/admin/payouts/"+payoutID+"/reject",
		ownerAccess, map[string]any{"note": "nama rekening tidak cocok"})
	if res.status != 200 {
		t.Fatalf("reject payout: %d %s", res.status, res.raw)
	}
	// 100 balance + 500 returned - 400 swept = 200.
	if got := balanceOf(t, authorID); got != 200 {
		t.Fatalf("author balance after reject = %d, want 200", got)
	}
	if got := earnedOf(t, authorID); got != 200 {
		t.Fatalf("author earned after reject = %d, want 200", got)
	}
	if debt, collected := chargebackDebtOf(t, authorID); debt != 0 || collected != 400 {
		t.Fatalf("debt/collected = %d/%d, want 0/400", debt, collected)
	}
}
