package coins_test

// Earned-bucket integration (000054): unlock income is cashable
// only when the reader paid with purchased coins; free-coin
// unlocks earn spendable-but-not-cashable coins. Escrow releases
// trace the employer's funding composition the same way.

import (
	"context"
	"testing"

	"novelovia/backend/internal/coins"
)

func earnedBalance(t *testing.T, userID string) int64 {
	t.Helper()
	_, _, _, earned, err := coins.BalanceSplitEarned(
		context.Background(), testDB, userID)
	if err != nil {
		t.Fatalf("earned balance: %v", err)
	}
	return earned
}

func TestUnlockEarnedTracing(t *testing.T) {
	ctx := context.Background()
	author := newUser(t)

	// Reader 1 pays with FREE coins (adjustment): author earns
	// coins but ZERO earned — free coins cannot become money.
	freeReader := newUser(t)
	_, chapter1 := lockedChapter(t, author, 100)
	grant(t, freeReader, 100, "free-seed-"+freeReader)
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, freeReader, chapter1); err != nil {
		t.Fatalf("free unlock: %v", err)
	}
	if got := earnedBalance(t, author); got != 0 {
		t.Fatalf("author earned after free unlock = %d, want 0", got)
	}
	if got := ledgerBalance(t, author); got != 70 {
		t.Fatalf("author balance after free unlock = %d, want 70 (spendable)", got)
	}

	// Reader 2 pays with PURCHASED coins: author share is earned.
	paidReader := newUser(t)
	_, chapter2 := lockedChapter(t, author, 100)
	if _, _, err := coins.GrantCoins(ctx, testDB, coins.Grant{
		UserID: paidReader, Amount: 100, Kind: coins.KindPurchase,
		IdempotencyKey: "purchase-" + paidReader,
	}); err != nil {
		t.Fatalf("purchase grant: %v", err)
	}
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, paidReader, chapter2); err != nil {
		t.Fatalf("paid unlock: %v", err)
	}
	if got := earnedBalance(t, author); got != 70 {
		t.Fatalf("author earned after paid unlock = %d, want 70", got)
	}
	// Platform fee is never earned.
	if got := earnedBalance(t, coins.PlatformUserID); got != 0 {
		t.Fatalf("platform earned = %d, want 0", got)
	}

	// Mixed reader: 50 free + 50 purchased, unlock 100 spends
	// free first then purchased -> half the share is earned.
	mixedReader := newUser(t)
	_, chapter3 := lockedChapter(t, author, 100)
	grant(t, mixedReader, 50, "mixed-free-"+mixedReader)
	if _, _, err := coins.GrantCoins(ctx, testDB, coins.Grant{
		UserID: mixedReader, Amount: 50, Kind: coins.KindPurchase,
		IdempotencyKey: "mixed-purchase-" + mixedReader,
	}); err != nil {
		t.Fatalf("mixed purchase: %v", err)
	}
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, mixedReader, chapter3); err != nil {
		t.Fatalf("mixed unlock: %v", err)
	}
	// Writer 70: paid-funded part = 35.
	if got := earnedBalance(t, author); got != 105 {
		t.Fatalf("author earned after mixed unlock = %d, want 105", got)
	}
}

func TestEscrowEarnedTracing(t *testing.T) {
	ctx := context.Background()
	employer, worker := newUser(t), newUser(t)
	// Employer funds escrow with FREE coins only.
	grant(t, employer, 1000, "escrow-free-"+employer)
	tx, err := testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	contractID := "00000000-0000-4000-8000-" + employer[:12]
	// ref_id is text; use a uuid-shaped unique value per employer.
	if _, _, err := coins.GrantCoinsTx(ctx, tx, coins.Grant{
		UserID: employer, Amount: -1000, Kind: coins.KindEscrowHold,
		IdempotencyKey: "test-escrow-hold-" + employer,
		RefType:        "contract", RefID: contractID,
	}); err != nil {
		t.Fatalf("escrow hold: %v", err)
	}
	if err := coins.EscrowReleaseTx(ctx, tx, coins.EscrowRelease{
		RefType: "contract", RefID: contractID, Gross: 1000,
		WorkerID: worker, WorkerAmt: 700, FeeAmt: 300,
		WorkerKey: "test-escrow-release-" + employer,
		FeeKey:    "test-escrow-fee-" + employer,
	}); err != nil {
		t.Fatalf("escrow release: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := earnedBalance(t, worker); got != 0 {
		t.Fatalf("worker earned from free-funded escrow = %d, want 0", got)
	}
	if got := ledgerBalance(t, worker); got != 700 {
		t.Fatalf("worker balance = %d, want 700", got)
	}

	// Purchased-funded escrow: worker share is earned; a refund of
	// the remainder returns purchased (not earned) to the employer.
	employer2, worker2 := newUser(t), newUser(t)
	if _, _, err := coins.GrantCoins(ctx, testDB, coins.Grant{
		UserID: employer2, Amount: 1000, Kind: coins.KindPurchase,
		IdempotencyKey: "escrow-purchase-" + employer2,
	}); err != nil {
		t.Fatal(err)
	}
	contract2 := "00000000-0000-4000-8000-" + employer2[:12]
	tx, err = testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := coins.GrantCoinsTx(ctx, tx, coins.Grant{
		UserID: employer2, Amount: -1000, Kind: coins.KindEscrowHold,
		IdempotencyKey: "test-escrow-hold-" + employer2,
		RefType:        "contract", RefID: contract2,
	}); err != nil {
		t.Fatalf("escrow hold 2: %v", err)
	}
	if err := coins.EscrowReleaseTx(ctx, tx, coins.EscrowRelease{
		RefType: "contract", RefID: contract2, Gross: 500,
		WorkerID: worker2, WorkerAmt: 350, FeeAmt: 150,
		WorkerKey: "test-escrow-release-" + employer2,
		FeeKey:    "test-escrow-fee-" + employer2,
	}); err != nil {
		t.Fatalf("escrow release 2: %v", err)
	}
	if err := coins.EscrowRefundTx(ctx, tx, coins.EscrowRefund{
		RefType: "contract", RefID: contract2, EmployerID: employer2,
		Amount: 500, Key: "test-escrow-refund-" + employer2,
	}); err != nil {
		t.Fatalf("escrow refund: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := earnedBalance(t, worker2); got != 350 {
		t.Fatalf("worker2 earned = %d, want 350", got)
	}
	// Buy -> escrow -> cancel must not mint earned for employer.
	if got := earnedBalance(t, employer2); got != 0 {
		t.Fatalf("employer2 earned after refund = %d, want 0", got)
	}
	if got := ledgerBalance(t, employer2); got != 500 {
		t.Fatalf("employer2 balance = %d, want 500", got)
	}
}

// purchaseCoins seeds a user with purchased (paid-bucket) coins.
func purchaseCoins(t *testing.T, userID string, amount int64) {
	t.Helper()
	if _, _, err := coins.GrantCoins(context.Background(), testDB, coins.Grant{
		UserID: userID, Amount: amount, Kind: coins.KindPurchase,
		IdempotencyKey: "purchase-" + userID,
	}); err != nil {
		t.Fatalf("purchase grant: %v", err)
	}
}

// editorShareContract inserts an editor revenue-share contract at
// 20% with a 30% platform-fee snapshot.
func editorShareContract(t *testing.T, author, editor, novelID, status string) string {
	t.Helper()
	var contractID string
	if err := testDB.QueryRowContext(context.Background(),
		`INSERT INTO contracts (type, scheme, writer_id, worker_id, novel_id,
		   source_language, revenue_share_percent, status, platform_fee_percent)
		 VALUES ('editor', 'revenue_share', $1, $2, $3, 'id', 20, $4, 30)
		 RETURNING id`, author, editor, novelID, status).Scan(&contractID); err != nil {
		t.Fatalf("create editor contract: %v", err)
	}
	return contractID
}

// Self-unlock (P1-1): an editor unlocking a chapter they earn from,
// paying with purchased coins, receives their share as spendable
// coins but ZERO earned; the writer's share of the same unlock is
// genuine third-party income and stays earned. A later third-party
// unlock pays the editor earned as usual.
func TestSelfUnlockShareNotEarned(t *testing.T) {
	ctx := context.Background()
	author, editor, reader := newUser(t), newUser(t), newUser(t)
	novelID, chapterID := lockedChapter(t, author, 100)
	editorShareContract(t, author, editor, novelID, "active")

	purchaseCoins(t, editor, 100)
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, editor, chapterID); err != nil {
		t.Fatalf("editor self-unlock: %v", err)
	}
	// Gross 100, fee 30, editor 20, writer 50.
	if got := ledgerBalance(t, editor); got != 20 {
		t.Fatalf("editor balance after self-unlock = %d, want 20 (share still credited)", got)
	}
	if got := earnedBalance(t, editor); got != 0 {
		t.Fatalf("editor earned after self-unlock = %d, want 0 (self-paid)", got)
	}
	if got := earnedBalance(t, author); got != 50 {
		t.Fatalf("author earned = %d, want 50", got)
	}

	// Third-party reader unlocks the same chapter: editor share is
	// earned now.
	purchaseCoins(t, reader, 100)
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, reader, chapterID); err != nil {
		t.Fatalf("reader unlock: %v", err)
	}
	if got := ledgerBalance(t, editor); got != 40 {
		t.Fatalf("editor balance after reader unlock = %d, want 40", got)
	}
	if got := earnedBalance(t, editor); got != 20 {
		t.Fatalf("editor earned after reader unlock = %d, want 20", got)
	}
}

// Disputed self-unlock: the held editor share carries earned = 0
// into the dispute_hold, and releasing it to the editor pays
// spendable coins only. A legacy hold recorded with self-paid
// earned (before the split zeroed it) is stripped at release too.
func TestDisputedSelfUnlockReleaseNotEarned(t *testing.T) {
	ctx := context.Background()
	author, editor := newUser(t), newUser(t)
	novelID, chapterID := lockedChapter(t, author, 100)
	contractID := editorShareContract(t, author, editor, novelID, "disputed")

	purchaseCoins(t, editor, 100)
	if _, err := coins.UnlockChapterWithEntitlement(ctx, testDB, editor, chapterID); err != nil {
		t.Fatalf("editor self-unlock (disputed): %v", err)
	}
	var holdEarned int64
	if err := testDB.QueryRowContext(ctx,
		`SELECT earned_amount FROM coin_ledger
		  WHERE kind = 'dispute_hold' AND ref_type = 'contract' AND ref_id = $1`,
		contractID).Scan(&holdEarned); err != nil {
		t.Fatalf("read dispute hold: %v", err)
	}
	if holdEarned != 0 {
		t.Fatalf("dispute hold earned = %d, want 0 (self-paid)", holdEarned)
	}

	tx, err := testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	released, total, err := coins.ReleaseDisputeHoldsTx(ctx, tx, contractID, "worker")
	if err != nil || released != 1 || total != 20 {
		t.Fatalf("release: released=%d total=%d err=%v", released, total, err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := ledgerBalance(t, editor); got != 20 {
		t.Fatalf("editor balance after release = %d, want 20", got)
	}
	if got := earnedBalance(t, editor); got != 0 {
		t.Fatalf("editor earned after release = %d, want 0", got)
	}

	// Legacy hold: earned was recorded at hold time, funded by the
	// editor's own unlock (reader in the idempotency key).
	author2, editor2 := newUser(t), newUser(t)
	novel2, chapter2 := lockedChapter(t, author2, 100)
	contract2 := editorShareContract(t, author2, editor2, novel2, "active")
	comp := coins.BucketDelta{Paid: 20, Earned: 20}
	tx, err = testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := coins.GrantCoinsTx(ctx, tx, coins.Grant{
		UserID: coins.PlatformUserID, Amount: 20, Kind: coins.KindDisputeHold,
		IdempotencyKey: "unlock-split:" + editor2 + ":" + chapter2 + ":editor",
		RefType:        "contract", RefID: contract2,
		Metadata: `{"held_for":"` + editor2 + `","role":"editor"}`,
		Bucket:   &comp,
	}); err != nil {
		t.Fatalf("legacy dispute hold: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	tx, err = testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	released, total, err = coins.ReleaseDisputeHoldsTx(ctx, tx, contract2, "worker")
	if err != nil || released != 1 || total != 20 {
		t.Fatalf("legacy release: released=%d total=%d err=%v", released, total, err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := ledgerBalance(t, editor2); got != 20 {
		t.Fatalf("editor2 balance after legacy release = %d, want 20", got)
	}
	if got := earnedBalance(t, editor2); got != 0 {
		t.Fatalf("editor2 earned after legacy release = %d, want 0 (self-paid)", got)
	}
}

// Self-funded escrow: releasing your own purchased-coin escrow to
// yourself credits spendable coins, never earned.
func TestSelfFundedEscrowReleaseNotEarned(t *testing.T) {
	ctx := context.Background()
	self := newUser(t)
	purchaseCoins(t, self, 1000)
	contractID := "00000000-0000-4000-8000-" + self[:12]
	tx, err := testDB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := coins.GrantCoinsTx(ctx, tx, coins.Grant{
		UserID: self, Amount: -1000, Kind: coins.KindEscrowHold,
		IdempotencyKey: "test-self-escrow-hold-" + self,
		RefType:        "contract", RefID: contractID,
	}); err != nil {
		t.Fatalf("escrow hold: %v", err)
	}
	if err := coins.EscrowReleaseTx(ctx, tx, coins.EscrowRelease{
		RefType: "contract", RefID: contractID, Gross: 1000,
		WorkerID: self, WorkerAmt: 700, FeeAmt: 300,
		WorkerKey: "test-self-escrow-release-" + self,
		FeeKey:    "test-self-escrow-fee-" + self,
	}); err != nil {
		t.Fatalf("escrow release: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := ledgerBalance(t, self); got != 700 {
		t.Fatalf("self balance = %d, want 700", got)
	}
	if got := earnedBalance(t, self); got != 0 {
		t.Fatalf("self earned from own escrow = %d, want 0", got)
	}
}
