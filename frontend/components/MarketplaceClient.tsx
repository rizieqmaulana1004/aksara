"use client";

// Marketplace listing, job-board layout: compact filter rail on the
// left (type/scheme/languages + saved search), scannable job rows on
// the right. Client-side fetch after mount (Fase 1 pattern) so the
// page builds and renders with the backend down; API failure shows a
// retry box, a 401 shows a login prompt.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, relativeTime, useI18n } from "@/lib/i18n";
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
  secondaryButtonClass,
  termsText,
  typeLabel,
} from "./MarketplaceUi";
import { TalentSearch } from "./TalentSearch";
import { fetchStudioTool, saveStudioTool } from "@/lib/studioToolsSync";
import { PendingLink } from "./PendingLink";

function formatDeadline(iso: string, lang: "id" | "en"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * One scannable job row (job-board style): title + description on the
 * left, rate/status/deadline/bids in a fixed right column so dozens
 * of jobs compare at a glance. Flat ice blue, ruled rows, no cards.
 */
function JobRow({ job }: { job: Job }) {
  const { t, lang } = useI18n();
  const terms = termsText(t, job, lang);
  return (
    <article className="group grid gap-x-6 gap-y-3 border-b border-ink/10 py-4 dark:border-white/[0.07] sm:grid-cols-[minmax(0,1fr)_190px]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 aks-kicker text-ice-deep dark:text-ice-bright">
          {typeLabel(t, job.type)}
          <span aria-hidden="true" className="text-ink/30 dark:text-white/30">{" · "}</span>
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {schemeLabel(t, job.scheme)}
          </span>
          <span aria-hidden="true" className="text-ink/30 dark:text-white/30">{" · "}</span>
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {`${languageName(job.sourceLanguage, lang)}${job.targetLanguage ? ` → ${languageName(job.targetLanguage, lang)}` : ""}`}
          </span>
        </p>
        <Link href={`/marketplace/jobs/${job.id}`}>
          <h2 className="mt-1.5 break-words font-reader text-[20px] font-bold leading-snug text-ink transition hover:text-ice-deep dark:text-white dark:hover:text-ice-bright">
            {job.novel.title}
          </h2>
        </Link>
        {job.description && (
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
            {job.description}
          </p>
        )}
        <p className="mt-2 aks-meta">
          {[
            `${t.by} ${job.writer.displayName}`,
            `${formatCount(job.chaptersCount, lang)} ${t.chapters}`,
            `${formatCount(job.bidCount, lang)} ${t.mpBids}`,
            relativeTime(job.createdAt, lang),
          ].join(" · ")}
        </p>
      </div>
      <div className="flex flex-row flex-wrap items-center gap-x-3 gap-y-2 sm:flex-col sm:items-end sm:text-right">
        <StatusBadge
          label={jobStatusLabel(t, job.status)}
          tone={jobStatusTone(job.status)}
        />
        {terms && (
          <p className="text-[15px] font-semibold leading-snug tabular-nums text-ice-deep dark:text-ice-bright">
            {terms}
          </p>
        )}
        {job.deadlineAt ? (
          <p className="aks-meta font-semibold">
            {t.mpDeadline.replace(
              "{date}",
              formatDeadline(job.deadlineAt, lang),
            )}
          </p>
        ) : job.deadlineDays !== null && job.deadlineDays > 0 ? (
          <p className="aks-meta font-semibold">
            {t.mpDeadlineDays.replace(
              "{days}",
              formatCount(job.deadlineDays, lang),
            )}
          </p>
        ) : null}
        <PendingLink
          href={`/marketplace/jobs/${job.id}`}
          className="aks-btn-ghost aks-btn-sm sm:mt-auto"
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
    // Guests get the honest login gate below; the job list is
    // account-only, so don't fire a request that can only 401.
    if (!authLoading && !user) {
      setJobs([]);
      setNeedsLogin(true);
      setRefreshing(false);
      return;
    }
    if (authLoading) return;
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
  }, [type, scheme, sourceLanguage, targetLanguage, reloadKey, user, authLoading]);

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

  const applySavedSearch = () => {
    if (!savedSearch) return;
    setType((savedSearch.type || "") as "" | JobType);
    setScheme((savedSearch.scheme || "") as "" | Scheme);
    setSourceLanguage(savedSearch.sourceLanguage || "");
    setTargetLanguage(savedSearch.targetLanguage || "");
  };
  const saveSearch = async () => {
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
  };
  const deleteSavedSearch = async () => {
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
  };

  const guest = !authLoading && !user;

  return (
    <div className="py-8">
      {/* Compact header: title left, Post a Job prominent right. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="aks-kicker">{t.navMarketplace}</p>
          <h1 className="aks-page-title mt-1">
            {t.mpTitle}
          </h1>
          <p className="aks-page-sub">
            {t.mpSubtitle}
          </p>
        </div>
        {!guest && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <PendingLink
            href={user ? "/studio" : "/login?next=%2Fstudio"}
            className="aks-btn-ghost aks-btn-sm"
          >
            {t.studioBackToStudio}
          </PendingLink>
          <PendingLink
            href={user ? "/marketplace/new" : "/login?next=%2Fmarketplace%2Fnew"}
            className={primaryButtonClass}
          >
            {t.mpPostJob}
          </PendingLink>
        </div>
        )}
      </div>

      {/* Illustrator + Voice Over live in their studios, not the job
          board — one slim line of links, not a big block. */}
      {!guest && (
      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-ink/10 py-2.5 text-sm dark:border-white/10">
        <span className="font-semibold text-ink/60 dark:text-white/60">
          {`${t.mpOtherPaths}:`}
        </span>
        <Link
          href={user ? "/studio/illustrator" : "/login?next=%2Fstudio%2Fillustrator"}
          className="aks-link inline-flex min-h-[40px] items-center"
        >
          {`${t.studioOpenIllustrator} →`}
        </Link>
        <span aria-hidden="true" className="text-ink/30 dark:text-white/30">{" · "}</span>
        <Link
          href={user ? "/studio/voice" : "/login?next=%2Fstudio%2Fvoice"}
          className="aks-link inline-flex min-h-[40px] items-center"
        >
          {`${t.studioOpenVoice} →`}
        </Link>
      </p>
      )}

      {guest && (
        <div className="aks-empty mt-6 text-center">
          <p className="aks-section-title">{t.mpLoginRequired}</p>
          <p className="aks-empty-sub mx-auto">
            {lang === "id"
              ? "Daftar lowongan, filter, dan pasang lowongan hanya untuk akun yang sudah masuk. Masuk atau daftar dulu, lalu kamu bisa mengajukan tawaran dan memasang lowongan."
              : "The job list, filters, and posting a job are for signed-in accounts only. Log in or register first, then you can bid and post jobs."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link href="/login?next=%2Fmarketplace" className={primaryButtonClass}>
              {t.login}
            </Link>
            <Link href="/register?next=%2Fmarketplace" className={secondaryButtonClass}>
              {t.register}
            </Link>
          </div>
        </div>
      )}

      {!guest && (
      <>
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* Filter rail: stacked + sticky on desktop, compact 2-col
            grid above the list on phones. */}
        <aside className="lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <h2 className="aks-kicker">
              {t.mpFilters}
            </h2>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="aks-btn-ghost aks-btn-sm"
              >
                {t.filterClear}
              </button>
            )}
          </div>
          <div
            className="mt-1 grid grid-cols-2 gap-x-3 gap-y-3 lg:grid-cols-1"
            aria-label={lang === "id" ? "Filter lowongan" : "Job filters"}
          >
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

          {/* Saved search, compact, under the filters it saves. */}
          {user && (
            <div className="mt-5 border-t border-ink/10 pt-4 dark:border-white/10">
              {savedSearch ? (
                <>
                  <p className="text-sm leading-relaxed text-ink/75 dark:text-white/75">
                    <span className="font-semibold text-ink dark:text-white">
                      {lang === "id" ? "Pencarian tersimpan: " : "Saved search: "}
                    </span>
                    {savedSummary(savedSearch)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={applySavedSearch}
                      className="aks-btn-secondary aks-btn-sm"
                    >
                      {lang === "id" ? "Pakai Filter Ini" : "Use These Filters"}
                    </button>
                    <button
                      type="button"
                      disabled={savedBusy}
                      onClick={() => void deleteSavedSearch()}
                      className="aks-btn-ghost aks-btn-sm text-danger dark:text-danger-bright"
                    >
                      {t.deleteComment}
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm leading-relaxed text-ink/65 dark:text-white/65">
                  {lang === "id"
                    ? "Simpan filter ini dan lowongan baru yang cocok masuk notifikasi."
                    : "Save these filters and matching new jobs will land in your notifications."}
                </p>
              )}
              <button
                type="button"
                disabled={savedBusy}
                onClick={() => void saveSearch()}
                className={`${
                  savedSearch ? "aks-btn-ghost" : "aks-btn-secondary"
                } aks-btn-sm mt-3`}
              >
                {t.mpSaveSearch}
              </button>
              {savedNotice && (
                <p role="status" className="mt-2 text-sm font-semibold text-ice-deep dark:text-ice-bright">
                  {savedNotice}
                </p>
              )}
            </div>
          )}
        </aside>

        {/* Job list column */}
        <div className="min-w-0">
          {jobs !== null && jobs.length > 0 && (
            <p className="aks-meta font-semibold" aria-live="polite">
              {t.mpJobsCount.replace("{count}", formatCount(jobs.length, lang))}
              {refreshing ? ` · ${t.mpLoading}` : ""}
            </p>
          )}

          {needsLogin && (
            <div className="aks-empty text-center">
              <p className="aks-section-title">{t.mpLoginRequired}</p>
              <p className="aks-empty-sub">
                {lang === "id"
                  ? "Daftar lowongan hanya bisa dilihat akun yang sudah masuk. Masuk atau daftar dulu, lalu kamu bisa mengajukan tawaran dan memasang lowongan."
                  : "The job list is only visible to signed-in accounts. Log in or register first, then you can bid and post jobs."}
              </p>
              {/* Secondary: the header Post-a-Job stays the one
                  filled-blue action on this screen (audit #6). */}
              <Link href="/login?next=%2Fmarketplace" className={`mt-5 inline-block ${secondaryButtonClass}`}>
                {t.login}
              </Link>
            </div>
          )}

          {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

          {!needsLogin && !error && jobs === null && (
            <div className="grid gap-3" aria-label={t.mpLoading}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} aria-hidden="true" className="aks-skeleton h-28" />
              ))}
            </div>
          )}

          {!needsLogin && !error && jobs !== null && jobs.length === 0 && (
            <div className="aks-empty">
              {hasFilters ? (
                <>
                  <h2 className="aks-empty-title">
                    {lang === "id" ? "Tidak ada yang cocok" : "No matches"}
                  </h2>
                  <p className="aks-empty-sub">
                    {t.mpEmpty}
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="aks-btn-secondary mt-5"
                  >
                    {lang === "id" ? "Hapus Filter" : "Clear Filters"}
                  </button>
                </>
              ) : (
                <>
                  <h2 className="aks-empty-title">
                    {lang === "id" ? "Belum ada lowongan terbuka" : "No open jobs yet"}
                  </h2>
                  <p className="aks-empty-sub">
                    {lang === "id"
                      ? "Pasar Kerja masih sepi. Jadi yang pertama pasang lowongan buat cari penerjemah atau editor — tawaran masuk, kamu pilih, lalu dana ditahan sampai pekerjaan diterima."
                      : "The marketplace is still quiet. Be the first to post a job for a translator or editor — bids come in, you pick one, and funds are held until the work is accepted."}
                  </p>
                  {/* Same action as the header primary — secondary
                      here so the screen keeps one blue button. */}
                  <PendingLink href="/marketplace/new" className={`mt-5 ${secondaryButtonClass}`}>
                    {t.mpPostJob}
                  </PendingLink>
                  <h3 className="aks-kicker mt-8 text-ice-deep dark:text-ice-bright">
                    {lang === "id" ? "Cara kerjanya" : "How it works"}
                  </h3>
                  <ol className="mt-3 max-w-xl space-y-2.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
                    {(lang === "id"
                      ? [
                          "Pasang lowongan: penerjemah per 1.000 kata, bagi hasil, atau lelang; editor dengan retainer + bagi hasil.",
                          "Tawaran masuk, kamu bandingkan tarif dan reputasinya, lalu pilih satu.",
                          "Koin ditahan oleh Novelovia dan cair per bab yang kamu terima — kedua pihak aman.",
                        ]
                      : [
                          "Post a job: translators per 1,000 words, revenue share, or auction; editors on retainer + revenue share.",
                          "Bids come in — compare rates and reputation, then pick one.",
                          "Coins are held by Novelovia and release per accepted chapter, so both sides are protected.",
                        ]).map((step, i) => (
                      <li key={step} className="flex gap-3">
                        <span aria-hidden="true" className="font-reader text-lg font-semibold leading-snug text-ice-deep dark:text-ice-bright">
                          {`${i + 1}. `}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}

          {jobs !== null && jobs.length > 0 && (
            <div
              aria-busy={refreshing}
              className={`mt-1 border-t border-ink/10 transition-opacity dark:border-white/10 ${refreshing ? "opacity-60" : ""}`}
            >
              {jobs.map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-12">
        <TalentSearch />
      </div>
      </>
      )}
    </div>
  );
}
