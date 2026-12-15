package app

// Purchased-chapter protection (backend area A).
//
// A chapter readers have paid to unlock (rows in chapter_unlocks) must
// not be pulled out from under them: unpublishing it, bulk-scheduling
// it into the future, changing its lock/price, or emptying its content
// would take away something already bought. Those changes are blocked
// with 409 chapter_has_unlocks (the same code deleteChapter already
// uses). A refund path (refund every unlocker price_paid_coins, claw
// back splits, then allow) is deliberately NOT implemented here: split
// clawback can drive author/worker balances negative, so it needs a
// product decision first. Until then, block.
//
// The chapter-mutation handlers live in files owned by other areas
// (editChapter in marketplace.go, bulkChapters/restoreChapterVersion/
// findReplace in studio_tools.go, deleteChapter in studio.go), so this
// file provides the guard for them to call inside their transaction,
// after locking the chapter row(s) FOR UPDATE (the unlock path takes
// the same lock, so guard-vs-unlock races serialise):
//
//	// editChapter (marketplace.go), before applying the UPDATE,
//	// when body unpublishes / reschedules into the future / changes
//	// is_locked or unlock_cost_coins / empties the body:
//	if err := guardPurchasedChapter(ctx, tx, chapterID); err != nil {
//	    if errors.Is(err, errChapterHasUnlocks) {
//	        writeError(w, http.StatusConflict, "chapter_has_unlocks")
//	        return
//	    }
//	    s.serverError(w, err); return
//	}
//
//	// bulkChapters (studio_tools.go), for action "draft" or
//	// "schedule" (both take a live chapter away from buyers):
//	if err := guardPurchasedChapters(ctx, tx, body.IDs); ... same mapping
//
//	// restoreChapterVersion / findReplace: guard when the restored /
//	// replaced body empties the chapter (chapterBodyEmptied below).
//
// Normal content edits (fixing typos, rewriting a paragraph) stay
// allowed: only removal/emptying and commercial-term changes block.

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"novelovia/backend/internal/config"
)

// errChapterHasUnlocks means the chapter has paying readers and the
// requested change is blocked (map to 409 chapter_has_unlocks).
var errChapterHasUnlocks = errors.New("chapter has unlocks")

// minChapterPublishWords is the word floor for publishing or
// scheduling a chapter (Maulana: minimum 700 words per
// chapter since 2026-12-16, lowered from 1,000;
// prolog/epilog included). Drafts may be shorter and
// chapters already live are never pulled back; the gate only runs
// on the transition into published/scheduled. A zero config value
// (handlers built without config.Load) still gets the default, so
// the rule cannot silently vanish.
func (s *server) minChapterPublishWords() int {
	if s.cfg.MinChapterWords > 0 {
		return s.cfg.MinChapterWords
	}
	return config.DefaultMinChapterWords
}

// chapterPublishWordsOK counts body words the same way word_count
// is stored and reports whether they clear the publish floor.
func chapterPublishWordsOK(body string, min int) (words int, ok bool) {
	words = countChapterWords(body)
	return words, words >= min
}

// writeChapterTooShort sends 400 chapter_too_short with the counts
// the editor needs to show "kurang N kata lagi" without guessing.
func writeChapterTooShort(w http.ResponseWriter, words, min int) {
	writeErrorFields(w, http.StatusBadRequest, "chapter_too_short",
		map[string]any{
			"word_count":    words,
			"min_words":     min,
			"missing_words": min - words,
		})
}

// guardPurchasedChapter returns errChapterHasUnlocks when the chapter
// has any chapter_unlocks rows. Call inside the mutation transaction
// with the chapter row locked FOR UPDATE.
func guardPurchasedChapter(ctx context.Context, tx pgx.Tx, chapterID string) error {
	var has bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM chapter_unlocks WHERE chapter_id = $1)`,
		chapterID).Scan(&has); err != nil {
		return err
	}
	if has {
		return errChapterHasUnlocks
	}
	return nil
}

// guardPurchasedChapters is guardPurchasedChapter for a bulk action:
// blocked when ANY of the chapters has paying readers (all-or-nothing,
// matching bulkChapters semantics).
func guardPurchasedChapters(ctx context.Context, tx pgx.Tx, chapterIDs []string) error {
	if len(chapterIDs) == 0 {
		return nil
	}
	var has bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM chapter_unlocks
		                 WHERE chapter_id = ANY($1::uuid[]))`,
		chapterIDs).Scan(&has); err != nil {
		return err
	}
	if has {
		return errChapterHasUnlocks
	}
	return nil
}

// chapterBodyEmptied reports whether replacing oldBody with newBody
// empties the chapter a reader paid for: the new body is blank, or it
// shrinks to under a tenth of the old length (bait-and-switch stub).
// Ordinary edits and rewrites of comparable length return false.
func chapterBodyEmptied(oldBody, newBody string) bool {
	oldTrimmed := strings.TrimSpace(oldBody)
	if oldTrimmed == "" {
		return false
	}
	newTrimmed := strings.TrimSpace(newBody)
	if newTrimmed == "" {
		return true
	}
	return utf8.RuneCountInString(newTrimmed)*10 < utf8.RuneCountInString(oldTrimmed)
}

// chapterScheduledNotLive reports whether a chapter is scheduled
// to go live in the future (is_published with a future
// scheduled_at). Such chapters passed the publish word floor when
// scheduled; every later body-rewriting path (version restore,
// find & replace, accepting editor suggestions) must re-check the
// floor or it becomes a bypass that shrinks a scheduled chapter
// below 700 words before go-live (Batch C). Already-live
// chapters stay grandfathered, matching editChapter.
func chapterScheduledNotLive(published bool, scheduledAt *time.Time, now time.Time) bool {
	return published && scheduledAt != nil && scheduledAt.After(now)
}

// scheduledChapterWordsOK is the gate for those paths: blocked
// only for a not-yet-live scheduled chapter whose new body falls
// under the publish floor.
func (s *server) scheduledChapterWordsOK(published bool, scheduledAt *time.Time, newBody string) (words, min int, ok bool) {
	min = s.minChapterPublishWords()
	words = countChapterWords(newBody)
	if !chapterScheduledNotLive(published, scheduledAt, time.Now()) {
		return words, min, true
	}
	return words, min, words >= min
}
