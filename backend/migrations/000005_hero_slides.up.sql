-- 000005_hero_slides.up.sql — dynamic homepage hero slides + admin API.
--
-- Design notes:
--   * This table holds only ADMIN-MANAGED promo slides (events,
--     marketplace promos, custom announcements, and optionally pinned
--     novels). Ordinary novel slides stay feed-driven on the frontend:
--     the homepage interleaves top novels from the catalogue feed with
--     these promo slides, so novel slides never go stale in the DB.
--   * kind='novel' rows may reference a novel via novel_slug for future
--     pinning (an admin forcing one novel into the hero rotation). The
--     slug is stored as text, not a FK, so unpublishing/renaming a novel
--     can never break or cascade-delete a slide; the API validates the
--     slug format and requires it for kind='novel'.
--   * Every text field is bilingual (id/en) to match the platform's
--     international direction; the frontend picks by UI language.
--   * Scheduling: a slide is public only while is_active AND
--     starts_at <= now() < ends_at (NULL bound = unbounded). The CHECK
--     below makes an inverted window unrepresentable.
--   * hrefs are validated in the API (empty, internal path, or https://
--     only — never javascript:/http://protocol-relative); the DB only
--     bounds their length as a backstop.

CREATE TABLE hero_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('novel', 'event', 'marketplace', 'custom')),
  kicker_id TEXT NOT NULL DEFAULT '' CHECK (char_length(kicker_id) <= 80),
  kicker_en TEXT NOT NULL DEFAULT '' CHECK (char_length(kicker_en) <= 80),
  title_id TEXT NOT NULL CHECK (char_length(title_id) BETWEEN 1 AND 200),
  title_en TEXT NOT NULL CHECK (char_length(title_en) BETWEEN 1 AND 200),
  body_id TEXT NOT NULL DEFAULT '' CHECK (char_length(body_id) <= 1000),
  body_en TEXT NOT NULL DEFAULT '' CHECK (char_length(body_en) <= 1000),
  cta_label_id TEXT NOT NULL DEFAULT '' CHECK (char_length(cta_label_id) <= 80),
  cta_label_en TEXT NOT NULL DEFAULT '' CHECK (char_length(cta_label_en) <= 80),
  cta_href TEXT NOT NULL DEFAULT '' CHECK (char_length(cta_href) <= 500),
  secondary_label_id TEXT NOT NULL DEFAULT ''
    CHECK (char_length(secondary_label_id) <= 80),
  secondary_label_en TEXT NOT NULL DEFAULT ''
    CHECK (char_length(secondary_label_en) <= 80),
  secondary_href TEXT NOT NULL DEFAULT ''
    CHECK (char_length(secondary_href) <= 500),
  novel_slug TEXT CHECK (novel_slug IS NULL OR (
    char_length(novel_slug) <= 100
    AND novel_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')),
  glyph TEXT NOT NULL DEFAULT '' CHECK (char_length(glyph) <= 8),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  CHECK (kind <> 'novel' OR novel_slug IS NOT NULL)
);
CREATE INDEX idx_hero_slides_active_order ON hero_slides (is_active, sort_order);

-- Seed the two launch promos (created_by NULL = platform seed, no admin).
INSERT INTO hero_slides (
  kind, glyph, kicker_id, kicker_en, title_id, title_en,
  body_id, body_en, cta_label_id, cta_label_en, cta_href,
  secondary_label_id, secondary_label_en, secondary_href, sort_order
) VALUES
  ('event', '✎', 'Event', 'Event',
   'Lomba Menulis Novelovia', 'The Novelovia Writing Contest',
   'Tulis novel berserimu, menangkan koin dan kesempatan diterjemahkan untuk pembaca global. Bab pertama gratis untuk semua peserta.',
   'Write your serial novel, win coins and a chance to be translated for global readers. The first chapter is free for every entrant.',
   'Ikut Sekarang', 'Join Now', '/register',
   'Jelajahi Novel', 'Explore Novels', '/#popular', 10),
  ('marketplace', '◎', 'Marketplace', 'Marketplace',
   'Novelmu, Mendunia', 'Take Your Novel Global',
   'Cari penerjemah dan editor profesional langsung di Novelovia — bayar per 1.000 kata, bagi hasil, atau lelang. Semua diamankan escrow koin.',
   'Hire professional translators and editors right inside Novelovia — pay per 1,000 words, share revenue, or run an auction. All secured by coin escrow.',
   'Buka Marketplace', 'Open Marketplace', '/marketplace',
   'Pasang Lowongan', 'Post a Job', '/marketplace/new', 20);
