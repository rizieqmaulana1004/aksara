"use client";

// Shared Creator Studio UI pieces: page header, empty/loading states,
// tag picker (collapsible facet sections, no chip soup), novel form
// fields, chapter editor form, capability activation, error mapping.
// Style: white + ice blue light, graphite + ice blue dark, flat.

import { useState, type FormEvent, type ReactNode } from "react";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { MARKET_LANGUAGES } from "@/lib/marketplace";
import {
  activateCapability,
  uploadCover,
  STUDIO_GENRES,
  type MyCapability,
  type NovelStatus,
  type StudioCapability,
} from "@/lib/studio";
import { tagLabel, type TagFacet } from "@/lib/tags";
import { CoverUpload } from "./CoverUpload";
import { PublishDialog } from "./PublishDialog";
import {
  ErrorBox,
  StatusBadge,
  errorCode,
  inputClass,
  labelClass,
  languageName,
  marketplaceErrorMessage,
  primaryButtonClass,
  secondaryButtonClass,
} from "./MarketplaceUi";

export { inputClass, labelClass, primaryButtonClass, secondaryButtonClass };

// ---------------------------------------------------------------------------
// Labels & formatting
// ---------------------------------------------------------------------------

export function studioGenreLabel(t: Dict, genre: string): string {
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
      return genre;
  }
}

export function novelStatusLabel(t: Dict, status: NovelStatus): string {
  switch (status) {
    case "completed":
      return t.completed;
    case "hiatus":
      return t.statusHiatus;
    default:
      return t.ongoing;
  }
}

export function NovelStatusBadge({ status }: { status: NovelStatus }) {
  const { t } = useI18n();
  return (
    <StatusBadge
      label={novelStatusLabel(t, status)}
      tone={status === "ongoing" ? "green" : status === "completed" ? "navy" : "muted"}
    />
  );
}

/** Curated country-of-origin options (ISO alpha-2); labels via Intl. */
export const STUDIO_COUNTRIES = [
  "ID", "MY", "SG", "TH", "PH", "VN", "JP", "KR", "CN", "IN",
  "US", "GB", "ES", "BR", "FR", "DE", "TR", "EG", "SA", "AU",
];

export function countryName(code: string, lang: UiLanguage): string {
  try {
    return (
      new Intl.DisplayNames([lang === "id" ? "id-ID" : "en-US"], {
        type: "region",
      }).of(code) ?? code
    );
  } catch {
    return code;
  }
}

export function formatDate(iso: string | null, lang: UiLanguage): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function countWords(body: string): number {
  const trimmed = body.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

const KIND_LABEL_KEY: Record<string, keyof Dict> = {
  checkin: "studioKindCheckin",
  read_reward: "studioKindReadReward",
  purchase: "studioKindPurchase",
  unlock_spend: "studioKindUnlockSpend",
  refund: "studioKindRefund",
  adjustment: "studioKindAdjustment",
  penalty: "studioKindPenalty",
  escrow_hold: "studioKindEscrowHold",
  escrow_release: "studioKindEscrowRelease",
  escrow_refund: "studioKindEscrowRefund",
  revenue_share: "studioKindRevenueShare",
  platform_fee: "studioKindPlatformFee",
  retainer: "studioKindRetainer",
};

/** Bilingual ledger-kind label; unknown kinds degrade to a readable form. */
export function kindLabel(t: Dict, kind: string): string {
  const key = KIND_LABEL_KEY[kind];
  if (key) return String(t[key]);
  return kind.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Localized message for a studio API failure (extends marketplace codes). */
export function studioErrorMessage(t: Dict, err: unknown): string {
  switch (errorCode(err)) {
    case "slug_taken":
      return t.studioErrSlugTaken;
    case "chapter_exists":
      return t.studioErrChapterExists;
    case "chapter_has_unlocks":
      return t.studioErrChapterHasUnlocks;
    case "already_applied":
    case "duplicate_application":
      return t.studioErrAlreadyApplied;
    case "invalid_body":
      return t.errValidation;
    default:
      return marketplaceErrorMessage(t, err);
  }
}

// ---------------------------------------------------------------------------
// Page scaffolding
// ---------------------------------------------------------------------------

export function StudioHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pt-8 sm:pt-10">
      <div className="min-w-0 max-w-2xl">
        <p className="aks-kicker">{t.studioTitle}</p>
        <h1 className="mt-1.5 font-display text-[30px] font-extrabold leading-tight tracking-tight text-navy dark:text-white sm:text-[36px]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-2 text-[15px] leading-relaxed text-ink/70 dark:text-white/70">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StudioSection({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="aks-card mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
              {subtitle}
            </p>
          )}
        </div>
        {actions}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-ice-deep/25 px-5 py-10 text-center dark:border-white/20">
      <p aria-hidden="true" className="font-display text-3xl text-navy/20 dark:text-white/20">
        ❦
      </p>
      <p className="mt-2 font-display text-lg font-bold text-navy dark:text-white">{title}</p>
      {hint && (
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink/65 dark:text-white/65">
          {hint}
        </p>
      )}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t.mpLoading} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="aks-skeleton h-40" />
      ))}
    </div>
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

export function facetLabel(t: Dict, facet: string): string {
  const key = FACET_LABEL_KEY[facet];
  return key ? String(t[key]) : facet.replace(/_/g, " ");
}

// ---------------------------------------------------------------------------
// Tag picker: collapsible facet sections with checkbox rows (no chip soup)
// ---------------------------------------------------------------------------

export function TagPicker({
  facets,
  selected,
  onChange,
}: {
  facets: TagFacet[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const selectedSet = new Set(selected);

  function toggle(slug: string, checked: boolean) {
    onChange(
      checked ? [...selected, slug] : selected.filter((s) => s !== slug),
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={labelClass}>{t.studioTagsTitle}</span>
        <span className="text-sm font-bold text-ice-deep dark:text-ice-bright" aria-live="polite">
          {selected.length > 0
            ? t.studioTagsSelected.replace("{count}", String(selected.length))
            : t.studioTagsNone}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink/60 dark:text-white/60">{t.studioTagsHint}</p>
      <div className="mt-3 divide-y divide-ice-deep/10 rounded-2xl border border-ice-deep/15 dark:divide-white/10 dark:border-white/10">
        {facets.map((facet) => {
          const count = facet.tags.filter((tag) => selectedSet.has(tag.slug)).length;
          const isOpen = Boolean(open[facet.facet]);
          return (
            <div key={facet.facet}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen((prev) => ({ ...prev, [facet.facet]: !isOpen }))}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2 text-left transition hover:bg-ice-soft/60 dark:hover:bg-white/5"
              >
                <span className="text-sm font-bold text-navy dark:text-white">
                  {facetLabel(t, facet.facet)}
                </span>
                <span className="flex items-center gap-2 text-sm font-semibold text-ink/55 dark:text-white/55">
                  {count > 0 && (
                    <span className="rounded-full bg-ice px-2 py-0.5 text-xs font-extrabold text-navy-deeper">
                      {count}
                    </span>
                  )}
                  <span aria-hidden="true" className={`transition ${isOpen ? "rotate-180" : ""}`}>
                    ▾
                  </span>
                </span>
              </button>
              {isOpen && (
                <div className="grid gap-x-4 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3">
                  {facet.tags.map((tag) => (
                    <label
                      key={tag.slug}
                      className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink/85 dark:text-white/85"
                    >
                      <input
                        type="checkbox"
                        checked={selectedSet.has(tag.slug)}
                        onChange={(e) => toggle(tag.slug, e.target.checked)}
                        className="h-5 w-5 shrink-0 accent-ice-deep"
                      />
                      {tagLabel(tag, lang)}
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Novel form fields (create + manager metadata edit share this)
// ---------------------------------------------------------------------------

export interface NovelFormValue {
  title: string;
  synopsis: string;
  genre: string;
  language: string;
  country: string;
  status: NovelStatus;
  coverUrl: string;
  tags: string[];
}

export function NovelFormFields({
  value,
  onChange,
  facets,
  showCover = true,
  idPrefix,
}: {
  value: NovelFormValue;
  onChange: (patch: Partial<NovelFormValue>) => void;
  facets: TagFacet[];
  showCover?: boolean;
  idPrefix: string;
}) {
  const { t, lang } = useI18n();
  const countries = STUDIO_COUNTRIES.includes(value.country)
    ? STUDIO_COUNTRIES
    : [value.country, ...STUDIO_COUNTRIES];
  const languages = (MARKET_LANGUAGES as readonly string[]).includes(value.language)
    ? MARKET_LANGUAGES
    : [value.language, ...MARKET_LANGUAGES];

  return (
    <div className="grid gap-5">
      <div>
        <label className={labelClass} htmlFor={`${idPrefix}-title`}>
          {t.studioNovelTitle}
        </label>
        <input
          id={`${idPrefix}-title`}
          className={inputClass}
          value={value.title}
          maxLength={200}
          placeholder={t.studioNovelTitlePlaceholder}
          onChange={(e) => onChange({ title: e.target.value })}
        />
      </div>
      <div>
        <label className={labelClass} htmlFor={`${idPrefix}-synopsis`}>
          {t.synopsis}
        </label>
        <textarea
          id={`${idPrefix}-synopsis`}
          className={`${inputClass} min-h-[120px] resize-y leading-relaxed`}
          value={value.synopsis}
          maxLength={5000}
          placeholder={t.studioSynopsisPlaceholder}
          onChange={(e) => onChange({ synopsis: e.target.value })}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-genre`}>
            {t.studioGenre}
          </label>
          <select
            id={`${idPrefix}-genre`}
            className={inputClass}
            value={value.genre}
            onChange={(e) => onChange({ genre: e.target.value })}
          >
            {STUDIO_GENRES.map((genre) => (
              <option key={genre} value={genre}>
                {studioGenreLabel(t, genre)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-language`}>
            {t.novelLanguage}
          </label>
          <select
            id={`${idPrefix}-language`}
            className={inputClass}
            value={value.language}
            onChange={(e) => onChange({ language: e.target.value })}
          >
            {languages.map((code) => (
              <option key={code} value={code}>
                {languageName(code, lang)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-country`}>
            {t.countryLabel}
          </label>
          <select
            id={`${idPrefix}-country`}
            className={inputClass}
            value={value.country}
            onChange={(e) => onChange({ country: e.target.value })}
          >
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryName(code, lang)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-status`}>
            {t.statusLabel}
          </label>
          <select
            id={`${idPrefix}-status`}
            className={inputClass}
            value={value.status}
            onChange={(e) => onChange({ status: e.target.value as NovelStatus })}
          >
            <option value="ongoing">{t.ongoing}</option>
            <option value="completed">{t.completed}</option>
            <option value="hiatus">{t.statusHiatus}</option>
          </select>
        </div>
      </div>
      {showCover && (
        <div>
          <span className={labelClass}>
            {t.studioCoverUpload}{" "}
            <span className="font-semibold text-ink/50 dark:text-white/50">
              ({t.mpOptional})
            </span>
          </span>
          <CoverUpload
            currentUrl={value.coverUrl || null}
            onUpload={async (file) => {
              const path = await uploadCover(file);
              onChange({ coverUrl: path });
              return path;
            }}
            onRemove={
              value.coverUrl
                ? async () => onChange({ coverUrl: "" })
                : undefined
            }
            noCoverHref="/studio/illustrator"
          />
        </div>
      )}
      <TagPicker
        facets={facets}
        selected={value.tags}
        onChange={(tags) => onChange({ tags })}
      />
    </div>
  );
}

/** Client-side novel form validation; returns a localized message or null. */
export function validateNovelForm(t: Dict, value: NovelFormValue): string | null {
  if (!value.title.trim() || value.title.trim().length > 200) return t.studioErrTitle;
  const cover = value.coverUrl.trim();
  if (
    cover &&
    !/^https?:\/\/\S+$/.test(cover) &&
    !/^\/uploads\/covers\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(cover)
  ) {
    return t.studioErrCoverUrl;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Chapter editor form (manager create/edit + editor contract editing)
// ---------------------------------------------------------------------------

export interface ChapterFormValue {
  number: number;
  title: string;
  body: string;
  isLocked: boolean;
  isPublished: boolean;
  unlockCostCoins: number;
}

export function ChapterEditorForm({
  initial,
  mode,
  submitLabel,
  onSubmit,
  onCancel,
  idPrefix,
}: {
  initial: ChapterFormValue;
  /** create: number editable, no price; edit: owner controls; editor: title/body only. */
  mode: "create" | "edit" | "editor";
  submitLabel: string;
  onSubmit: (value: ChapterFormValue) => Promise<void>;
  onCancel?: () => void;
  idPrefix: string;
}) {
  const { t, lang } = useI18n();
  const [value, setValue] = useState<ChapterFormValue>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPublish, setShowPublish] = useState(false);
  const words = countWords(value.body);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === "create" && (!Number.isInteger(value.number) || value.number < 1)) {
      setError(t.studioErrChapterNumber);
      return;
    }
    if (!value.title.trim() || !value.body.trim()) {
      setError(t.studioErrChapterFields);
      return;
    }
    if (
      mode !== "editor" &&
      value.isLocked &&
      (!Number.isInteger(value.unlockCostCoins) ||
        value.unlockCostCoins < 1 ||
        value.unlockCostCoins > 1000)
    ) {
      setError(t.pubPriceError);
      return;
    }
    // Publishing a not-yet-published chapter goes through the
    // explicit free/locked + author-price dialog first.
    if (mode !== "editor" && value.isPublished && !initial.isPublished) {
      setShowPublish(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  const toggleRow =
    "flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 py-2 dark:border-white/10";

  return (
    <form onSubmit={handleSubmit} className="grid gap-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-number`}>
            {t.ctChapterNumber}
          </label>
          <input
            id={`${idPrefix}-number`}
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            className={inputClass}
            value={value.number}
            disabled={mode !== "create"}
            onChange={(e) => setValue((v) => ({ ...v, number: Number(e.target.value) }))}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-title`}>
            {t.ctChapterTitle}
          </label>
          <input
            id={`${idPrefix}-title`}
            className={inputClass}
            value={value.title}
            maxLength={200}
            onChange={(e) => setValue((v) => ({ ...v, title: e.target.value }))}
          />
        </div>
      </div>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label className={labelClass} htmlFor={`${idPrefix}-body`}>
            {t.studioChapterBody}
          </label>
          <span className="text-sm font-semibold text-ink/55 dark:text-white/55" aria-live="polite">
            {new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US").format(words)} {t.words}
          </span>
        </div>
        <textarea
          id={`${idPrefix}-body`}
          className={`${inputClass} min-h-[280px] resize-y font-reader text-[17px] leading-relaxed`}
          value={value.body}
          placeholder={t.studioBodyPlaceholder}
          onChange={(e) => setValue((v) => ({ ...v, body: e.target.value }))}
        />
      </div>
      {mode !== "editor" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={toggleRow}>
            <span className="text-sm font-bold text-navy dark:text-white">
              {t.studioPublishToggle}
            </span>
            <input
              type="checkbox"
              checked={value.isPublished}
              onChange={(e) => setValue((v) => ({ ...v, isPublished: e.target.checked }))}
              className="h-6 w-6 shrink-0 accent-ice-deep"
            />
          </label>
          <label className={toggleRow}>
            <span className="text-sm font-bold text-navy dark:text-white">
              {t.studioLockedToggle}
            </span>
            <input
              type="checkbox"
              checked={value.isLocked}
              onChange={(e) => setValue((v) => ({ ...v, isLocked: e.target.checked }))}
              className="h-6 w-6 shrink-0 accent-ice-deep"
            />
          </label>
          {value.isLocked && (
            <div className="sm:col-span-2 sm:max-w-xs">
              <label className={labelClass} htmlFor={`${idPrefix}-cost`}>
                {t.studioUnlockCost}
              </label>
              <input
                id={`${idPrefix}-cost`}
                type="number"
                min={1}
                max={1000}
                step={1}
                inputMode="numeric"
                className={inputClass}
                value={value.unlockCostCoins}
                onChange={(e) =>
                  setValue((v) => ({ ...v, unlockCostCoins: Number(e.target.value) }))
                }
              />
              <p className="mt-1 text-sm text-ink/60 dark:text-white/60">
                {t.studioUnlockCostHint}
              </p>
            </div>
          )}
        </div>
      )}
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? t.studioSaving : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={secondaryButtonClass}
          >
            {t.studioCancel}
          </button>
        )}
      </div>
      {showPublish && (
        <PublishDialog
          initialLocked={value.isLocked}
          initialPrice={value.unlockCostCoins}
          onCancel={() => setShowPublish(false)}
          onConfirm={(locked, price) => {
            setShowPublish(false);
            const next = { ...value, isLocked: locked, unlockCostCoins: price, isPublished: true };
            setValue(next);
            setBusy(true);
            setError(null);
            void onSubmit(next)
              .catch((err) => setError(studioErrorMessage(t, err)))
              .finally(() => setBusy(false));
          }}
        />
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Capability activation button (editor/translator; voice goes via profile)
// ---------------------------------------------------------------------------

export function ActivateCapabilityButton({
  capability,
  label,
  onActivated,
  className,
}: {
  capability: StudioCapability;
  label: string;
  onActivated: (capability: MyCapability) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activate() {
    setBusy(true);
    setError(null);
    try {
      onActivated(await activateCapability(capability));
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={activate}
        className={className ?? primaryButtonClass}
      >
        {busy ? t.studioActivating : label}
      </button>
      {error && (
        <span role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
          {error}
        </span>
      )}
    </span>
  );
}
