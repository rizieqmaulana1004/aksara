-- 000073 down: dropping the state table only loses body-hash
-- tracking; chapter_fingerprints shingles stay. Without this
-- table the scan falls back to "no fingerprints yet" backfill
-- behaviour in older code, so roll code back together with it.
DROP TABLE IF EXISTS chapter_fingerprint_state;
