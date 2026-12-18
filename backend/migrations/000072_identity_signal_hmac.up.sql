-- 000072_identity_signal_hmac — rotate weak identity-signal hashes.
--
-- Identity signals (payout_destination, payment_account,
-- email_alias, pen_name) were stored as unkeyed SHA-256 with a
-- public prefix, and a 12-char prefix was exposed in the staff
-- console. Account numbers are low-entropy: with method + last4
-- (both staff-visible) an employee could brute-force the full
-- destination offline against that prefix.
--
-- The code now stores these kinds as keyed HMAC-SHA-256 and
-- exposes no hash prefix for them. Old rows cannot be converted
-- in SQL (the HMAC key lives in server config, never in the DB,
-- and the raw values are deliberately not stored), so they are
-- deleted. Nothing else references these rows: they are
-- anti-abuse clustering signals only, never money/ledger data.
-- They re-accumulate under the HMAC on the next record —
-- email_alias/pen_name on the next authenticated request,
-- payout_destination on the next destination save / payout
-- request. Until then, shared-identity clustering for a user
-- simply has no signal to match (flag-only, never auto-ban, so
-- the gap fails safe).
--
-- Idempotent: re-running deletes zero rows once rotated (new
-- HMAC rows written after this migration would also match the
-- DELETE, so only re-run before the new code records signals —
-- the migration runner applies each version once).
DELETE FROM user_signals
 WHERE signal_type IN ('payout_destination', 'payment_account',
                       'email_alias', 'pen_name');
