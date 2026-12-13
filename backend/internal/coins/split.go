package coins

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

// GrantCoinsTx is the exported transaction core: the caller owns tx and
// MUST roll back on error (see grantCoinsTx). Marketplace handlers use
// it so escrow/retainer ledger rows commit atomically with the contract
// state change that caused them.
func GrantCoinsTx(ctx context.Context, tx *sql.Tx, g Grant) (balanceAfter int64, granted bool, err error) {
	if err := validateGrant(g); err != nil {
		return 0, false, err
	}
	return grantCoinsTx(ctx, tx, g)
}

// SplitShare is one party's cut of a gross coin amount.
type SplitShare struct {
	UserID  string
	Role    string // "writer" | "translator" | "editor" | "original_author" | "platform"
	Percent int
	Amount  int64
}

// ComputeSplit divides gross among translator/editor/platform percents
// (floored) and gives the writer the remainder, so shares always sum
// exactly to gross. Zero-amount shares are omitted (ledger CHECK
// amount <> 0).
func ComputeSplit(gross int64, writerID string, translator *SplitShare, editor *SplitShare) []SplitShare {
	return computeSplit(gross, writerID, translator, editor, nil)
}

// ComputeSplitFanfic is ComputeSplit plus the original author's
// licensed fanfic share (Fase 3): original.Percent of gross goes to
// the original author, the fanfic writer keeps the remainder.
func ComputeSplitFanfic(gross int64, writerID string, translator, editor, original *SplitShare) []SplitShare {
	return computeSplit(gross, writerID, translator, editor, original)
}

func computeSplit(gross int64, writerID string, extras ...*SplitShare) []SplitShare {
	platformAmt := gross * DefaultPlatformFeePercent / 100
	// Non-writer, non-platform percents may not exceed the remaining
	// 90%: if translator+editor+original promises add up past it
	// (each was negotiated separately), scale them down
	// proportionally so the writer remainder never goes negative and
	// shares still sum exactly to gross.
	totalExtra := 0
	for _, e := range extras {
		totalExtra += percentOf(e)
	}
	scale := 1.0
	if max := 100 - DefaultPlatformFeePercent; totalExtra > max {
		scale = float64(max) / float64(totalExtra)
	}
	var extraShares []SplitShare
	var extraAmt int64
	extraPercent := 0
	for _, e := range extras {
		if e == nil {
			continue
		}
		pct := int(float64(e.Percent) * scale)
		amt := gross * int64(pct) / 100
		extraPercent += pct
		extraAmt += amt
		if amt > 0 {
			s := *e
			s.Percent = pct
			s.Amount = amt
			extraShares = append(extraShares, s)
		}
	}
	writerAmt := gross - platformAmt - extraAmt
	shares := []SplitShare{}
	if writerAmt > 0 {
		shares = append(shares, SplitShare{
			UserID:  writerID,
			Role:    "writer",
			Percent: 100 - DefaultPlatformFeePercent - extraPercent,
			Amount:  writerAmt,
		})
	}
	shares = append(shares, extraShares...)
	if platformAmt > 0 {
		shares = append(shares, SplitShare{
			UserID: PlatformUserID, Role: "platform",
			Percent: DefaultPlatformFeePercent, Amount: platformAmt,
		})
	}
	return shares
}

func percentOf(s *SplitShare) int {
	if s == nil {
		return 0
	}
	return s.Percent
}

// activeShareContract finds the revenue-share contract that earns from a
// novel unlock: the translator contract whose translated novel this is,
// or the editor contract responsible for this novel. Editor share
// continues while payment_failed (only edit permission pauses; the
// editor already did the work). Returns nil when there is none — which
// includes Fase 1 databases where the contracts table may not exist yet
// is NOT handled here: migration 000004 is required for Fase 2 unlocks.
func activeShareContract(ctx context.Context, tx *sql.Tx, query string, novelID string) (*SplitShare, string, error) {
	var workerID, contractID string
	var percent int
	err := tx.QueryRowContext(ctx, query, novelID).Scan(&workerID, &percent, &contractID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", nil
	}
	if err != nil {
		return nil, "", err
	}
	return &SplitShare{UserID: workerID, Percent: percent}, contractID, nil
}

// distributeUnlockSplit credits writer/translator/editor/platform for one
// paid chapter unlock, inside the unlock transaction. Idempotency keys
// are per reader+chapter+role, so a replayed unlock never pays twice
// (the caller also only calls this when the spend actually charged).
func distributeUnlockSplit(ctx context.Context, tx *sql.Tx, readerID, chapterID, novelID, authorID string, gross int64) error {
	translator, translatorContract, err := activeShareContract(ctx, tx,
		`SELECT worker_id::text, revenue_share_percent, id::text FROM contracts
		  WHERE translated_novel_id = $1 AND type = 'translation'
		    AND scheme = 'revenue_share' AND status = 'active'
		  ORDER BY created_at DESC LIMIT 1`, novelID)
	if err != nil {
		return err
	}
	if translator != nil {
		translator.Role = "translator"
	}
	editor, editorContract, err := activeShareContract(ctx, tx,
		`SELECT worker_id::text, revenue_share_percent, id::text FROM contracts
		  WHERE novel_id = $1 AND type = 'editor'
		    AND status IN ('active', 'payment_failed')
		  ORDER BY created_at DESC LIMIT 1`, novelID)
	if err != nil {
		return err
	}
	if editor != nil {
		editor.Role = "editor"
	}
	// Fase 3: a licensed fanfic novel pays the original author their
	// agreed snapshot percent of gross (fanfic_author_share_percent,
	// set when the offer was accepted — later license edits do not
	// rewrite it). Only accepted fanfics can publish, so this is the
	// only state that can earn.
	var original *SplitShare
	var originalID string
	var originalPercent sql.NullInt64
	err = tx.QueryRowContext(ctx,
		`SELECT o.author_id::text, n.fanfic_author_share_percent
		   FROM novels n
		   JOIN novels o ON o.id = n.fanfic_of_novel_id
		  WHERE n.id = $1 AND n.fanfic_status = 'accepted'`, novelID).
		Scan(&originalID, &originalPercent)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err == nil && originalPercent.Valid && originalPercent.Int64 > 0 {
		original = &SplitShare{
			UserID: originalID, Role: "original_author",
			Percent: int(originalPercent.Int64),
		}
	}
	contractFor := map[string]string{
		"translator": translatorContract,
		"editor":     editorContract,
	}
	for _, share := range ComputeSplitFanfic(gross, authorID, translator, editor, original) {
		kind := KindRevenueShare
		if share.Role == "platform" {
			kind = KindPlatformFee
		}
		meta, _ := json.Marshal(map[string]any{
			"gross": gross, "percent": share.Percent, "role": share.Role,
			"contract_id": contractFor[share.Role],
		})
		_, _, err := grantCoinsTx(ctx, tx, Grant{
			UserID:         share.UserID,
			Amount:         share.Amount,
			Kind:           kind,
			IdempotencyKey: fmt.Sprintf("unlock-split:%s:%s:%s", readerID, chapterID, share.Role),
			RefType:        "chapter",
			RefID:          chapterID,
			Metadata:       string(meta),
		})
		if err != nil {
			return err
		}
	}
	return nil
}
