"use client";

// Fanfic licensing UI (Fase 3, 2026-12-13): license settings for the
// original author (studio novel manager), the create-fanfic dialog
// (accept the listed split or counter-offer), and the negotiation
// inbox for both sides. No notification backend yet — the inbox and
// its pending badge are the surface.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { tagLabel, withCurrentGenre } from "@/lib/tags";
import { useGenreOptions } from "@/lib/useGenreOptions";
import type { Novel } from "@/lib/mock";
import {
  createFanfic,
  fetchFanficLicense,
  fetchMyFanficOffers,
  respondFanficOffer,
  saveFanficLicense,
  type FanficLicense,
  type FanficOffer,
} from "@/lib/studio";

function statusLabel(t: ReturnType<typeof useI18n>["t"], status: string): string {
  switch (status) {
    case "countered":
      return t.fanficStatusCountered;
    case "accepted":
      return t.fanficStatusAccepted;
    case "rejected":
      return t.fanficStatusRejected;
    default:
      return t.fanficStatusPending;
  }
}

// --- License settings (original author, studio novel manager) ---------------

export function FanficLicenseSection({ slug }: { slug: string }) {
  const { t, lang } = useI18n();
  const [license, setLicense] = useState<FanficLicense | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [share, setShare] = useState(20);
  const [terms, setTerms] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(false);
    fetchFanficLicense(slug)
      .then((lic) => {
        if (!alive) return;
        setLicense(lic);
        setEnabled(lic.enabled);
        setShare(lic.authorSharePercent);
        setTerms(lic.terms);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug, reloadKey]);

  if (loading && !license) {
    return (
      <section aria-label={t.fanficLicenseTitle} aria-busy="true" className="aks-card p-5 sm:p-6">
        <h2 className="aks-section-title">{t.fanficLicenseTitle}</h2>
        <div aria-hidden="true" className="mt-4 grid gap-3">
          <div className="aks-skeleton h-11" />
          <div className="aks-skeleton h-24" />
        </div>
        <p role="status" className="mt-3 text-sm font-semibold text-ink/60 dark:text-white/60">
          {t.mpLoading}
        </p>
      </section>
    );
  }

  if (loadError && !license) {
    return (
      <section aria-label={t.fanficLicenseTitle} className="aks-card p-5 sm:p-6">
        <h2 className="aks-section-title">{t.fanficLicenseTitle}</h2>
        <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200">
          <p>
            {lang === "id"
              ? "Pengaturan lisensi gagal dimuat. Pengaturanmu tidak berubah — coba muat ulang."
              : "License settings failed to load. Your settings are unchanged — please retry."}
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-red-800 px-4 text-sm font-bold text-white transition hover:bg-red-900"
          >
            {t.retry}
          </button>
        </div>
      </section>
    );
  }

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const lic = await saveFanficLicense(slug, {
        enabled,
        authorSharePercent: share,
        terms,
      });
      setLicense(lic);
      setMsg(t.fanficSaved);
    } catch {
      setErr(t.fanficError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t.fanficLicenseTitle} className="aks-card p-5 sm:p-6">
      <h2 className="aks-section-title">{t.fanficLicenseTitle}</h2>
      {license?.eligible && !license.enabled && (
        <div className="mt-4 rounded-2xl border border-ice/40 bg-ice-soft px-4 py-3 dark:bg-ice/15">
          <p className="font-display font-extrabold text-ice-deep dark:text-ice-bright">
            {t.fanficEligibleBanner.replace(
              "{count}",
              String(license.publishedChapters),
            )}
          </p>
          <p className="mt-1 text-sm font-semibold text-ink/70 dark:text-white/70">
            {t.fanficEligibleHint}
          </p>
        </div>
      )}
      {license && !license.eligible && (
        <p className="mt-3 text-sm font-semibold text-ink/60 dark:text-white/60">
          {t.fanficNotEligible
            .replace("{min}", String(license.minChapters))
            .replace("{count}", String(license.publishedChapters))}
        </p>
      )}
      <label className="mt-5 flex min-h-[44px] cursor-pointer items-center gap-3 font-bold">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!license?.eligible && !enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-5 w-5 accent-[#38bdf8]"
        />
        {t.fanficEnable}
      </label>
      <div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]">
        <label className="block">
          <span className="aks-label">{t.fanficShareLabel}</span>
          <input
            type="number"
            min={0}
            max={70}
            value={share}
            onChange={(e) => setShare(Number(e.target.value))}
            className="aks-input mt-1.5 w-full"
          />
        </label>
        <label className="block">
          <span className="aks-label">{t.fanficTermsLabel}</span>
          <input
            type="text"
            value={terms}
            maxLength={2000}
            placeholder={t.fanficTermsPlaceholder}
            onChange={(e) => setTerms(e.target.value)}
            className="aks-input mt-1.5 w-full"
          />
        </label>
      </div>
      <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">
        {t.fanficShareHint}
      </p>
      {msg && (
        <p role="status" className="mt-3 text-sm font-bold text-emerald-700 dark:text-emerald-300">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="mt-3 text-sm font-bold text-rose-600 dark:text-rose-300">
          {err}
        </p>
      )}
      <button
        type="button"
        onClick={() => void save()}
        disabled={busy || !license || share < 0 || share > 70}
        aria-busy={busy}
        className="aks-btn-primary mt-5 disabled:opacity-50"
      >
        {busy && (
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {busy ? t.studioSaving : t.fanficSave}
      </button>
    </section>
  );
}

// --- Create fanfic dialog (novel detail) -------------------------------------

export function CreateFanficButton({ novel }: { novel: Novel }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"accept" | "counter">("accept");
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [genre, setGenre] = useState<string>(novel.genre);
  const [percent, setPercent] = useState(10);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Admin-managed genres (GET /tags facet "genre"); fetched lazily
  // when the dialog opens, canonical list as fallback.
  const genreOptions = withCurrentGenre(useGenreOptions(open), genre);

  const listed = novel.fanficAuthorSharePercent ?? 20;

  if (!novel.fanficLicenseEnabled) return null;
  if (!user) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/novel/${novel.slug}`)}`} className="aks-btn-secondary">
        {t.fanficCreate}
      </Link>
    );
  }
  if (user.id === novel.author.id) return null;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await createFanfic(novel.slug, {
        title,
        genre,
        language: novel.language,
        country: novel.country,
        synopsis,
        tags: [],
        mode,
        proposedAuthorSharePercent: percent,
        message,
      });
      setDone(
        res.fanficStatus === "accepted"
          ? t.fanficCreatedAccepted
          : t.fanficCreatedPending,
      );
    } catch {
      setErr(t.fanficError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="aks-btn-secondary">
        {t.fanficCreate}
      </button>
      {open && (
        <div
          className="aks-drawer-backdrop fixed inset-0 z-50 flex items-end justify-center bg-navy-deeper/55 p-0 dark:bg-black/65 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t.fanficCreate}
          onClick={() => setOpen(false)}
        >
          <div
            className="aks-modal-panel max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-lift dark:bg-graphite sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl font-extrabold">
              {t.fanficCreate}
            </h2>
            <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
              {`${t.fanficOf} ${novel.title} · ${t.fanficListedRate.replace("{percent}", String(listed))}`}
            </p>
            {novel.fanficLicenseTerms && (
              <p className="mt-2 rounded-xl bg-ice-soft px-3 py-2 text-sm font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                {novel.fanficLicenseTerms}
              </p>
            )}
            {done ? (
              <>
                <p role="status" className="mt-5 font-bold text-emerald-700 dark:text-emerald-300">
                  {done}
                </p>
                <div className="mt-5 flex gap-2">
                  <Link href="/studio" className="aks-btn-primary">
                    Studio
                  </Link>
                  <button type="button" onClick={() => setOpen(false)} className="aks-btn-secondary">
                    {t.pubCancel}
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-5 space-y-4">
                <label className="block">
                  <span className="aks-label">{t.fanficTitleLabel}</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="aks-input mt-1.5 w-full"
                    maxLength={200}
                  />
                </label>
                <label className="block">
                  <span className="aks-label">{t.fanficSynopsisLabel}</span>
                  <textarea
                    value={synopsis}
                    onChange={(e) => setSynopsis(e.target.value)}
                    rows={3}
                    className="aks-input mt-1.5 w-full"
                    maxLength={5000}
                  />
                </label>
                <label className="block">
                  <span className="aks-label">{t.fanficGenreLabel}</span>
                  <select
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    className="aks-input mt-1.5 w-full"
                  >
                    {genreOptions.map((option) => (
                      <option key={option.slug} value={option.slug}>
                        {tagLabel(option, lang)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setMode("accept")}
                    aria-pressed={mode === "accept"}
                    className={`rounded-2xl border p-3 text-left transition ${
                      mode === "accept"
                        ? "border-ice bg-ice-soft dark:bg-ice/15"
                        : "border-ice-deep/15 dark:border-white/15"
                    }`}
                  >
                    <span className="block font-display font-extrabold">
                      {t.fanficAcceptRate.replace("{percent}", String(listed))}
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-ink/60 dark:text-white/60">
                      {t.fanficAcceptHint}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("counter")}
                    aria-pressed={mode === "counter"}
                    className={`rounded-2xl border p-3 text-left transition ${
                      mode === "counter"
                        ? "border-ice bg-ice-soft dark:bg-ice/15"
                        : "border-ice-deep/15 dark:border-white/15"
                    }`}
                  >
                    <span className="block font-display font-extrabold">
                      {t.fanficCounterRate}
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-ink/60 dark:text-white/60">
                      {t.fanficCounterHint}
                    </span>
                  </button>
                </div>
                {mode === "counter" && (
                  <>
                    <label className="block">
                      <span className="aks-label">{t.fanficProposedLabel}</span>
                      <input
                        type="number"
                        min={0}
                        max={70}
                        value={percent}
                        onChange={(e) => setPercent(Number(e.target.value))}
                        className="aks-input mt-1.5 w-full"
                      />
                    </label>
                    <label className="block">
                      <span className="aks-label">{t.fanficMessageLabel}</span>
                      <textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={2}
                        placeholder={t.fanficMessagePlaceholder}
                        className="aks-input mt-1.5 w-full"
                        maxLength={2000}
                      />
                    </label>
                  </>
                )}
                {err && (
                  <p role="alert" className="text-sm font-bold text-rose-600 dark:text-rose-300">
                    {err}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy || title.trim() === "" ||
                      (mode === "counter" && (percent < 0 || percent > 70))}
                    className="aks-btn-primary disabled:opacity-50"
                  >
                    {t.fanficSubmit}
                  </button>
                  <button type="button" onClick={() => setOpen(false)} className="aks-btn-secondary">
                    {t.pubCancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// --- Negotiation inbox (studio) ----------------------------------------------

export function FanficOffersInbox() {
  const { t } = useI18n();
  const [offers, setOffers] = useState<FanficOffer[] | null>(null);
  const [counterPct, setCounterPct] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(() => {
    setLoadFailed(false);
    fetchMyFanficOffers()
      .then(setOffers)
      .catch(() => {
        setOffers([]);
        setLoadFailed(true);
      });
  }, []);

  useEffect(load, [load]);

  if (!offers) return null;
  if (loadFailed) {
    return (
      <section aria-label={t.fanficOffersTitle} className="aks-card p-5 sm:p-6">
        <h2 className="aks-section-title">{t.fanficOffersTitle}</h2>
        <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200">
          <p>{t.fanficError}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-red-800 px-4 text-sm font-bold text-white transition hover:bg-red-900"
          >
            {t.retry}
          </button>
        </div>
      </section>
    );
  }
  if (offers.length === 0) return null;
  const pending = offers.filter(
    (o) => o.status === "pending" || o.status === "countered",
  ).length;

  const respond = async (
    offer: FanficOffer,
    action: "accept" | "reject" | "counter",
  ) => {
    setBusyId(offer.id);
    setErr(null);
    try {
      await respondFanficOffer(offer.id, {
        action,
        percent: counterPct[offer.id] ?? 15,
      });
      load();
    } catch {
      setErr(t.fanficError);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-label={t.fanficOffersTitle} className="aks-card p-5 sm:p-6">
      <h2 className="aks-section-title">
        {t.fanficOffersTitle}
        {pending > 0 && " "}
        {pending > 0 && (
          <span className="ml-2 rounded-full bg-ice px-2.5 py-0.5 align-middle text-sm font-extrabold text-navy-deeper">
            {pending}
          </span>
        )}
      </h2>
      {err && (
        <p role="alert" className="mt-3 text-sm font-bold text-rose-600 dark:text-rose-300">
          {err}
        </p>
      )}
      <ul className="mt-4 divide-y divide-ice-deep/10 dark:divide-white/10">
        {offers.map((o) => {
          const myTurn =
            (o.status === "pending" && o.direction === "incoming") ||
            (o.status === "countered" && o.direction === "outgoing") ||
            (o.status === "rejected" && o.direction === "outgoing");
          return (
            <li key={o.id} className="py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link
                  href={`/novel/${o.fanficSlug}`}
                  className="font-display font-extrabold hover:text-ice-deep dark:hover:text-ice-bright"
                >
                  {o.fanficTitle}
                </Link>
                <span className="text-sm font-semibold text-ink/60 dark:text-white/60">
                  {`${t.fanficOf} `}
                  <Link href={`/novel/${o.originalSlug}`} className="font-bold hover:underline">
                    {o.originalTitle}
                  </Link>
                </span>
                <span className="rounded-full bg-ice-soft px-2.5 py-0.5 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                  {o.direction === "incoming" ? t.fanficOfferIncoming : t.fanficOfferOutgoing}
                  {" · "}
                  {statusLabel(t, o.status)}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-ink/70 dark:text-white/70">
                {o.status === "accepted" && o.agreedAuthorSharePercent !== null
                  ? t.fanficOfferAgreed.replace(
                      "{percent}",
                      String(o.agreedAuthorSharePercent),
                    )
                  : o.status === "countered" && o.counterAuthorSharePercent !== null
                    ? t.fanficOfferCountered.replace(
                        "{percent}",
                        String(o.counterAuthorSharePercent),
                      )
                    : t.fanficOfferProposed.replace(
                        "{percent}",
                        String(o.proposedAuthorSharePercent),
                      )}
                {" · "}
                {t.fanficOfferListed.replace(
                  "{percent}",
                  String(o.listedAuthorSharePercent),
                )}
              </p>
              {o.message && (
                <p className="mt-1 text-sm font-semibold italic text-ink/60 dark:text-white/60">
                  “{o.message}”
                </p>
              )}
              {myTurn && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {o.status !== "rejected" && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => void respond(o, "accept")}
                        className="aks-btn-primary disabled:opacity-50"
                      >
                        {t.fanficAccept}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => void respond(o, "reject")}
                        className="aks-btn-secondary disabled:opacity-50"
                      >
                        {t.fanficReject}
                      </button>
                    </>
                  )}
                  <label className="flex items-center gap-2 text-sm font-bold">
                    {t.fanficCounterPercent}
                    <input
                      type="number"
                      min={0}
                      max={70}
                      value={counterPct[o.id] ?? 15}
                      onChange={(e) =>
                        setCounterPct((prev) => ({
                          ...prev,
                          [o.id]: Number(e.target.value),
                        }))
                      }
                      className="aks-input w-20"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={
                      busyId === o.id ||
                      (counterPct[o.id] ?? 15) < 0 ||
                      (counterPct[o.id] ?? 15) > 70
                    }
                    onClick={() => void respond(o, "counter")}
                    className="aks-btn-secondary disabled:opacity-50"
                  >
                    {t.fanficCounter}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
