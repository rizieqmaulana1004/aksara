// frontend/lib/heroSlides.ts — Promo slides for the homepage hero carousel.
//
// The hero is Novelovia's promo space: featured novels, events, and platform
// promos rotate in one sliding banner. Novel slides are built from the
// live feed in HomeClient; promo slides are defined here so they are easy
// to add, reorder, or replace later (e.g. when an admin panel manages
// them, this config becomes the fallback/default set).
//
// To add a promo: append an entry below. Text is bilingual (id/en);
// keep the flat ice-blue/graphite design — no gradients, no stock imagery.

export interface PromoSlide {
  kind: "promo";
  /** Stable id, also used as React key. */
  id: string;
  kicker: { id: string; en: string };
  title: { id: string; en: string };
  body: { id: string; en: string };
  ctaLabel: { id: string; en: string };
  ctaHref: string;
  secondaryLabel?: { id: string; en: string };
  secondaryHref?: string;
  /** Big flat glyph shown as decoration on the panel. */
  glyph: string;
  /** Admin slide kind: event / novel / banner / marketplace / custom. */
  slideKind?: string;
  /** Uploaded banner image (absolute URL), when the admin set one. */
  imageUrl?: string | null;
  /** Recommended novel joined by the API for kind='novel' slides. */
  novel?: {
    slug: string;
    title: string;
    author: string;
    genre: string;
    synopsis: string;
    coverUrl: string | null;
  } | null;
}

export const PROMO_SLIDES: PromoSlide[] = [
  {
    kind: "promo",
    id: "event-lomba-menulis",
    kicker: { id: "Event", en: "Event" },
    title: {
      id: "Lomba Menulis Novelovia",
      en: "The Novelovia Writing Contest",
    },
    body: {
      id: "Kirim novel berserimu. Pemenang menerima koin dan berpeluang diterjemahkan. Bab pertama gratis untuk semua peserta.",
      en: "Submit your serial novel. Winners receive coins and may be translated. The first chapter is free for every entrant.",
    },
    ctaLabel: { id: "Ikut Lomba", en: "Enter the Contest" },
    ctaHref: "/register",
    secondaryLabel: { id: "Jelajahi Novel", en: "Explore Novels" },
    secondaryHref: "/#popular",
    glyph: "✎",
  },
  {
    kind: "promo",
    id: "marketplace-global",
    kicker: { id: "Pasar Kerja", en: "Marketplace" },
    title: {
      id: "Terjemahkan Novelmu",
      en: "Get Your Novel Translated",
    },
    body: {
      id: "Rekrut penerjemah dan editor di Novelovia: bayar per 1.000 kata, bagi hasil, atau lelang. Dana ditahan (escrow) sampai pekerjaan diterima; biaya platform 30%.",
      en: "Hire translators and editors on Novelovia: pay per 1,000 words, share revenue, or run an auction. Funds are held in escrow until the work is accepted; the platform fee is 30%.",
    },
    ctaLabel: { id: "Buka Pasar Kerja", en: "Open the Marketplace" },
    ctaHref: "/marketplace",
    secondaryLabel: { id: "Pasang Lowongan", en: "Post a Job" },
    secondaryHref: "/marketplace/new",
    glyph: "◎",
  },
];
