"use client";

// Clean classification filter bar (Maulana, 2026-12-13): ONE tidy row —
// Filter button (active-count badge) + sort select — with active filters
// as removable pills in a single neat line. All facet choices live inside
// an organized panel (popover on desktop, bottom sheet on mobile), never
// as chip soup on the page surface. State lives in URL query params.

import { useEffect, useRef, useState } from "react";
import type { NovelSort } from "@/lib/api";
import { genreLabel, useI18n, type Dict } from "@/lib/i18n";
import { GENRES, LANGUAGES, type Genre, type Language } from "@/lib/mock";
import { tagLabel, type TagFacet } from "@/lib/tags";

export interface BrowseFilters {
  /** Free-text search from the search card (?q=...). */
  q?: string;
  genre?: Genre;
  language?: Language;
  status?: "ongoing" | "completed" | "hiatus";
  country?: string;
  tags: string[];
  sort: NovelSort;
  /** Explicit "view all" browse mode (?browse=1): shows the results
      grid even with the default sort and no active filters. */
  browseAll?: boolean;
}

export const EMPTY_FILTERS: BrowseFilters = { tags: [], sort: "popular" };

export function activeFilterCount(f: BrowseFilters): number {
  return (
    (f.q ? 1 : 0) +
    (f.genre ? 1 : 0) +
    (f.language ? 1 : 0) +
    (f.status ? 1 : 0) +
    (f.country ? 1 : 0) +
    f.tags.length
  );
}

const FACET_LABEL_KEY: Record<string, keyof Dict> = {
  mc_type: "facetMcType",
  trope: "facetTrope",
  theme: "facetTheme",
  setting: "facetSetting",
  mood: "facetMood",
  ending: "facetEnding",
  pov: "facetPov",
  mc_power: "facetMcPower",
  target_reader: "facetTargetReader",
  age_rating: "facetAgeRating",
  update_frequency: "facetUpdateFrequency",
};

// Curated country-of-origin options (ISO alpha-2); labels via Intl.
const COUNTRIES = ["ID", "KR", "JP", "CN", "TH", "PH", "MY", "US", "GB"];

function countryName(code: string, lang: "id" | "en"): string {
  try {
    return new Intl.DisplayNames([lang === "id" ? "id" : "en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

const pillClass = (active: boolean) =>
  `inline-flex min-h-[44px] items-center rounded-md px-3.5 text-sm font-semibold transition active:scale-[0.97] ${
    active
      ? "bg-ice-calm font-bold text-white ring-1 ring-ice-calm dark:bg-ice-calmDark dark:ring-ice-calmDark"
      : "bg-white text-ink/80 ring-1 ring-ice-deep/20 hover:text-ice-deep hover:ring-ice/60 dark:bg-graphite-surface dark:text-white/80 dark:ring-white/20 dark:hover:text-ice-bright"
  }`;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/50 dark:text-white/50">
        {title}
      </legend>
      <div className="mt-2.5 flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

export function FilterBar({
  filters,
  facets,
  resultCount,
  resultCapped = false,
  onChange,
}: {
  filters: BrowseFilters;
  facets: TagFacet[];
  resultCount: number;
  /** True when the API page cap was hit, so the count is a floor. */
  resultCapped?: boolean;
  onChange: (next: BrowseFilters) => void;
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const count = activeFilterCount(filters);

  // Close panel on outside click / Escape (desktop popover + mobile sheet).
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const tagBySlug = new Map(facets.flatMap((f) => f.tags.map((tag) => [tag.slug, tag])));

  function toggleTag(slug: string) {
    const tags = filters.tags.includes(slug)
      ? filters.tags.filter((s) => s !== slug)
      : [...filters.tags, slug];
    onChange({ ...filters, tags });
  }

  const activePills: { key: string; label: string; clear: () => void }[] = [];
  if (filters.q) {
    activePills.push({
      key: "q",
      label: `\u201C${filters.q}\u201D`,
      clear: () => onChange({ ...filters, q: undefined }),
    });
  }
  if (filters.genre) {
    activePills.push({
      key: "genre",
      label: genreLabel(t, filters.genre),
      clear: () => onChange({ ...filters, genre: undefined }),
    });
  }
  if (filters.status) {
    activePills.push({
      key: "status",
      label:
        filters.status === "completed"
          ? t.completed
          : filters.status === "hiatus"
            ? t.statusHiatus
            : t.ongoing,
      clear: () => onChange({ ...filters, status: undefined }),
    });
  }
  if (filters.language) {
    activePills.push({
      key: "language",
      label: filters.language === "id" ? t.languageId : t.languageEn,
      clear: () => onChange({ ...filters, language: undefined }),
    });
  }
  if (filters.country) {
    activePills.push({
      key: "country",
      label: countryName(filters.country, lang),
      clear: () => onChange({ ...filters, country: undefined }),
    });
  }
  for (const slug of filters.tags) {
    const tag = tagBySlug.get(slug);
    activePills.push({
      key: `tag-${slug}`,
      label: tag ? tagLabel(tag, lang) : slug,
      clear: () => toggleTag(slug),
    });
  }

  const panel = (
    <div
      role="dialog"
      aria-label={t.filterTitle}
      className="aks-modal-panel fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15 sm:absolute sm:inset-x-0 sm:bottom-auto sm:top-[calc(100%+8px)] sm:max-h-[70dvh] sm:rounded-3xl sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-extrabold text-ink dark:text-white">
          {t.filterTitle}
        </h3>
        <div className="flex items-center gap-2">
          {count > 0 && (
            <button
              type="button"
              onClick={() => onChange({ ...EMPTY_FILTERS, sort: filters.sort })}
              className="inline-flex min-h-[44px] items-center rounded-md px-3 text-sm font-bold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
            >
              {t.filterClear}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.filterClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink/70 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        <Section title={t.genreFilterLabel}>
          <button
            type="button"
            aria-pressed={!filters.genre}
            onClick={() => onChange({ ...filters, genre: undefined })}
            className={pillClass(!filters.genre)}
          >
            {t.allGenres}
          </button>
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={filters.genre === g}
              onClick={() =>
                onChange({ ...filters, genre: filters.genre === g ? undefined : g })
              }
              className={pillClass(filters.genre === g)}
            >
              {genreLabel(t, g)}
            </button>
          ))}
        </Section>

        <Section title={t.statusLabel}>
          <button
            type="button"
            aria-pressed={!filters.status}
            onClick={() => onChange({ ...filters, status: undefined })}
            className={pillClass(!filters.status)}
          >
            {t.statusAll}
          </button>
          {(
            [
              ["ongoing", t.ongoing],
              ["completed", t.completed],
              ["hiatus", t.statusHiatus],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filters.status === value}
              onClick={() =>
                onChange({
                  ...filters,
                  status: filters.status === value ? undefined : value,
                })
              }
              className={pillClass(filters.status === value)}
            >
              {label}
            </button>
          ))}
        </Section>

        <Section title={t.novelLanguage}>
          <button
            type="button"
            aria-pressed={!filters.language}
            onClick={() => onChange({ ...filters, language: undefined })}
            className={pillClass(!filters.language)}
          >
            {t.allLanguages}
          </button>
          {LANGUAGES.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={filters.language === l}
              onClick={() =>
                onChange({ ...filters, language: filters.language === l ? undefined : l })
              }
              className={pillClass(filters.language === l)}
            >
              {l === "id" ? t.languageId : t.languageEn}
            </button>
          ))}
        </Section>

        <Section title={t.countryLabel}>
          <button
            type="button"
            aria-pressed={!filters.country}
            onClick={() => onChange({ ...filters, country: undefined })}
            className={pillClass(!filters.country)}
          >
            {t.countryAll}
          </button>
          {COUNTRIES.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={filters.country === code}
              onClick={() =>
                onChange({
                  ...filters,
                  country: filters.country === code ? undefined : code,
                })
              }
              className={pillClass(filters.country === code)}
            >
              {countryName(code, lang)}
            </button>
          ))}
        </Section>

        {facets.map((facet) => (
          <Section
            key={facet.facet}
            title={FACET_LABEL_KEY[facet.facet] ? String(t[FACET_LABEL_KEY[facet.facet]]) : facet.facet.replace(/_/g, " ")}
          >
            {facet.tags.map((tag) => (
              <button
                key={tag.slug}
                type="button"
                aria-pressed={filters.tags.includes(tag.slug)}
                onClick={() => toggleTag(tag.slug)}
                className={pillClass(filters.tags.includes(tag.slug))}
              >
                {tagLabel(tag, lang)}
              </button>
            ))}
          </Section>
        ))}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="relative">
      {/* One tidy bar: Filter button + result count + sort */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-md px-4 text-sm font-bold transition active:scale-[0.98] ${
            count > 0
              ? "bg-ice-calm text-white ring-1 ring-ice-calm dark:bg-ice-calmDark dark:ring-ice-calmDark"
              : "bg-white text-ink ring-1 ring-ice-deep/20 hover:text-ice-deep hover:ring-ice/60 dark:bg-graphite-surface dark:text-white dark:ring-white/20 dark:hover:text-ice-bright"
          }`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          {t.filter}
          {count > 0 && " "}
          {count > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-navy-deeper px-1 text-[11px] font-extrabold text-ice-bright">
              {count}
            </span>
          )}
        </button>

        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink/55 dark:text-white/55">
          {t.filterResults.replace(
            "{count}",
            resultCapped ? `${resultCount}+` : String(resultCount),
          )}
        </p>

        <label className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink/70 dark:text-white/70">
          <span className="hidden sm:inline">{t.sortLabel}</span>
          {/* Sort select dressed as the same pill as the filter chips:
              native select (a11y/keyboard intact), custom chevron. */}
          <span className="relative inline-flex">
            <select
              value={filters.sort}
              onChange={(e) =>
                onChange({ ...filters, sort: e.target.value as NovelSort })
              }
              aria-label={t.sortLabel}
              className="min-h-[44px] cursor-pointer appearance-none rounded-lg bg-white py-2 pl-4 pr-10 text-sm font-bold text-ink shadow-card ring-1 ring-ice-deep/20 outline-none transition hover:text-ice-deep hover:ring-ice/60 focus:ring-2 focus:ring-ice active:scale-[0.98] dark:bg-graphite-surface dark:text-white dark:ring-white/20 dark:hover:text-ice-bright [&>option]:bg-white [&>option]:text-ink dark:[&>option]:bg-graphite-surface dark:[&>option]:text-white"
            >
              <option value="popular">{t.sortPopular}</option>
              <option value="updated">{t.sortUpdated}</option>
              <option value="latest">{t.sortLatest}</option>
              <option value="rating">{t.sortRating}</option>
            </select>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ice-deep dark:text-ice-bright"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </label>
      </div>

      {/* Active filters: one neat removable-pill line, only when active */}
      {activePills.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {activePills.map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={pill.clear}
              aria-label={`${t.filterClear}: ${pill.label}`}
              className="aks-fade-in inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-full bg-ice-soft px-3 text-[13px] font-bold text-ice-deep ring-1 ring-ice/40 transition hover:bg-ice/25 active:scale-[0.97] dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/30"
            >
              <span className="min-w-0 truncate">{pill.label}</span>
              <span aria-hidden="true" className="shrink-0 text-base leading-none">×</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange({ ...EMPTY_FILTERS, sort: filters.sort })}
            className="inline-flex min-h-[44px] items-center rounded-md px-2.5 text-[13px] font-bold text-ink/60 underline-offset-2 transition hover:text-ice-deep hover:underline dark:text-white/60 dark:hover:text-ice-bright"
          >
            {t.filterClear}
          </button>
        </div>
      )}

      {open && (
        <>
          {/* Mobile backdrop for the bottom sheet */}
          <button
            type="button"
            aria-label={t.filterClose}
            onClick={() => setOpen(false)}
            className="aks-fade-in fixed inset-0 z-40 cursor-default bg-navy-deeper/55 dark:bg-black/65 sm:hidden"
          />
          {panel}
        </>
      )}
    </div>
  );
}
