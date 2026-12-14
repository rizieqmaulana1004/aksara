"use client";

// Marketplace listing: open jobs with type/scheme/language filters.
// Client-side fetch after mount (Fase 1 pattern) so the page builds and
// renders with the backend down; API failure shows a retry box, a 401
// shows a login prompt.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { relativeTime, useI18n } from "@/lib/i18n";
import {
  MARKET_LANGUAGES,
  fetchJobs,
  type Job,
  type JobType,
  type Scheme,
} from "@/lib/marketplace";
import {
  ErrorBox,
  StatusBadge,
  filterSelectClass,
  jobStatusLabel,
  jobStatusTone,
  labelClass,
  languageName,
  marketplaceErrorMessage,
  primaryButtonClass,
  schemeLabel,
  termsText,
  typeLabel,
} from "./MarketplaceUi";
import { TalentSearch } from "./TalentSearch";
import { fetchStudioTool, saveStudioTool } from "@/lib/studioToolsSync";
import { PendingLink } from "./PendingLink";

function JobCard({ job }: { job: Job }) {
  const { t, lang } = useI18n();
  const terms = termsText(t, job, lang);
  return (
    <article className="group flex flex-col border-t-2 border-ice-deep/60 py-4 dark:border-ice-bright/50">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ice-deep dark:text-ice-bright">
          {typeLabel(t, job.type)}
          <span aria-hidden="true" className="mx-1.5 text-ink/30 dark:text-white/30">{" · "}</span>
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {schemeLabel(t, job.scheme)}
          </span>
        </p>
        <span className="ml-auto">
          <StatusBadge label={jobStatusLabel(t, job.status)} tone={jobStatusTone(job.status)} />
        </span>
      </div>
      <Link href={`/marketplace/jobs/${job.id}`}>
        <h2 className="mt-3 break-words font-reader text-[22px] font-semibold leading-snug text-ink dark:text-white transition hover:text-ice-deep dark:hover:text-ice-bright">
          {job.novel.title}
        </h2>
      </Link>
      <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
        {languageName(job.sourceLanguage, lang)}
        {job.targetLanguage ? ` → ${languageName(job.targetLanguage, lang)}` : ""} ·{" "}
        {job.chaptersCount} {t.chapters}
      </p>
      {terms && <p className="mt-2 font-semibold text-ice-deep dark:text-ice-bright">{terms}</p>}
      {job.description && (
        <p className="mt-2 line-clamp-2 text-sm text-ink/75 dark:text-white/75">{job.description}</p>
      )}
      <div className="mt-auto pt-4">
        <p className="text-sm text-ink/70 dark:text-white/70">
          {`${t.by} ${job.writer.displayName} · ${job.bidCount} ${t.mpBids} · `}
          {relativeTime(job.createdAt, lang)}
        </p>
        <PendingLink
          href={`/marketplace/jobs/${job.id}`}
          className="mt-3 inline-flex min-h-[44px] items-center text-sm font-bold text-ice-deep underline-offset-4 transition hover:underline dark:text-ice-bright"
        >
          {t.mpViewJob}
        </PendingLink>
      </div>
    </article>
  );
}

export function MarketplaceClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [type, setType] = useState<"" | JobType>("");
  const [scheme, setScheme] = useState<"" | Scheme>("");
  const [sourceLanguage, setSourceLanguage] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  type SavedSearch = {
    type: string;
    scheme: string;
    sourceLanguage: string;
    targetLanguage: string;
  };
  const [savedSearch, setSavedSearch] = useState<SavedSearch | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savedBusy, setSavedBusy] = useState(false);

  useEffect(() => {
    if (!user) {
      setSavedSearch(null);
      return;
    }
    let cancelled = false;
    fetchStudioTool<SavedSearch>("saved_search", "marketplace")
      .then((saved) => {
        if (!cancelled) setSavedSearch(saved);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  const savedSummary = (saved: SavedSearch): string =>
    [
      saved.type ? typeLabel(t, saved.type as JobType) : t.mpAllTypes,
      saved.scheme ? schemeLabel(t, saved.scheme as Scheme) : t.mpAllSchemes,
      saved.sourceLanguage
        ? languageName(saved.sourceLanguage, lang)
        : t.allLanguages,
      saved.targetLanguage
        ? `→ ${languageName(saved.targetLanguage, lang)}`
        : "",
    ]
      .filter(Boolean)
      .join(" · ");

  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setError(null);
    setNeedsLogin(false);
    setRefreshing(true);
    try {
      const result = await fetchJobs({
        type: type || undefined,
        scheme: scheme || undefined,
        sourceLanguage: sourceLanguage || undefined,
        targetLanguage: targetLanguage || undefined,
        status: "open",
      });
      if (loadSeqRef.current !== seq) return; // stale filter response
      setJobs(result);
    } catch (err) {
      if (loadSeqRef.current !== seq) return;
      if (err instanceof ApiError && err.status === 401) {
        setNeedsLogin(true);
        setJobs([]);
      } else {
        setError(marketplaceErrorMessage(t, err));
        setJobs([]);
      }
    } finally {
      if (loadSeqRef.current === seq) setRefreshing(false);
    }
    // t is stable per language; refetching on language switch is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, scheme, sourceLanguage, targetLanguage, reloadKey]);

  useEffect(() => {
    // Keep the previous results on screen while a filter change
    // refetches (aria-busy below); resetting to null flashed the
    // full skeleton grid on every filter tweak and read as "slow".
    // The skeleton is only for the very first load (jobs === null).
    void load();
  }, [load]);

  const hasFilters = Boolean(type || scheme || sourceLanguage || targetLanguage);
  const clearFilters = () => {
    setType("");
    setScheme("");
    setSourceLanguage("");
    setTargetLanguage("");
  };

  const languageOptions = (allLabel: string) => (
    <>
      <option value="">{allLabel}</option>
      {MARKET_LANGUAGES.map((code) => (
        <option key={code} value={code}>
          {languageName(code, lang)}
        </option>
      ))}
    </>
  );

  return (
    <div className="py-8 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-reader text-[34px] font-semibold leading-tight text-ink dark:text-white text-balance sm:text-[40px]">{t.mpTitle}</h1>
          <p className="mt-2 max-w-2xl leading-relaxed text-ink/70 dark:text-white/70">{t.mpSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PendingLink href="/studio" className="aks-btn-secondary">
            {t.studioBackToStudio}
          </PendingLink>
          <PendingLink href="/marketplace/new" className={primaryButtonClass}>
            {t.mpPostJob}
          </PendingLink>
        </div>
      </div>

      <span aria-hidden="true" className="mt-6 block border-b-2 border-ice-deep/70 dark:border-ice-bright/60" />

      {/* Illustrator + Voice Over live in their studios, not the job
          board — say so plainly and link straight there, so the
          marketplace promise covers all four creator roles. */}
      <section aria-label={lang === "id" ? "Jalur kreator lain" : "Other creator paths"} className="mt-6">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
          {lang === "id" ? "Jalur kreator lain" : "Other creator paths"}
        </h2>
        <ul className="mt-2 grid gap-x-10 border-t border-ice-deep/15 dark:border-white/10 sm:grid-cols-2">
          {[
            {
              label: t.studioRoleIllustrator,
              desc:
                lang === "id"
                  ? "Lowongan cover dan lelang tawaran ilustrator ada di Studio Ilustrator. Dana ditahan (escrow) sampai cover diterima penulis."
                  : "Cover jobs and illustrator bidding live in the Illustrator Studio. Funds are held (escrow) until the writer accepts the cover.",
              href: "/studio/illustrator",
              cta: t.studioOpenIllustrator,
            },
            {
              label: t.studioRoleVoice,
              desc:
                lang === "id"
                  ? "Proyek audiobook dan profil suara ada di Studio Voice Over, di luar papan lowongan ini."
                  : "Audiobook projects and voice profiles live in the Voice Over Studio, outside this job board.",
              href: "/studio/voice",
              cta: t.studioOpenVoice,
            },
          ].map((path) => (
            <li key={path.href} className="border-b border-ice-deep/10 dark:border-white/[0.07]">
              <Link href={path.href} className="group flex min-h-[44px] items-start gap-3 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[16px] font-bold leading-snug text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                    {path.label}
                  </span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-ink/65 dark:text-white/65">
                    {path.desc}
                  </span>
                  <span className="mt-1.5 block text-sm font-bold text-ice-deep underline-offset-4 group-hover:underline dark:text-ice-bright">
                    {`${path.cta} →`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {!authLoading && !user && (
        <p role="status" className="mt-4 rounded-lg border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-3 text-sm font-semibold text-ice-deep dark:text-ice-bright">
          {`${t.mpLoginPrompt} `}
          <Link
            href="/login?next=%2Fmarketplace"
            className="font-extrabold text-ice-deep dark:text-ice-bright underline"
          >
            {t.login}
          </Link>
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={lang === "id" ? "Filter lowongan" : "Job filters"}>
        <div>
          <label htmlFor="filter-type" className={labelClass}>
            {t.mpFilterType}
          </label>
          <select
            id="filter-type"
            value={type}
            onChange={(e) => setType(e.target.value as "" | JobType)}
            className={filterSelectClass}
          >
            <option value="">{t.mpAllTypes}</option>
            <option value="translation">{t.mpTypeTranslation}</option>
            <option value="editor">{t.mpTypeEditor}</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-scheme" className={labelClass}>
            {t.mpFilterScheme}
          </label>
          <select
            id="filter-scheme"
            value={scheme}
            onChange={(e) => setScheme(e.target.value as "" | Scheme)}
            className={filterSelectClass}
          >
            <option value="">{t.mpAllSchemes}</option>
            <option value="direct">{t.mpSchemeDirect}</option>
            <option value="revenue_share">{t.mpSchemeRevenueShare}</option>
            <option value="bidding">{t.mpSchemeBidding}</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-source" className={labelClass}>
            {t.mpSourceLang}
          </label>
          <select
            id="filter-source"
            value={sourceLanguage}
            onChange={(e) => setSourceLanguage(e.target.value)}
            className={filterSelectClass}
          >
            {languageOptions(t.allLanguages)}
          </select>
        </div>
        <div>
          <label htmlFor="filter-target" className={labelClass}>
            {t.mpTargetLang}
          </label>
          <select
            id="filter-target"
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            className={filterSelectClass}
          >
            {languageOptions(t.allLanguages)}
          </select>
        </div>
      </div>

      {needsLogin && (
        <div className="mt-8 text-center">
          <p className="aks-section-title">{t.mpLoginRequired}</p>
          <Link href="/login?next=%2Fmarketplace" className={`mt-5 inline-block ${primaryButtonClass}`}>
            {t.login}
          </Link>
        </div>
      )}

      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!needsLogin && !error && jobs === null && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label={t.mpLoading}>
          {[0,1,2].map((i)=>(<div key={i} aria-hidden="true" className="aks-skeleton h-52" />))}
        </div>
      )}

      {!needsLogin && !error && jobs !== null && jobs.length === 0 && (
        <div className="mt-10 grid gap-10 border-t border-ice-deep/15 pt-8 dark:border-white/10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          <div className="min-w-0">
          {hasFilters ? (
            <>
              <h2 className="font-reader text-[27px] font-semibold leading-tight text-ink dark:text-white">
                {lang === "id" ? "Tidak ada yang cocok" : "No matches"}
              </h2>
              <p className="mt-2 max-w-md leading-relaxed text-ink/65 dark:text-white/65">
                {t.mpEmpty}
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="aks-btn-secondary mt-6"
              >
                {lang === "id" ? "Hapus Filter" : "Clear Filters"}
              </button>
            </>
          ) : (
            <>
              <h2 className="font-reader text-[27px] font-semibold leading-tight text-ink dark:text-white">
                {lang === "id" ? "Belum ada lowongan terbuka" : "No open jobs yet"}
              </h2>
              <p className="mt-2 max-w-md leading-relaxed text-ink/65 dark:text-white/65">
                {lang === "id"
                  ? "Marketplace masih sepi. Jadi yang pertama pasang lowongan buat cari penerjemah atau editor — tawaran masuk, kamu pilih, lalu dana ditahan (escrow) sampai pekerjaan diterima."
                  : "The marketplace is still quiet. Be the first to post a job for a translator or editor — bids come in, you pick one, and funds are held (escrow) until the work is accepted."}
              </p>
              <PendingLink href="/marketplace/new" className={`mt-6 ${primaryButtonClass}`}>
                {t.mpPostJob}
              </PendingLink>
            </>
          )}
          </div>
          <div className="border-t-2 border-ice-deep/60 pt-4 dark:border-ice-bright/50 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0 dark:lg:border-white/15">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
              {lang === "id" ? "Cara kerjanya" : "How it works"}
            </h3>
            <ol className="mt-3 space-y-3.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
              {(lang === "id"
                ? [
                    "Pasang lowongan: penerjemah per 1.000 kata, bagi hasil, atau lelang; editor dengan retainer + bagi hasil.",
                    "Tawaran masuk, kamu bandingkan tarif dan reputasinya, lalu pilih satu.",
                    "Koin ditahan di escrow dan cair per bab yang kamu terima — kedua pihak aman.",
                  ]
                : [
                    "Post a job: translators per 1,000 words, revenue share, or auction; editors on retainer + revenue share.",
                    "Bids come in — compare rates and reputation, then pick one.",
                    "Coins sit in escrow and release per accepted chapter, so both sides are protected.",
                  ]).map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span aria-hidden="true" className="font-reader text-lg font-semibold leading-snug text-ice-deep dark:text-ice-bright">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {user && (
        <div className="mt-6 border-y border-ice-deep/10 py-4 dark:border-white/10">
          {savedSearch ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-sm text-ink/75 dark:text-white/75">
                <span className="font-extrabold text-ink dark:text-white">
                  {lang === "id" ? "Pencarian tersimpan: " : "Saved search: "}
                </span>
                {savedSummary(savedSearch)}
              </p>
              <span className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setType((savedSearch.type || "") as "" | JobType);
                    setScheme((savedSearch.scheme || "") as "" | Scheme);
                    setSourceLanguage(savedSearch.sourceLanguage || "");
                    setTargetLanguage(savedSearch.targetLanguage || "");
                  }}
                  className="aks-btn-secondary aks-btn-sm"
                >
                  {lang === "id" ? "Pakai Filter Ini" : "Use These Filters"}
                </button>
                <button
                  type="button"
                  disabled={savedBusy}
                  onClick={async () => {
                    setSavedBusy(true);
                    try {
                      // No DELETE endpoint: clearing = saving null.
                      await saveStudioTool("saved_search", null, "marketplace");
                      setSavedSearch(null);
                      setSavedNotice(
                        lang === "id"
                          ? "Pencarian tersimpan dihapus. Alert lowongan baru berhenti."
                          : "Saved search deleted. New-job alerts are off.",
                      );
                    } catch {
                      setSavedNotice(t.mpLoadError);
                    } finally {
                      setSavedBusy(false);
                    }
                  }}
                  className="aks-btn-danger aks-btn-sm"
                >
                  {t.deleteComment}
                </button>
              </span>
            </div>
          ) : (
            <p className="text-sm text-ink/65 dark:text-white/65">
              {lang === "id"
                ? "Belum ada pencarian tersimpan. Simpan filter ini dan lowongan baru yang cocok masuk notifikasi."
                : "No saved search yet. Save these filters and matching new jobs will land in your notifications."}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={savedBusy}
              onClick={async () => {
                setSavedBusy(true);
                try {
                  const next = { type, scheme, sourceLanguage, targetLanguage };
                  await saveStudioTool("saved_search", next, "marketplace");
                  setSavedSearch(next);
                  setSavedNotice(t.mpSearchSaved);
                } catch {
                  setSavedNotice(t.mpLoadError);
                } finally {
                  setSavedBusy(false);
                }
              }}
              className="aks-btn-secondary"
            >
              {t.mpSaveSearch}
            </button>
            {savedNotice && (
              <p role="status" className="text-sm font-semibold text-ice-deep dark:text-ice-bright">
                {savedNotice}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mt-8">
        <TalentSearch />
      </div>

      {jobs !== null && jobs.length > 0 && (
        <div
          aria-busy={refreshing}
          className={`mt-6 grid gap-x-8 gap-y-2 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${refreshing ? "opacity-60" : ""}`}
        >
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}
    </div>
  );
}
