package coins

// Paid/free coin buckets (migration 000044, Batch A).
//
// Every ledger row carries paid_amount + free_amount = amount, and
// coin_balances caches paid_balance + free_balance = balance. The
// split answers "how much of this balance was bought (or earned as
// revenue) vs given away free (check-in, read/event/referral/streak
// rewards, admin adjustments)" — refunds claw back paid coins only,
// and spends consume free coins first so purchased coins (the ones
// a refund may need to claw back) survive longest.
//
// Classification:
//   - Credits: purchase and revenue-like kinds (revenue_share,
//     escrow_release, escrow_refund, retainer, platform_fee,
//     dispute_hold) are paid; reward kinds and admin adjustments
//     are free.
//   - Debits: refund is paid-only (insufficient paid balance fails
//     even when free coins would cover it — free coins were never
//     bought, so a chargeback must not eat them, and the caller
//     flags the failed clawback instead). Every other debit
//     (unlock_spend, escrow_hold, retainer, penalty, adjustment,
//     dispute_release, platform_fee) spends free first, then paid.
//
// Rows written before 000044 are backfilled by the migration; rows
// inserted directly in SQL afterwards (test seeds) may carry
// paid_amount = free_amount = 0, so balance derivation treats an
// unbucketed row by its kind (BucketKindPaid) instead of losing it.

import (
	"context"
	"database/sql"
	"fmt"
)

// BucketKindPaid reports whether a credit of this kind lands in the
// paid bucket. Unknown kinds are free (fail towards "given away",
// never towards refundable value).
func BucketKindPaid(kind string) bool {
	switch kind {
	case KindPurchase, KindRevenueShare, KindEscrowRelease,
		KindEscrowRefund, KindRetainer, KindPlatformFee,
		KindDisputeHold, KindDisputeRelease, KindEscrowHold:
		return true
	}
	return false
}

// BucketSplit splits one movement into its paid/free deltas given
// the current bucket balances. It returns ErrInsufficientBalance
// when the debit cannot be covered under the rules above (for a
// refund: when the PAID bucket alone cannot cover it).
func BucketSplit(kind string, amount, paidBalance, freeBalance int64) (paidDelta, freeDelta int64, err error) {
	if amount == 0 {
		return 0, 0, ErrInvalidAmount
	}
	if amount > 0 {
		if BucketKindPaid(kind) {
			return amount, 0, nil
		}
		return 0, amount, nil
	}
	need := -amount
	if kind == KindRefund {
		if paidBalance < need {
			return 0, 0, ErrInsufficientBalance
		}
		return amount, 0, nil
	}
	if paidBalance+freeBalance < need {
		return 0, 0, ErrInsufficientBalance
	}
	freeUse := need
	if freeUse > freeBalance {
		freeUse = freeBalance
	}
	if freeUse < 0 {
		freeUse = 0
	}
	return -(need - freeUse), -freeUse, nil
}

// LedgerBucketSumsSQL is the bucket-derivation aggregate over
// coin_ledger for one user ($1), shared by both grant cores so the
// paid/free definition can never drift between them. Unbucketed
// rows (paid_amount = free_amount = 0, e.g. direct SQL seeds) count
// wholly towards the bucket their kind implies.
const LedgerBucketSumsSQL = `
	SELECT COALESCE(SUM(amount), 0),
	       COALESCE(SUM(CASE
	         WHEN paid_amount <> 0 OR free_amount <> 0 THEN paid_amount
	         WHEN kind IN ('purchase','revenue_share','escrow_release',
	                       'escrow_refund','retainer','platform_fee',
	                       'dispute_hold','dispute_release','escrow_hold')
	         THEN amount ELSE 0 END), 0),
	       COALESCE(SUM(CASE
	         WHEN paid_amount <> 0 OR free_amount <> 0 THEN free_amount
	         WHEN kind IN ('purchase','revenue_share','escrow_release',
	                       'escrow_refund','retainer','platform_fee',
	                       'dispute_hold','dispute_release','escrow_hold')
	         THEN 0 ELSE amount END), 0)
	  FROM coin_ledger WHERE user_id = $1`

// ValidateBucketSplit is a defensive invariant check used by tests:
// deltas must sum to the amount and share its sign.
func ValidateBucketSplit(amount, paidDelta, freeDelta int64) error {
	if paidDelta+freeDelta != amount {
		return fmt.Errorf("coins: bucket split %d+%d != amount %d",
			paidDelta, freeDelta, amount)
	}
	if amount > 0 && (paidDelta < 0 || freeDelta < 0) ||
		amount < 0 && (paidDelta > 0 || freeDelta > 0) {
		return fmt.Errorf("coins: bucket split sign mismatch for amount %d", amount)
	}
	return nil
}

// BalanceSplit reads the ledger-derived total/paid/free balances.
// The ledger is the source of truth; coin_balances is only a cache.
func BalanceSplit(ctx context.Context, db *sql.DB, userID string) (total, paid, free int64, err error) {
	err = db.QueryRowContext(ctx, LedgerBucketSumsSQL, userID).
		Scan(&total, &paid, &free)
	return total, paid, free, err
}
