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
import { PendingLink } from "./PendingLink";

function JobCard({ job }: { job: Job }) {
  const { t, lang } = useI18n();
  const terms = termsText(t, job, lang);
  return (
    <article className="aks-card group flex flex-col p-4 transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={typeLabel(t, job.type)} tone="navy" />
        <StatusBadge label={schemeLabel(t, job.scheme)} tone="ice" />
        <StatusBadge label={jobStatusLabel(t, job.status)} tone={jobStatusTone(job.status)} />
      </div>
      <Link href={`/marketplace/jobs/${job.id}`}>
        <h2 className="mt-3 break-words font-display text-xl font-bold leading-snug text-navy dark:text-white transition hover:text-ice-deep dark:hover:text-ice-bright">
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
          {t.by} {job.writer.displayName} · {job.bidCount} {t.mpBids} ·{" "}
          {relativeTime(job.createdAt, lang)}
        </p>
        <PendingLink
          href={`/marketplace/jobs/${job.id}`}
          className="aks-btn-secondary aks-btn-sm mt-3"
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
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setError(null);
    setNeedsLogin(false);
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
    }
    // t is stable per language; refetching on language switch is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, scheme, sourceLanguage, targetLanguage, reloadKey]);

  useEffect(() => {
    setJobs(null);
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
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white text-balance sm:text-4xl">{t.mpTitle}</h1>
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

      {!authLoading && !user && (
        <p role="status" className="mt-4 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-3 text-sm font-semibold text-ice-deep dark:text-ice-bright">
          {t.mpLoginPrompt}{" "}
          <Link
            href="/login?next=%2Fmarketplace"
            className="font-extrabold text-ice-deep dark:text-ice-bright underline"
          >
            {t.login}
          </Link>
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-x-3 gap-y-4" aria-label={lang === "id" ? "Filter lowongan" : "Job filters"}>
        <div>
          <label htmlFor="filter-type" className={labelClass}>
            {t.mpFilterType}
          </label>
          <select
            id="filter-type"
            value={type}
            onChange={(e) => setType(e.target.value as "" | JobType)}
            className={`${filterSelectClass} !h-10 !w-auto max-w-full min-w-[168px]`}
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
            className={`${filterSelectClass} !h-10 !w-auto max-w-full min-w-[184px]`}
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
            className={`${filterSelectClass} !h-10 !w-auto max-w-full min-w-[160px]`}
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
            className={`${filterSelectClass} !h-10 !w-auto max-w-full min-w-[160px]`}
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
        <div className="aks-card mt-8 px-5 py-12 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/20 dark:text-white/20">❦</p>
          {hasFilters ? (
            <>
              <h2 className="mt-3 font-display text-2xl font-extrabold text-navy dark:text-white">
                {lang === "id" ? "Tidak ada yang cocok" : "No matches"}
              </h2>
              <p className="mx-auto mt-2 max-w-md font-semibold text-ink/60 dark:text-white/60">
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
              <h2 className="mt-3 font-display text-2xl font-extrabold text-navy dark:text-white">
                {lang === "id" ? "Belum ada lowongan terbuka" : "No open jobs yet"}
              </h2>
              <p className="mx-auto mt-2 max-w-md font-semibold text-ink/60 dark:text-white/60">
                {lang === "id"
                  ? "Marketplace masih sepi. Jadi yang pertama pasang lowongan buat cari penerjemah atau editor."
                  : "The marketplace is still quiet. Be the first to post a job for a translator or editor."}
              </p>
              <PendingLink href="/marketplace/new" className={`mt-6 ${primaryButtonClass}`}>
                {t.mpPostJob}
              </PendingLink>
            </>
          )}
        </div>
      )}

      {jobs !== null && jobs.length > 0 && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}
    </div>
  );
}
