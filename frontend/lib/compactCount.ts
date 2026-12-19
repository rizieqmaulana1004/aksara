// Compact count for tight surfaces (phone top-bar coin pill):
// 1136 -> "1,1 rb" (id) / "1.1K" (en), so a large balance can
// never push the profile icon off a phone screen. Small counts
// stay exact. Full numbers remain in aria-label/title and on
// wider screens via formatCount in lib/i18n.

import type { UiLanguage } from "./dictionaries";

export function formatCompactCount(n: number, lang: UiLanguage): string {
  const safe = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
    notation: Math.abs(safe) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(safe);
}
