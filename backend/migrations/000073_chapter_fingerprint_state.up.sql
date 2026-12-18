-- 000073_chapter_fingerprint_state — body hash per fingerprinted
-- chapter, so a body EDIT after the first fingerprint is detected
-- and re-fingerprinted (previously the plagiarism scan only
-- backfilled chapters with NO fingerprints, so editing a clean
-- published chapter into a copy was never re-checked).
--
-- chapter_fingerprints (000048) stores only sampled shingle hashes:
-- there is nowhere in that table to record WHICH body version the
-- shingles came from, and a chapter shorter than one shingle has
-- zero rows there at all. This state table records the normalized
-- body hash (SHA-256 hex, same lowercase/whitespace normalization
-- as the shingles) plus when it was fingerprinted, one row per
-- chapter, including short chapters.
--
-- No backfill: the body version behind existing shingles is
-- unknown, so chapters without a state row are re-fingerprinted
-- once by the next scan/publish hook and then tracked. Detection
-- stays flag + evidence for staff, never an auto-ban.

CREATE TABLE IF NOT EXISTS chapter_fingerprint_state (
  chapter_id UUID PRIMARY KEY REFERENCES chapters(id) ON DELETE CASCADE,
  body_hash TEXT NOT NULL CHECK (char_length(body_hash) = 64),
  fingerprinted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
