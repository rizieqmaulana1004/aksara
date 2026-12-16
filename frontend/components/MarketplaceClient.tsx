"use client";

// Pasar Kerja: tab Lowongan | Talenta (audit UI konsistensi
// 2026-12-16). Lowongan menggabungkan SEMUA role — terjemahan,
// editor, ilustrator (cover), pengisi suara (audiobook) — dalam
// satu daftar bergaris yang bisa dibandingkan. Katalog publik
// read-only: tamu melihat lowongan terbuka + talenta tanpa login;
// pasang lowongan / mengajukan tawaran / rekrut tetap butuh akun
// (backend: GET katalog optionalAuth, mutasi requireAuth, bid
// privat tidak pernah tampil untuk tamu).

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { formatCount, relativeTime, useI18n, type Dict } from "@/lib/i18n";
import {
  MARKET_LANGUAGES,
  fetchJobs,
  type Job,
  type Scheme,
} from "@/lib/marketplace";
import {
  fetchAudiobookJobs,
  fetchCoverJobs,
  type AudiobookJob,
  type CoverJob,
} from "@/lib/studio";
import {
  ErrorBox,
  StatusBadge,
  TabPanel,
  UnderlineTabs,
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
} from "./MarketplaceUi";
import { TalentSearch } from "./TalentSearch";
import { fetchStudioTool, saveStudioTool } from "@/lib/studioToolsSync";
import { PendingLink } from "./PendingLink";

type RoleFilter = "" | "translation" | "editor" | "illustrator" | "voice_over";
type MarketTab = "lowongan" | "talenta";

function roleFilterLabel(t: Dict, role: RoleFilter): string {
  switch (role) {
    case "translation":
      return t.mpTypeTranslation;
    case "editor":
      return t.mpTypeEditor;
    case "illustrator":
      return t.studioRoleIllustrator;
    case "voice_over":
      return t.studioRoleVoice;
    default:
      return t.mpAllTypes;
  }
}

function formatDeadline(iso: string, lang: "id" | "en"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** Satu baris lowongan dari role mana pun, bentuk tampilannya sama. */
interface JobListing {
  key: string;
  role: Exclude<RoleFilter, "">;
  scheme: string;
  languages: string;
  title: string;
  href: string;
  description: string;
  meta: string[];
  terms: string;
  deadline: string | null;
  createdAt: string;
}

function JobRow({ listing }: { listing: JobListing }) {
  const { t } = useI18n();
  return (
    <article className="group grid gap-x-6 gap-y-3 border-b border-ink/10 py-4 dark:border-white/[0.07] sm:grid-cols-[minmax(0,1fr)_190px]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 aks-kicker text-ice-deep dark:text-ice-bright">
          {roleFilterLabel(t, listing.role)}
          {[listing.scheme, listing.languages].filter(Boolean).map((part) => (
            <span key={part} className="contents">
              <span aria-hidden="true" className="text-ink/30 dark:text-white/30">{" · "}</span>
              <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
                {part}
              </span>
            </span>
          ))}
        </p>
        <Link href={listing.href}>
          <h2 className="mt-1.5 break-words font-reader text-[20px] font-bold leading-snug text-ink transition hover:text-ice-deep dark:text-white dark:hover:text-ice-bright">
            {listing.title}
          </h2>
        </Link>
        {listing.description && (
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
            {listing.description}
          </p>
        )}
        <p className="mt-2 aks-meta">{listing.meta.join(" · ")}</p>
      </div>
      <div className="flex flex-row flex-wrap items-center gap-x-3 gap-y-2 sm:flex-col sm:items-end sm:text-right">
        <StatusBadge label={jobStatusLabel(t, "open")} tone={jobStatusTone("open")} />
        {listing.terms && (
          <p className="text-[15px] font-semibold leading-snug tabular-nums text-ice-deep dark:text-ice-bright">
            {listing.terms}
          </p>
        )}
        {listing.deadline && (
          <p className="aks-meta font-semibold">{listing.deadline}</p>
        )}
        <PendingLink href={listing.href} className="aks-btn-ghost aks-btn-sm sm:mt-auto">
          {t.mpViewJob}
        </PendingLink>
      </div>
    </article>
  );
}

export function MarketplaceClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<MarketTab>("lowongan");
  const [talentaVisited, setTalentaVisited] = useState(false);
  const [type, setType] = useState<RoleFilter>("");
  const [scheme, setScheme] = useState<"" | Scheme>("");
  const [sourceLanguage, setSourceLanguage] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("");
  const [listings, setListings] = useState<JobListing[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partialError, setPartialError] = useState(false);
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

  // Tab dari URL (?tab=talenta) supaya tautan "Cari Talenta" dari
  // mana pun mendarat di tab yang benar; pindah tab memperbarui URL
  // tanpa reload.
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "talenta") {
      setTab("talenta");
      setTalentaVisited(true);
    }
  }, []);
  const selectTab = (next: MarketTab) => {
    setTab(next);
    if (next === "talenta") setTalentaVisited(true);
    const url = new URL(window.location.href);
    if (next === "talenta") url.searchParams.set("tab", "talenta");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  };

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
      saved.type
        ? roleFilterLabel(t, saved.type as RoleFilter)
        : t.mpAllTypes,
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

  const toListing = useCallback(
    (job: Job): JobListing => ({
      key: `mp-${job.id}`,
      role: job.type,
      scheme: schemeLabel(t, job.scheme),
      languages: `${languageName(job.sourceLanguage, lang)}${job.targetLanguage ? ` → ${languageName(job.targetLanguage, lang)}` : ""}`,
      title: job.novel.title,
      href: `/marketplace/jobs/${job.id}`,
      description: job.description,
      meta: [
        `${t.by} ${job.writer.displayName}`,
        `${formatCount(job.chaptersCount, lang)} ${t.chapters}`,
        `${formatCount(job.bidCount, lang)} ${t.mpBids}`,
        relativeTime(job.createdAt, lang),
      ],
      terms: termsText(t, job, lang),
      deadline: job.deadlineAt
        ? t.mpDeadline.replace("{date}", formatDeadline(job.deadlineAt, lang))
        : job.deadlineDays !== null && job.deadlineDays > 0
          ? t.mpDeadlineDays.replace("{days}", formatCount(job.deadlineDays, lang))
          : null,
      createdAt: job.createdAt,
    }),
    // t stabil per bahasa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setError(null);
    setPartialError(false);
    setRefreshing(true);
    // Tiga sumber lowongan, satu daftar. Filter skema/bahasa
    // diterapkan ke sumber yang mengenalnya; cover tidak punya
    // skema/bahasa tujuan, audiobook satu bahasa.
    const wantMarket = type === "" || type === "translation" || type === "editor";
    const wantCover = type === "" || type === "illustrator";
    const wantVoice = type === "" || type === "voice_over";
    const [market, cover, voice] = await Promise.allSettled([
      wantMarket
        ? fetchJobs({
            type:
              type === "translation" || type === "editor" ? type : undefined,
            scheme: scheme || undefined,
            sourceLanguage: sourceLanguage || undefined,
            targetLanguage: targetLanguage || undefined,
            status: "open",
          })
        : Promise.resolve<Job[]>([]),
      wantCover && (scheme === "" || scheme === "direct")
        ? fetchCoverJobs(false, sourceLanguage || targetLanguage || undefined)
        : Promise.resolve<CoverJob[]>([]),
      wantVoice && scheme !== "bidding"
        ? fetchAudiobookJobs(false, {
            language: targetLanguage || sourceLanguage || undefined,
            scheme: scheme || undefined,
          })
        : Promise.resolve<AudiobookJob[]>([]),
    ]);
    if (loadSeqRef.current !== seq) return;
    const failed = [market, cover, voice].filter(
      (r) => r.status === "rejected",
    );
    const wanted = [wantMarket, wantCover, wantVoice].filter(Boolean).length;
    if (failed.length > 0 && failed.length >= wanted) {
      const first = failed[0] as PromiseRejectedResult;
      setError(marketplaceErrorMessage(t, first.reason));
      setListings([]);
      setRefreshing(false);
      return;
    }
    setPartialError(failed.length > 0);
    const rows: JobListing[] = [];
    if (market.status === "fulfilled") rows.push(...market.value.map(toListing));
    if (cover.status === "fulfilled") {
      for (const job of cover.value) {
        if (job.status !== "open") continue;
        rows.push({
          key: `cover-${job.id}`,
          role: "illustrator",
          scheme: "",
          languages: languageName(job.novel.language, lang),
          title: job.novel.title,
          href: user
            ? "/studio/illustrator?section=jobs"
            : `/login?next=${encodeURIComponent("/studio/illustrator?section=jobs")}`,
          description: job.brief,
          meta: [
            `${t.by} ${job.writer.displayName}`,
            `${formatCount(job.bidCount, lang)} ${t.mpBids}`,
            relativeTime(job.createdAt, lang),
          ],
          terms: `${formatCount(job.budgetCoins, lang)} ${t.coins}`,
          deadline: null,
          createdAt: job.createdAt,
        });
      }
    }
    if (voice.status === "fulfilled") {
      for (const job of voice.value) {
        if (job.status !== "open") continue;
        rows.push({
          key: `voice-${job.id}`,
          role: "voice_over",
          scheme: schemeLabel(t, job.scheme),
          languages: languageName(job.language, lang),
          title: job.novel.title,
          href: user
            ? "/studio/voice?section=jobs"
            : `/login?next=${encodeURIComponent("/studio/voice?section=jobs")}`,
          description: job.description,
          meta: [
            `${t.by} ${job.writer.displayName}`,
            `${formatCount(job.chaptersCount, lang)} ${t.chapters}`,
            `${formatCount(job.applicationCount, lang)} ${t.mpBids}`,
            relativeTime(job.createdAt, lang),
          ],
          terms:
            job.priceCoins !== null
              ? `${formatCount(job.priceCoins, lang)} ${t.coins}`
              : job.revenueSharePercent !== null
                ? `${formatCount(job.revenueSharePercent, lang)}%`
                : "",
          deadline: null,
          createdAt: job.createdAt,
        });
      }
    }
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    setListings(rows);
    setRefreshing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, scheme, sourceLanguage, targetLanguage, reloadKey, user, toListing]);

  useEffect(() => {
    // Hasil lama tetap tampil saat filter berubah (aria-busy);
    // skeleton hanya untuk muatan pertama. Tamu ikut memuat —
    // katalognya publik read-only.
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
    setType((savedSearch.type || "") as RoleFilter);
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
  const postJobHref = user
    ? "/marketplace/new"
    : `/login?next=${encodeURIComponent("/marketplace/new")}`;

  return (
    <div className="py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="aks-kicker">{t.navMarketplace}</p>
          <h1 className="aks-page-title mt-1">{t.mpTitle}</h1>
          <p className="aks-page-sub">{t.mpSubtitle}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          {user && (
            <PendingLink href="/studio" className="aks-btn-ghost aks-btn-sm">
              {t.studioBackToStudio}
            </PendingLink>
          )}
          <PendingLink href={postJobHref} className={primaryButtonClass}>
            {t.mpPostJob}
          </PendingLink>
        </div>
      </div>

      {guest && (
        <p className="mt-4 border-y border-ink/10 py-2.5 text-sm text-ink/75 dark:border-white/10 dark:text-white/75">
          {lang === "id"
            ? "Kamu melihat katalog publik. Masuk untuk mengajukan tawaran, memasang lowongan, atau merekrut talenta."
            : "You are browsing the public catalogue. Log in to bid, post a job, or recruit talent."} 
          <Link href="/login?next=%2Fmarketplace" className="aks-link font-semibold">
            {t.login}
          </Link>
          {" · "}
          <Link href="/register?next=%2Fmarketplace" className="aks-link font-semibold">
            {t.register}
          </Link>
        </p>
      )}

      <div className="mt-5">
        <UnderlineTabs
          idPrefix="pasar-kerja"
          label={t.navMarketplace}
          tabs={[
            { key: "lowongan", label: lang === "id" ? "Lowongan" : "Jobs" },
            { key: "talenta", label: lang === "id" ? "Talenta" : "Talent" },
          ]}
          active={tab}
          onChange={selectTab}
        />
      </div>

      <TabPanel idPrefix="pasar-kerja" tabKey="talenta" active={tab}>
        <div className="pt-2">{talentaVisited && <TalentSearch />}</div>
      </TabPanel>

      <TabPanel idPrefix="pasar-kerja" tabKey="lowongan" active={tab}>
        <div className="mt-6 grid items-start gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-24">
            <div className="flex items-center justify-between gap-2">
              <h2 className="aks-kicker">{t.mpFilters}</h2>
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
                  onChange={(e) => setType(e.target.value as RoleFilter)}
                  className={filterSelectClass}
                >
                  <option value="">{t.mpAllTypes}</option>
                  <option value="translation">{t.mpTypeTranslation}</option>
                  <option value="editor">{t.mpTypeEditor}</option>
                  <option value="illustrator">{t.studioRoleIllustrator}</option>
                  <option value="voice_over">{t.studioRoleVoice}</option>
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

          <div className="min-w-0">
            {listings !== null && listings.length > 0 && (
              <p className="aks-meta font-semibold" aria-live="polite">
                {t.mpJobsCount.replace("{count}", formatCount(listings.length, lang))}
                {refreshing ? ` · ${t.mpLoading}` : ""}
              </p>
            )}
            {partialError && listings !== null && listings.length > 0 && (
              <p role="alert" className="mt-2 text-sm font-semibold text-danger dark:text-danger-bright">
                {lang === "id"
                  ? "Sebagian lowongan gagal dimuat — daftar di bawah mungkin belum lengkap."
                  : "Some jobs failed to load — the list below may be incomplete."} 
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="aks-link"
                >
                  {t.retry}
                </button>
              </p>
            )}

            {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

            {!error && listings === null && (
              <div className="grid gap-3" aria-label={t.mpLoading}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} aria-hidden="true" className="aks-skeleton h-28" />
                ))}
              </div>
            )}

            {!error && listings !== null && listings.length === 0 && (
              <div className="aks-empty">
                {hasFilters ? (
                  <>
                    <h2 className="aks-empty-title">
                      {lang === "id" ? "Tidak ada yang cocok" : "No matches"}
                    </h2>
                    <p className="aks-empty-sub">{t.mpEmpty}</p>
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
                        ? "Pasar Kerja masih sepi. Jadi yang pertama pasang lowongan buat cari penerjemah, editor, ilustrator, atau pengisi suara — atau rekrut talenta langsung dari tab Talenta."
                        : "The marketplace is still quiet. Be the first to post a job for a translator, editor, illustrator, or voice actor — or recruit talent directly from the Talent tab."}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2.5">
                      <PendingLink href={postJobHref} className={secondaryButtonClass}>
                        {t.mpPostJob}
                      </PendingLink>
                      <button
                        type="button"
                        onClick={() => selectTab("talenta")}
                        className="aks-btn-ghost"
                      >
                        {lang === "id" ? "Lihat Talenta" : "Browse Talent"}
                      </button>
                    </div>
                    <h3 className="aks-kicker mt-8 text-ice-deep dark:text-ice-bright">
                      {lang === "id" ? "Cara kerjanya" : "How it works"}
                    </h3>
                    <ol className="mt-3 max-w-xl space-y-2.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
                      {(lang === "id"
                        ? [
                            "Pasang lowongan: penerjemah per 1.000 kata, bagi hasil, atau lelang; editor retainer + bagi hasil; ilustrator & pengisi suara sesuai brief.",
                            "Tawaran masuk, kamu bandingkan tarif dan reputasinya, lalu pilih satu.",
                            "Koin ditahan oleh Novelovia dan cair per pekerjaan yang kamu terima — kedua pihak aman.",
                          ]
                        : [
                            "Post a job: translators per 1,000 words, revenue share, or auction; editors on retainer + revenue share; illustrators and voice actors per brief.",
                            "Bids come in — compare rates and reputation, then pick one.",
                            "Coins are held by Novelovia and release per accepted work, so both sides are protected.",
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

            {listings !== null && listings.length > 0 && (
              <div
                aria-busy={refreshing}
                className={`mt-1 border-t border-ink/10 transition-opacity dark:border-white/10 ${refreshing ? "opacity-60" : ""}`}
              >
                {listings.map((listing) => (
                  <JobRow key={listing.key} listing={listing} />
                ))}
              </div>
            )}
          </div>
        </div>
      </TabPanel>
    </div>
  );
}
