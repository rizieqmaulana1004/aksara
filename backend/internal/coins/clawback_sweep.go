package coins

// Chargeback-debt sweep at the grant core (P1-2).
//
// Debt (payment_clawback_allocations.debt_coins, migration
// 000056) used to be collected only on the payout path, so a
// debtor who earned fresh coins could gift/unlock them onward to
// another account before any payout sweep ran. Both grant cores
// (this package on *sql.Tx, app.grantCoinsTxBucketSource on
// pgx.Tx — keep them in lockstep) now sweep inside the SAME
// transaction as the movement that would let the money escape:
//
//   - a fresh credit whose bucket delta carries earned > 0 is
//     swept right after it lands, and
//   - a fresh debit that would consume earned is swept BEFORE
//     the debit is inserted (balances are then re-read, so the
//     debit is judged against the post-sweep balance; if it no
//     longer fits, the whole transaction — sweep included —
//     rolls back and nothing escapes).
//
// Replays never sweep: the replay check runs first and returns
// the original balance_after, so a retried grant cannot collect
// twice. Collection itself is the existing clawback mechanism,
// not a second debt system: same allocation rows, same
// kind='refund' ledger rows keyed by the allocation's cumulative
// collected total (chargeback-claw:<order>:<source_key>:<total>),
// same bucket preference (attributed earned, then purchased,
// then free, then any earned left), same escrow-pool freeze and
// destroyed-allocation handling as app.collectAllocationTx.
//
// The core sweep collects from the BALANCE only, never from
// pending/approved payout holds: a hold cannot be paid out while
// debt is outstanding (payout approve/paid re-check the debt),
// and rejecting/cancelling a hold returns it as an earned credit,
// which sweeps here. Skipping holds also keeps the lock order
// balance row -> allocation rows, with no payout_requests lock
// taken while the balance row is held. Allocation rows are
// locked FOR UPDATE NOWAIT: if a refund/payout sweep already
// holds them, this movement aborts (caller rolls back) instead
// of deadlocking against that transaction's later balance lock —
// the credit/spend simply retries after the clawback commits,
// and no earned coin moves in the meantime.
//
// Minimal schemas without payment_clawback_allocations (the
// coins package test schema predates 000056) skip the sweep,
// mirroring the to_regclass guards in split.go.

import (
	"context"
	"database/sql"
	"encoding/json"
	"strconv"
)

// ShouldSweepChargebackDebt reports whether a FRESH movement with
// this bucket delta must sweep chargeback debt in its
// transaction. Shared by both grant cores so the trigger can
// never drift between them. Callers must only consult it after
// the idempotency replay check (replays never sweep) and never
// for the clawback engine's own collection rows.
func ShouldSweepChargebackDebt(kind string, amount int64, delta BucketDelta) bool {
	if amount > 0 {
		// Earned credit: collect before the new income can be
		// spent or gifted onward.
		return delta.Earned > 0
	}
	if amount >= 0 || delta.Earned >= 0 {
		return false
	}
	// Debit consuming earned. Excluded kinds move no value to
	// another account (penalty destroys, refund IS the clawback
	// collection) or move coins that belong to someone else
	// (dispute_release pays out the platform's dispute hold;
	// the recipient credit sweeps on its own).
	switch kind {
	case KindRefund, KindPenalty, KindDisputeRelease:
		return false
	}
	return true
}

// chargebackBucketDelta mirrors app.clawBucketDelta: the debit
// composition for collecting amount from a balance, preferring
// the bucket the allocation was attributed to. Never drives a
// bucket negative; the caller caps amount at the total balance.
func chargebackBucketDelta(amount, attributedEarnedShare int64,
	paidBal, freeBal, earnedBal int64) BucketDelta {
	purchasedBal := max(paidBal-earnedBal, 0)
	earnedUse := min(amount, attributedEarnedShare, earnedBal)
	rest := amount - earnedUse
	purchasedUse := min(rest, purchasedBal)
	rest -= purchasedUse
	freeUse := min(rest, freeBal)
	rest -= freeUse
	if rest > 0 { // earned beyond the attributed share
		extra := min(rest, earnedBal-earnedUse)
		earnedUse += extra
		rest -= extra
	}
	return BucketDelta{
		Paid:   -(earnedUse + purchasedUse),
		Free:   -freeUse,
		Earned: -earnedUse,
	}
}

type chargebackAllocation struct {
	id               string
	orderID          string
	sourceKey        string
	kind             string
	attributed       int64
	attributedEarned int64
	gross            int64
	collected        int64
	debt             int64
	metadata         map[string]any
}

func (a *chargebackAllocation) metaInt(key string) int64 {
	if a.metadata == nil {
		return 0
	}
	switch v := a.metadata[key].(type) {
	case float64:
		return int64(v)
	case int64:
		return v
	case json.Number:
		n, _ := v.Int64()
		return n
	}
	return 0
}

func (a *chargebackAllocation) metaString(key string) string {
	if a.metadata == nil {
		return ""
	}
	s, _ := a.metadata[key].(string)
	return s
}

// sweepChargebackDebtTx collects the user's outstanding
// chargeback debt from their current balance inside tx (the
// caller already holds the coin_balances row lock). Returns the
// coins collected and the net balance change the sweep's ledger
// rows caused (normally -collected; 0 for destroyed allocations,
// +(gross-collected) for an escrow-pool freeze, which returns
// the employer's free slice). The caller owns tx and must roll
// back on error.
func sweepChargebackDebtTx(ctx context.Context, tx *sql.Tx, userID string) (collected, netBalance int64, err error) {
	if userID == PlatformUserID {
		// The platform balance holds dispute_hold coins that
		// belong to workers/writers; collecting platform-fee
		// debt from it here could eat a hold. Platform
		// allocations are collected by the refund path itself,
		// and the platform never gifts or payouts.
		return 0, 0, nil
	}
	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT to_regclass('payment_clawback_allocations') IS NOT NULL`).
		Scan(&exists); err != nil {
		return 0, 0, err
	}
	if !exists {
		return 0, 0, nil
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT id::text, order_id::text, source_key, kind,
		        attributed_coins, attributed_earned_coins,
		        gross_coins, collected_coins, debt_coins, metadata
		   FROM payment_clawback_allocations
		  WHERE user_id = $1 AND debt_coins > 0
		  ORDER BY created_at, id
		  FOR UPDATE NOWAIT`, userID)
	if err != nil {
		return 0, 0, err
	}
	var allocs []chargebackAllocation
	for rows.Next() {
		var a chargebackAllocation
		var raw []byte
		if err := rows.Scan(&a.id, &a.orderID, &a.sourceKey, &a.kind,
			&a.attributed, &a.attributedEarned, &a.gross,
			&a.collected, &a.debt, &raw); err != nil {
			rows.Close()
			return 0, 0, err
		}
		a.metadata = map[string]any{}
		_ = json.Unmarshal(raw, &a.metadata)
		allocs = append(allocs, a)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, 0, err
	}

	for i := range allocs {
		a := &allocs[i]
		got, net, err := collectChargebackAllocationTx(ctx, tx, userID, a)
		if err != nil {
			return collected, netBalance, err
		}
		if got <= 0 {
			continue
		}
		a.collected += got
		a.debt -= got
		metaRaw, _ := json.Marshal(a.metadata)
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_clawback_allocations
			    SET collected_coins = $2, debt_coins = $3,
			        metadata = $4::jsonb, updated_at = now()
			  WHERE id = $1`,
			a.id, a.collected, a.debt, string(metaRaw)); err != nil {
			return collected, netBalance, err
		}
		collected += got
		netBalance += net
	}
	if collected > 0 {
		// Same audit row the app sweep writes (admin_audit_log,
		// 000021); guarded for minimal schemas.
		var auditExists bool
		if err := tx.QueryRowContext(ctx,
			`SELECT to_regclass('admin_audit_log') IS NOT NULL`).
			Scan(&auditExists); err == nil && auditExists {
			details, _ := json.Marshal(map[string]any{
				"collected_coins": collected,
			})
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO admin_audit_log
				   (actor_id, action, target_type, target_id, details)
				 VALUES ($1, 'chargeback.debt_sweep', 'user', $2, $3::jsonb)`,
				PlatformUserID, userID, string(details)); err != nil {
				return collected, netBalance, err
			}
		}
	}
	return collected, netBalance, nil
}

// collectChargebackAllocationTx is the balance-only mirror of
// app.collectAllocationTx (no payout-hold consumption; see the
// file header). Collection rows go through the no-sweep core so
// they cannot re-trigger the sweep recursively.
func collectChargebackAllocationTx(ctx context.Context, tx *sql.Tx,
	userID string, a *chargebackAllocation) (got, netBalance int64, err error) {
	if a.debt <= 0 {
		return 0, 0, nil
	}
	if a.kind == "destroyed" {
		// Penalty already took these coins; recovered by
		// definition, no second debit.
		return a.debt, 0, nil
	}
	if a.kind == "escrow_pool" {
		return collectChargebackEscrowPoolTx(ctx, tx, userID, a)
	}
	var totalBal, paidBal, freeBal, earnedBal int64
	if err := tx.QueryRowContext(ctx, LedgerBucketSumsSQL, userID).
		Scan(&totalBal, &paidBal, &freeBal, &earnedBal); err != nil {
		return 0, 0, err
	}
	take := min(a.debt, totalBal)
	if take <= 0 {
		return 0, 0, nil
	}
	earnedShare := int64(0)
	if a.attributed > 0 {
		earnedShare = a.attributedEarned * a.debt / a.attributed
	}
	debit := chargebackBucketDelta(take, earnedShare, paidBal, freeBal, earnedBal)
	meta, _ := json.Marshal(map[string]any{
		"order_id": a.orderID, "source": "chargeback_debt_sweep",
		"chargeback_clawback": true,
		"allocation_kind":     a.kind,
		"source_key":          a.sourceKey,
		"source_ledger_id":    a.metaString("credit_key"),
	})
	if _, _, _, err := grantCoinsTxDeltaMode(ctx, tx, Grant{
		UserID: userID,
		Amount: -take,
		Kind:   KindRefund,
		IdempotencyKey: "chargeback-claw:" + a.orderID + ":" +
			a.sourceKey + ":" + strconv.FormatInt(a.collected+take, 10),
		RefType:  "coin_order",
		RefID:    a.orderID,
		Metadata: string(meta),
		Bucket:   &debit,
	}, false); err != nil {
		return 0, 0, err
	}
	return take, -take, nil
}

// collectChargebackEscrowPoolTx mirrors app.collectEscrowPoolTx:
// freeze the undrawn pool slice (gross returns to the employer,
// purchased part is clawed, escrow_refunded grows so later
// releases shrink). If the pool accounting cannot cover the
// slice, collect nothing and leave the debt — never mint.
func collectChargebackEscrowPoolTx(ctx context.Context, tx *sql.Tx,
	userID string, a *chargebackAllocation) (got, netBalance int64, err error) {
	refType := a.metaString("ref_type")
	refID := a.metaString("ref_id")
	if refType == "" || refID == "" || a.attributed <= 0 {
		return 0, 0, nil
	}
	delta := a.debt
	grossCollected := a.metaInt("gross_collected")
	grossTarget := a.gross * (a.collected + delta) / a.attributed
	grossDelta := grossTarget - grossCollected
	if grossDelta < delta {
		grossDelta = delta
	}
	table := map[string]string{
		"contract":          "contracts",
		"cover_contract":    "cover_contracts",
		"audiobook_project": "audiobook_projects",
	}[refType]
	if table == "" {
		return 0, 0, nil
	}
	// The contract tables may not exist in a minimal schema; a
	// missing table means the pool cannot be frozen here.
	var tableExists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT to_regclass($1) IS NOT NULL`, table).
		Scan(&tableExists); err != nil {
		return 0, 0, err
	}
	if !tableExists {
		return 0, 0, nil
	}
	res, err := tx.ExecContext(ctx,
		`UPDATE `+table+`
		    SET escrow_refunded = escrow_refunded + $2, updated_at = now()
		  WHERE id = $1
		    AND escrow_total - escrow_released - escrow_refunded >= $2`,
		refID, grossDelta)
	if err != nil {
		return 0, 0, err
	}
	if n, err := res.RowsAffected(); err != nil || n != 1 {
		return 0, 0, err
	}
	credit := BucketDelta{Paid: delta, Free: grossDelta - delta}
	meta, _ := json.Marshal(map[string]any{
		"order_id": a.orderID, "chargeback_clawback": true,
		"escrow_draw": true, "gross": grossDelta,
		"pool_earned_drawn": 0, "source_key": a.sourceKey,
	})
	if _, _, _, err := grantCoinsTxDeltaMode(ctx, tx, Grant{
		UserID: userID,
		Amount: grossDelta,
		Kind:   KindEscrowRefund,
		IdempotencyKey: "chargeback-escrow-return:" + a.orderID + ":" +
			a.sourceKey + ":" + strconv.FormatInt(a.collected+delta, 10),
		RefType:  refType,
		RefID:    refID,
		Metadata: string(meta),
		Bucket:   &credit,
	}, false); err != nil {
		return 0, 0, err
	}
	debit := BucketDelta{Paid: -delta}
	meta, _ = json.Marshal(map[string]any{
		"order_id": a.orderID, "source": "chargeback_debt_sweep",
		"chargeback_clawback": true,
		"allocation_kind":     a.kind,
		"source_key":          a.sourceKey,
		"escrow_gross":        grossDelta,
	})
	if _, _, _, err := grantCoinsTxDeltaMode(ctx, tx, Grant{
		UserID: userID,
		Amount: -delta,
		Kind:   KindRefund,
		IdempotencyKey: "chargeback-claw:" + a.orderID + ":" +
			a.sourceKey + ":" + strconv.FormatInt(a.collected+delta, 10),
		RefType:  "coin_order",
		RefID:    a.orderID,
		Metadata: string(meta),
		Bucket:   &debit,
	}, false); err != nil {
		return 0, 0, err
	}
	if a.metadata == nil {
		a.metadata = map[string]any{}
	}
	a.metadata["gross_collected"] = grossCollected + grossDelta
	return delta, grossDelta - delta, nil
}
