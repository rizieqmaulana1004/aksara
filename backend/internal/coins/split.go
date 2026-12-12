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
	Role    string // "writer" | "translator" | "editor" | "platform"
	Percent int
	Amount  int64
}

// ComputeSplit divides gross among translator/editor/platform percents
// (floored) and gives the writer the remainder, so shares always sum
// exactly to gross. Zero-amount shares are omitted (ledger CHECK
// amount <> 0). Callers must guarantee percents sum to <= 100.
func ComputeSplit(gross int64, writerID string, translator *SplitShare, editor *SplitShare) []SplitShare {
	platformAmt := gross * DefaultPlatformFeePercent / 100
	var translatorAmt, editorAmt int64
	if translator != nil {
		translatorAmt = gross * int64(translator.Percent) / 100
	}
	if editor != nil {
		editorAmt = gross * int64(editor.Percent) / 100
	}
	writerAmt := gross - platformAmt - translatorAmt - editorAmt
	shares := []SplitShare{}
	if writerAmt > 0 {
		shares = append(shares, SplitShare{
			UserID: writerID, Role: "writer",
			Percent: 100 - DefaultPlatformFeePercent -
				percentOf(translator) - percentOf(editor),
			Amount: writerAmt,
		})
	}
	if translator != nil && translatorAmt > 0 {
		s := *translator
		s.Amount = translatorAmt
		shares = append(shares, s)
	}
	if editor != nil && editorAmt > 0 {
		s := *editor
		s.Amount = editorAmt
		shares = append(shares, s)
	}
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
	contractFor := map[string]string{
		"translator": translatorContract,
		"editor":     editorContract,
	}
	for _, share := range ComputeSplit(gross, authorID, translator, editor) {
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
