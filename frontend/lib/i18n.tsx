"use client";

// UI language (EN/ID) — separate from the novel-language filter.
// Default: the device's own language (Maulana, 2026-12-17); a
// manual choice persists in localStorage + a cookie; the server
// layout reads the cookie and passes initialLang so the first
// paint (tab title, aria labels, loading copy, language names)
// is already in the saved language — no ID -> EN flip on mount.
// Dictionaries live in lib/dictionaries.ts (server-readable).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { detectLanguageFromList } from "./deviceLanguage";
import { readPrefCookie, writePrefCookie } from "./prefCookie";
import type { Genre } from "./mock";
import {
  dictionaries,
  uiLanguages,
  type Dict,
  type UiLanguage,
  type UiLanguageOption,
} from "./dictionaries";

export { dictionaries, uiLanguages };
export type { Dict, UiLanguage, UiLanguageOption };

const STORAGE_KEY = "novelovia_ui_language";
const LEGACY_STORAGE_KEY = "aksara_ui_language"; // pre-rebrand fallback

export function genreLabel(t: Dict, genre: Genre): string {
  switch (genre) {
    case "romance":
      return t.genreRomance;
    case "mystery":
      return t.genreMystery;
    case "historical":
      return t.genreHistorical;
    case "contemporary":
      return t.genreContemporary;
    case "fantasy":
      return t.genreFantasy;
    case "science-fiction":
      return t.genreScienceFiction;
    case "thriller":
      return t.genreThriller;
    case "horror":
      return t.genreHorror;
    case "comedy":
      return t.genreComedy;
    case "drama":
      return t.genreDrama;
    default:
      // Admin-added genre without a dictionary entry: prettify the
      // slug. Surfaces with taxonomy data prefer the DB label.
      return genre
        .split("-")
        .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
        .join(" ");
  }
}

/** Novel status label — hiatus must never render as "ongoing". */
export function novelStatusLabel(
  t: Dict,
  status: "ongoing" | "completed" | "hiatus",
): string {
  switch (status) {
    case "completed":
      return t.completed;
    case "hiatus":
      return t.statusHiatus;
    default:
      return t.ongoing;
  }
}

interface I18nContextValue {
  lang: UiLanguage;
  t: Dict;
  setLang: (lang: UiLanguage) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "id",
  t: dictionaries.id,
  setLang: () => undefined,
});

/** Cookie the server layout reads for the initial language. */
export const LANG_COOKIE = STORAGE_KEY;

export function I18nProvider({
  children,
  initialLang = "id",
}: {
  children: ReactNode;
  /** Language from the cookie, resolved by the server layout. */
  initialLang?: UiLanguage;
}) {
  const [lang, setLangState] = useState<UiLanguage>(initialLang);

  useEffect(() => {
    try {
      // Domain-wide cookie wins over per-origin localStorage: a
      // manual pick on root must beat a stale pick on studio.
      const cookieLang = readPrefCookie(STORAGE_KEY);
      const stored =
        cookieLang === "en" || cookieLang === "id"
          ? cookieLang
          : (window.localStorage.getItem(STORAGE_KEY) ??
            window.localStorage.getItem(LEGACY_STORAGE_KEY));
      if (stored !== "en" && stored !== "id") {
        // No manual choice yet: default to this device's language.
        // Not persisted — only an explicit pick is saved, so the
        // default keeps following the device.
        const detected = detectLanguageFromList(
          window.navigator.languages?.length
            ? window.navigator.languages
            : [window.navigator.language],
        );
        if (detected !== initialLang) setLangState(detected);
        document.documentElement.lang = detected;
      } else {
        // Legacy visitors may have localStorage but no cookie yet:
        // adopt it once and persist the cookie so the next server
        // render starts in the right language.
        if (stored !== initialLang) setLangState(stored);
        writePrefCookie(STORAGE_KEY, stored);
        document.documentElement.lang = stored;
      }
    } catch {
      // storage unavailable — keep the server-provided language
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLang = useCallback((next: UiLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      writePrefCookie(STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // ignore persistence failures
    }
  }, []);

  return (
    <I18nContext.Provider value={{ lang, t: dictionaries[lang], setLang }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/** "12 mnt lalu" / "12 min ago" style relative time. */
export function relativeTime(iso: string | null, lang: UiLanguage): string {
  if (!iso) return "";
  const diffMs = Date.now() - +new Date(iso);
  if (!Number.isFinite(diffMs)) return "";
  const minutes = Math.max(0, Math.round(diffMs / 60000));
  if (minutes < 1) return lang === "id" ? "baru saja" : "just now";
  if (minutes < 60) return lang === "id" ? `${minutes} mnt lalu` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return lang === "id" ? `${hours} jam lalu` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return lang === "id" ? `${days} hari lalu` : `${days} days ago`;
  // Older than a month: a real date reads better than "182 hari lalu".
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatCount(n: number, lang: UiLanguage): string {
  // Never render NaN/Infinity from a missing count field.
  const safe = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
    notation: Math.abs(safe) >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(safe);
}

/** Decimal with locale separator: "4,6" (id) / "4.6" (en). Ratings use this. */
export function formatDecimal(
  value: number,
  lang: UiLanguage,
  fractionDigits = 1,
): string {
  return new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/**
 * Word-count + read-time metadata, always " · "-separated with spaces:
 * "0 kata · ±1 mnt" (id) / "0 words · ±1 min" (en). ~200 wpm, min 1.
 */
export function wordReadMeta(words: number, lang: UiLanguage): string {
  const count = Math.max(0, Math.round(words || 0));
  const minutes = Math.max(1, Math.round(count / 200));
  return lang === "id"
    ? `${formatCount(count, lang)} kata · ±${formatCount(minutes, lang)} mnt`
    : `${formatCount(count, lang)} words · ±${formatCount(minutes, lang)} min`;
}
