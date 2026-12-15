"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Admin: homepage hero slides. List with active toggle, schedule, and
// move up/down ordering; create/edit form with bilingual (ID/EN) fields.
// All writes go through the admin API (role enforced server-side).

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AdminGuard, AdminShell, adminErrorMessage } from "@/components/AdminUi";
import {
  ErrorBox,
  StatusBadge,
  SuccessBox,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";
import {
  adminCreateHeroSlide,
  adminDeleteHeroSlide,
  adminListHeroSlides,
  adminMoveHeroSlide,
  adminUpdateHeroSlide,
  type AdminHeroSlide,
  type HeroSlideInput,
  type HeroSlideKind,
} from "@/lib/api";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";

interface SlideForm {
  kind: HeroSlideKind;
  kickerId: string;
  kickerEn: string;
  titleId: string;
  titleEn: string;
  bodyId: string;
  bodyEn: string;
  ctaLabelId: string;
  ctaLabelEn: string;
  ctaHref: string;
  secondaryLabelId: string;
  secondaryLabelEn: string;
  secondaryHref: string;
  novelSlug: string;
  glyph: string;
  sortOrder: string;
  isActive: boolean;
  startsAt: string; // datetime-local value, "" = none
  endsAt: string;
}

const EMPTY_FORM: SlideForm = {
  kind: "custom",
  kickerId: "",
  kickerEn: "",
  titleId: "",
  titleEn: "",
  bodyId: "",
  bodyEn: "",
  ctaLabelId: "",
  ctaLabelEn: "",
  ctaHref: "",
  secondaryLabelId: "",
  secondaryLabelEn: "",
  secondaryHref: "",
  novelSlug: "",
  glyph: "✦",
  sortOrder: "0",
  isActive: true,
  startsAt: "",
  endsAt: "",
};

/** ISO timestamp -> datetime-local value in the admin's local timezone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value -> ISO timestamp (null when blank/invalid). */
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function kindLabel(t: Dict, kind: HeroSlideKind): string {
  switch (kind) {
    case "event":
      return t.adminKindEvent;
    case "marketplace":
      return t.adminKindMarketplace;
    case "novel":
      return t.adminKindNovel;
    default:
      return t.adminKindCustom;
  }
}

function formatDateTime(iso: string, lang: UiLanguage): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function scheduleText(t: Dict, lang: UiLanguage, slide: AdminHeroSlide): string {
  if (!slide.startsAt && !slide.endsAt) return t.adminNoSchedule;
  if (slide.startsAt && slide.endsAt) {
    return `${formatDateTime(slide.startsAt, lang)} → ${formatDateTime(slide.endsAt, lang)}`;
  }
  if (slide.startsAt) return `${t.adminStartsAt}: ${formatDateTime(slide.startsAt, lang)}`;
  return `${t.adminEndsAt}: ${formatDateTime(slide.endsAt as string, lang)}`;
}

function sortSlides(slides: AdminHeroSlide[]): AdminHeroSlide[] {
  return [...slides].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
  );
}

function BilingualField({
  label,
  idValue,
  enValue,
  onId,
  onEn,
  textarea = false,
  required = false,
}: {
  label: string;
  idValue: string;
  enValue: string;
  onId: (v: string) => void;
  onEn: (v: string) => void;
  textarea?: boolean;
  required?: boolean;
}) {
  const render = (value: string, onChange: (v: string) => void, langLabel: string) => (
    <label className={labelClass}>
      {label} ({langLabel}){required ? " *" : ""}
      {textarea ? (
        <textarea
          className={`${inputClass} min-h-[96px]`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
        />
      ) : (
        <input
          className={inputClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {render(idValue, onId, "ID")}
      {render(enValue, onEn, "EN")}
    </div>
  );
}

function HeroAdmin() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const [slides, setSlides] = useState<AdminHeroSlide[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SlideForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setSlides(sortSlides(await adminListHeroSlides()));
    } catch (err) {
      setLoadError(adminErrorMessage(t, err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const setField = <K extends keyof SlideForm>(key: K, value: SlideForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function openForm(next: SlideForm, id: string | null) {
    setForm(next);
    setEditingId(id);
    setFormError(null);
    setNotice(null);
    setFormOpen(true);
    // Let the form render, then bring it into view (mobile especially).
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  function openCreate() {
    const nextOrder = slides.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;
    openForm({ ...EMPTY_FORM, sortOrder: String(nextOrder) }, null);
  }

  function openEdit(slide: AdminHeroSlide) {
    openForm(
      {
        kind: slide.kind,
        kickerId: slide.kickerId,
        kickerEn: slide.kickerEn,
        titleId: slide.titleId,
        titleEn: slide.titleEn,
        bodyId: slide.bodyId,
        bodyEn: slide.bodyEn,
        ctaLabelId: slide.ctaLabelId,
        ctaLabelEn: slide.ctaLabelEn,
        ctaHref: slide.ctaHref,
        secondaryLabelId: slide.secondaryLabelId,
        secondaryLabelEn: slide.secondaryLabelEn,
        secondaryHref: slide.secondaryHref,
        novelSlug: slide.novelSlug ?? "",
        glyph: slide.glyph,
        sortOrder: String(slide.sortOrder),
        isActive: slide.isActive,
        startsAt: toLocalInput(slide.startsAt),
        endsAt: toLocalInput(slide.endsAt),
      },
      slide.id,
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.titleId.trim() || !form.titleEn.trim()) {
      setFormError(t.adminTitleRequired);
      return;
    }
    const input: HeroSlideInput = {
      kind: form.kind,
      kickerId: form.kickerId.trim(),
      kickerEn: form.kickerEn.trim(),
      titleId: form.titleId.trim(),
      titleEn: form.titleEn.trim(),
      bodyId: form.bodyId.trim(),
      bodyEn: form.bodyEn.trim(),
      ctaLabelId: form.ctaLabelId.trim(),
      ctaLabelEn: form.ctaLabelEn.trim(),
      ctaHref: form.ctaHref.trim(),
      secondaryLabelId: form.secondaryLabelId.trim(),
      secondaryLabelEn: form.secondaryLabelEn.trim(),
      secondaryHref: form.secondaryHref.trim(),
      novelSlug: form.kind === "novel" ? form.novelSlug.trim() || null : null,
      glyph: form.glyph.trim(),
      sortOrder: Number.parseInt(form.sortOrder, 10) || 0,
      isActive: form.isActive,
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
    };
    setSaving(true);
    setFormError(null);
    try {
      const saved = editingId
        ? await adminUpdateHeroSlide(editingId, input)
        : await adminCreateHeroSlide(input);
      setSlides((prev) =>
        sortSlides([...prev.filter((s) => s.id !== saved.id), saved]),
      );
      setFormOpen(false);
      setEditingId(null);
      setNotice(t.adminSlideSaved);
    } catch (err) {
      setFormError(adminErrorMessage(t, err));
    } finally {
      setSaving(false);
    }
  }

  async function runRowAction(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setActionError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setBusyId(null);
    }
  }

  const toggleActive = (slide: AdminHeroSlide) =>
    runRowAction(slide.id, async () => {
      const updated = await adminUpdateHeroSlide(slide.id, { isActive: !slide.isActive });
      setSlides((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    });

  const move = (slide: AdminHeroSlide, direction: "up" | "down") =>
    runRowAction(slide.id, async () => {
      setSlides(await adminMoveHeroSlide(slide.id, direction));
    });

  const remove = async (slide: AdminHeroSlide) => {
    const title = slide.titleId || slide.titleEn;
    if (!(await confirm(t.adminConfirmDelete.replace("{title}", title), { destructive: true }))) return;
    void runRowAction(slide.id, async () => {
      await adminDeleteHeroSlide(slide.id);
      setSlides((prev) => prev.filter((s) => s.id !== slide.id));
      if (editingId === slide.id) {
        setFormOpen(false);
        setEditingId(null);
      }
      setNotice(t.adminSlideDeleted);
    });
  };

  return (
    <AdminShell active="hero" title={t.adminHeroTitle} subtitle={t.adminHeroSubtitle}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={openCreate} className={primaryButtonClass}>
          + {t.adminNewSlide}
        </button>
      </div>

      {notice && <SuccessBox message={notice} />}
      {actionError && <ErrorBox message={actionError} />}

      {formOpen && (
        <form
          ref={formRef}
          onSubmit={onSubmit}
          className="aks-card mt-6 scroll-mt-28 p-5 sm:p-6"
          aria-label={editingId ? t.adminEditSlide : t.adminCreateSlide}
        >
          <h2 className="font-display text-xl font-extrabold text-navy dark:text-white">
            {editingId ? t.adminEditSlide : t.adminCreateSlide}
          </h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className={labelClass}>
              {t.adminKind}
              <select
                className={inputClass}
                value={form.kind}
                onChange={(e) => setField("kind", e.target.value as HeroSlideKind)}
              >
                <option value="event">{t.adminKindEvent}</option>
                <option value="marketplace">{t.adminKindMarketplace}</option>
                <option value="custom">{t.adminKindCustom}</option>
                <option value="novel">{t.adminKindNovel}</option>
              </select>
            </label>
            <label className={labelClass}>
              {t.adminGlyph}
              <input
                className={inputClass}
                value={form.glyph}
                maxLength={8}
                onChange={(e) => setField("glyph", e.target.value)}
                placeholder="✦"
              />
            </label>
            <label className={labelClass}>
              {t.adminSortOrder}
              <input
                className={inputClass}
                type="number"
                step={1}
                value={form.sortOrder}
                onChange={(e) => setField("sortOrder", e.target.value)}
              />
            </label>
          </div>

          {form.kind === "novel" && (
            <div className="mt-4">
              <label className={labelClass}>
                {t.adminNovelSlug}
                <input
                  className={inputClass}
                  value={form.novelSlug}
                  onChange={(e) => setField("novelSlug", e.target.value)}
                  placeholder="senja-di-peron-tua"
                />
              </label>
              <p className="mt-1.5 text-sm font-medium text-ink/60 dark:text-white/60">
                {t.adminNovelSlugHint}
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-4">
            <BilingualField
              label={t.adminKicker}
              idValue={form.kickerId}
              enValue={form.kickerEn}
              onId={(v) => setField("kickerId", v)}
              onEn={(v) => setField("kickerEn", v)}
            />
            <BilingualField
              label={t.adminSlideTitle}
              idValue={form.titleId}
              enValue={form.titleEn}
              onId={(v) => setField("titleId", v)}
              onEn={(v) => setField("titleEn", v)}
              required
            />
            <BilingualField
              label={t.adminBody}
              idValue={form.bodyId}
              enValue={form.bodyEn}
              onId={(v) => setField("bodyId", v)}
              onEn={(v) => setField("bodyEn", v)}
              textarea
            />
            <BilingualField
              label={t.adminCtaLabel}
              idValue={form.ctaLabelId}
              enValue={form.ctaLabelEn}
              onId={(v) => setField("ctaLabelId", v)}
              onEn={(v) => setField("ctaLabelEn", v)}
            />
            <BilingualField
              label={t.adminSecondaryLabel}
              idValue={form.secondaryLabelId}
              enValue={form.secondaryLabelEn}
              onId={(v) => setField("secondaryLabelId", v)}
              onEn={(v) => setField("secondaryLabelEn", v)}
            />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {t.adminCtaHref}
              <input
                className={inputClass}
                value={form.ctaHref}
                onChange={(e) => setField("ctaHref", e.target.value)}
                placeholder="/marketplace"
              />
            </label>
            <label className={labelClass}>
              {t.adminSecondaryHref}
              <input
                className={inputClass}
                value={form.secondaryHref}
                onChange={(e) => setField("secondaryHref", e.target.value)}
                placeholder="/#popular"
              />
            </label>
            <label className={labelClass}>
              {t.adminStartsAt}
              <input
                className={inputClass}
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setField("startsAt", e.target.value)}
              />
            </label>
            <label className={labelClass}>
              {t.adminEndsAt}
              <input
                className={inputClass}
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setField("endsAt", e.target.value)}
              />
            </label>
          </div>

          <label className="mt-5 flex min-h-[44px] cursor-pointer items-center gap-2.5 font-bold text-navy dark:text-white">
            <input
              type="checkbox"
              className="h-5 w-5 accent-ice"
              checked={form.isActive}
              onChange={(e) => setField("isActive", e.target.checked)}
            />
            {t.adminActive}
          </label>

          {formError && <ErrorBox message={formError} />}

          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? t.submitting : t.adminSaveSlide}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className={`${secondaryButtonClass} min-h-[44px]`}
            >
              {t.adminCancel}
            </button>
          </div>
        </form>
      )}

      {loading && (
        <div className="mt-6 flex flex-col gap-4" aria-busy="true">
          <div className="aks-skeleton h-28" />
          <div className="aks-skeleton h-28" />
          <div className="aks-skeleton h-28" />
        </div>
      )}

      {!loading && loadError && (
        <>
          <ErrorBox message={`${t.adminSlidesLoadError} ${loadError}`} onRetry={() => void load()} />
        </>
      )}

      {!loading && !loadError && slides.length === 0 && (
        <div className="aks-card mt-6 px-6 py-14 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ✦
          </p>
          <p className="mx-auto mt-3 max-w-md font-semibold text-ink/60 dark:text-white/60">
            {t.adminSlidesEmpty}
          </p>
        </div>
      )}

      {!loading && slides.length > 0 && (
        <ul className="mt-6 flex flex-col gap-4">
          {slides.map((slide, index) => {
            const busy = busyId === slide.id;
            return (
              <li key={slide.id} className="aks-card p-5">
                <div className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-ice-soft font-display text-2xl font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright sm:flex"
                  >
                    {slide.glyph.trim() || "✦"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={kindLabel(t, slide.kind)}
                        tone={
                          slide.kind === "event"
                            ? "ice"
                            : slide.kind === "marketplace"
                              ? "green"
                              : slide.kind === "novel"
                                ? "muted"
                                : "navy"
                        }
                      />
                      <span className="text-xs font-extrabold uppercase tracking-wide text-ink/50 dark:text-white/50">
                        {t.adminSortOrder} {slide.sortOrder}
                      </span>
                      {slide.novelSlug && (
                        <span className="truncate text-xs font-bold text-ink/55 dark:text-white/55">
                          /novel/{slide.novelSlug}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 font-display text-lg font-extrabold leading-snug text-navy dark:text-white">
                      {slide.titleId || slide.titleEn}
                    </h3>
                    {slide.titleEn && slide.titleEn !== slide.titleId && (
                      <p className="truncate text-sm font-semibold text-ink/60 dark:text-white/60">
                        {slide.titleEn}
                      </p>
                    )}
                    <p className="mt-1.5 text-sm font-medium text-ink/65 dark:text-white/65">
                      <span className="font-bold">{t.adminSchedule}:</span>{" "}
                      {scheduleText(t, lang, slide)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ice-deep/10 pt-4 dark:border-white/10">
                  <button
                    type="button"
                    aria-pressed={slide.isActive}
                    disabled={busy}
                    onClick={() => void toggleActive(slide)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-3.5 text-sm font-extrabold transition active:scale-[0.97] disabled:opacity-60 ${
                      slide.isActive
                        ? "bg-ice-calm text-white"
                        : "bg-ink/10 text-ink/60 ring-1 ring-ink/15 dark:bg-white/10 dark:text-white/60 dark:ring-white/15"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${slide.isActive ? "bg-navy-deeper" : "bg-ink/40 dark:bg-white/40"}`}
                    />
                    {slide.isActive ? t.adminActive : t.adminInactive}
                  </button>

                  <span className="mx-1 hidden h-6 w-px bg-ice-deep/15 dark:bg-white/15 sm:block" aria-hidden="true" />

                  <button
                    type="button"
                    aria-label={t.adminMoveUp}
                    title={t.adminMoveUp}
                    disabled={busy || index === 0}
                    onClick={() => void move(slide, "up")}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full font-extrabold text-ice-deep ring-1 ring-ice-deep/25 transition hover:bg-ice-soft active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-white/10"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={t.adminMoveDown}
                    title={t.adminMoveDown}
                    disabled={busy || index === slides.length - 1}
                    onClick={() => void move(slide, "down")}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full font-extrabold text-ice-deep ring-1 ring-ice-deep/25 transition hover:bg-ice-soft active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-white/10"
                  >
                    ↓
                  </button>

                  <span className="flex-1" />

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEdit(slide)}
                    className="inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/25 transition hover:bg-ice-soft active:scale-[0.97] disabled:opacity-60 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-white/10"
                  >
                    {t.adminEdit}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(slide)}
                    className="inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-extrabold text-red-700 ring-1 ring-red-600/30 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-60 dark:text-red-300 dark:ring-red-400/30 dark:hover:bg-red-500/10"
                  >
                    {t.adminDelete}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AdminShell>
  );
}

export default function AdminHeroPage() {
  return (
    <AdminGuard>
      <HeroAdmin />
    </AdminGuard>
  );
}
