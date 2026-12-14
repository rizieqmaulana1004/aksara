"use client";

// Illustrator Studio (Maulana, 2026-12-13): portfolio profile, open
// cover jobs with bidding (role is automatic from activity),
// cover contracts for both sides (deliver / accept / reject / cancel,
// direct coin escrow), and the writer side — my cover jobs with bids to
// accept, plus posting a new cover job. Honest states only.

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { usableCoverUrl } from "@/lib/coverArt";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n, type Dict } from "@/lib/i18n";
import {
  acceptCoverBid,
  acceptCoverContract,
  bidCoverJob,
  cancelCoverContract,
  deliverCover,
  fetchCoverJob,
  fetchCoverJobs,
  fetchCoverPreviewBlobUrl,
  fetchEarningsBreakdown,
  fetchIllustratorProfile,
  fetchMyCoverContracts,
  fetchMyNovels,
  rejectCoverContract,
  saveIllustratorProfile,
  type CoverBid,
  type CoverContract,
  type CoverJob,
  type StudioNovel,
} from "@/lib/studio";
import { CoverJobForm } from "./CoverJobForm";
import { PendingLink } from "./PendingLink";
import { StudioDealActions } from "./StudioDealActions";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  SuccessBox,
  bidStatusLabel,
  bidStatusTone,
  languageName,
} from "./MarketplaceUi";
import {
  EmptyState,
  LoadingCards,
  StudioHeader,
  StudioSection,
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
} from "./StudioUi";

const MAX_PORTFOLIO_URLS = 12;

function contractStatusLabel(t: Dict, status: string): string {
  switch (status) {
    case "active":
      return t.ctStatusActive;
    case "delivered":
    case "awaiting_acceptance":
    case "pending_review":
      return t.illStatusAwaiting;
    case "completed":
      return t.ctStatusCompleted;
    case "cancelled":
      return t.ctStatusCancelled;
    case "rejected":
      return t.ctMilestoneRejected;
    default:
      return status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  }
}

function contractStatusTone(
  status: string,
): "green" | "navy" | "ice" | "red" | "muted" {
  switch (status) {
    case "active":
      return "green";
    case "delivered":
    case "awaiting_acceptance":
    case "pending_review":
      return "ice";
    case "completed":
      return "navy";
    case "rejected":
      return "red";
    default:
      return "muted";
  }
}

function jobStatusLabel(t: Dict, status: CoverJob["status"]): string {
  switch (status) {
    case "filled":
      return t.mpStatusFilled;
    case "cancelled":
      return t.mpStatusCancelled;
    case "completed":
      return t.ctStatusCompleted;
    default:
      return t.mpStatusOpen;
  }
}

const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim());


/**
 * Delivered cover figure. Before acceptance the writer only gets
 * the watermarked preview endpoint (auth required): fetch it with
 * Authorization and render via blob URL, with the watermark note,
 * until acceptance unlocks the final URL. The illustrator (and
 * the writer after completion) sees the final URL directly.
 */
function DeliveredCoverPreview({ contract }: { contract: CoverContract }) {
  const { t } = useI18n();
  const previewUrl =
    !contract.deliveredCoverUrl && contract.status !== "completed"
      ? contract.deliveredCoverPreviewUrl
      : null;
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!previewUrl) {
      setBlobUrl(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    fetchCoverPreviewBlobUrl(previewUrl)
      .then((url) => {
        objectUrl = url;
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        setBlobUrl(url);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewUrl]);

  const src = usableCoverUrl(contract.deliveredCoverUrl) ?? blobUrl;
  if (!src && !previewUrl) return null;
  return (
    <figure className="w-28 shrink-0 sm:w-36">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={t.illDeliveredPreview}
          loading="lazy"
          className="aspect-[3/4] w-full rounded-xl object-cover ring-1 ring-black/10 dark:ring-white/10"
        />
      ) : (
        <div
          role="status"
          className="flex aspect-[3/4] w-full items-center justify-center rounded-xl bg-ice-soft px-3 text-center text-xs font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
        >
          {failed ? t.readerError : t.loadingChapter}
        </div>
      )}
      <figcaption className="mt-1.5 text-center text-xs font-bold text-ink/55 dark:text-white/55">
        {t.illDeliveredPreview}
        {previewUrl && contract.coverPreviewWatermarked && (
          <span className="mt-1 block font-semibold leading-snug">
            {t.coverPreviewWatermarked}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export function StudioIllustratorClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, refreshBalance } = useAuth();

  const [urls, setUrls] = useState<string[]>([""]);
  const [stylesText, setStylesText] = useState("");
  const [bio, setBio] = useState("");
  const [rateNote, setRateNote] = useState("");
  const [acceptingJobs, setAcceptingJobs] = useState(true);
  const [turnaroundDays, setTurnaroundDays] = useState("");
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [illustratorEarnings, setIllustratorEarnings] = useState<number | null>(null);

  const [openJobs, setOpenJobs] = useState<CoverJob[] | null>(null);
  const [jobLanguage, setJobLanguage] = useState("");
  const [myJobs, setMyJobs] = useState<CoverJob[] | null>(null);
  const [contracts, setContracts] = useState<CoverContract[] | null>(null);
  const [myNovels, setMyNovels] = useState<StudioNovel[] | null>(null);
  const [myNovelsError, setMyNovelsError] = useState(false);

  const [biddingJobId, setBiddingJobId] = useState<string | null>(null);
  const [bidPrice, setBidPrice] = useState("");
  const [bidMessage, setBidMessage] = useState("");
  const [placedBids, setPlacedBids] = useState<ReadonlySet<string>>(new Set());

  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [bidsByJob, setBidsByJob] = useState<Record<string, CoverBid[]>>({});
  const [deliverUrls, setDeliverUrls] = useState<Record<string, string>>({});

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    const results = await Promise.allSettled([
      fetchIllustratorProfile(),
      fetchCoverJobs(false),
      fetchCoverJobs(true),
      fetchMyCoverContracts(),
      fetchEarningsBreakdown(),
      fetchMyNovels(),
    ]);
    const [profile, open, mine, coverContracts, earnings, novels] = results;
    // Earnings + my-novels are optional extras (a pure illustrator may
    // have no novels); their failure must not error the whole page.
    const firstError = results
      .slice(0, 4)
      .find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (
      firstError &&
      firstError.reason instanceof ApiError &&
      firstError.reason.status === 401
    ) {
      setNeedsLogin(true);
    } else if (firstError) {
      setError(studioErrorMessage(t, firstError.reason));
    }
    if (profile.status === "fulfilled") {
      const p = profile.value;
      setUrls(p && p.portfolioUrls.length > 0 ? p.portfolioUrls : [""]);
      setStylesText(p ? p.styles.join(", ") : "");
      setBio(p?.bio ?? "");
      setRateNote(p?.rateNote ?? "");
      setAcceptingJobs(p?.acceptingJobs ?? true);
      setTurnaroundDays(p?.turnaroundDays ? String(p.turnaroundDays) : "");
      setProfileLoaded(true);
    }
    if (open.status === "fulfilled") setOpenJobs(open.value);
    else setOpenJobs([]);
    if (mine.status === "fulfilled") setMyJobs(mine.value);
    else setMyJobs([]);
    if (coverContracts.status === "fulfilled") setContracts(coverContracts.value);
    else setContracts([]);
    if (earnings.status === "fulfilled") {
      setIllustratorEarnings(earnings.value.byRole.illustrator);
    }
    if (novels.status === "fulfilled") {
      setMyNovels(novels.value);
      setMyNovelsError(false);
    } else {
      // Keep "unknown" distinct from "has no novels": the Pesan
      // Cover entry must not claim the author has none on a failure.
      setMyNovels(null);
      setMyNovelsError(true);
    }
    // t identity changes with language; reloadKey drives manual retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const header = (
    <StudioHeader
      title={t.illTitle}
      subtitle={t.illSubtitle}
      actions={
        <PendingLink href="/studio?section=illustrator" className={secondaryButtonClass}>
          {t.studioBackToStudio}
        </PendingLink>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards count={3} />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/illustrator" />
      </div>
    );
  }



  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const portfolioUrls = urls.map((u) => u.trim()).filter(Boolean);
    if (portfolioUrls.some((u) => !isHttpUrl(u))) {
      setError(t.studioErrCoverUrl);
      return;
    }
    const styles = stylesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    setSavingProfile(true);
    try {
      const saved = await saveIllustratorProfile({
        portfolioUrls,
        styles,
        bio,
        rateNote,
        acceptingJobs,
        turnaroundDays: turnaroundDays ? Number(turnaroundDays) : null,
      });
      setUrls(saved.portfolioUrls.length > 0 ? saved.portfolioUrls : [""]);
      setStylesText(saved.styles.join(", "));
      setBio(saved.bio);
      setNotice(t.illProfileSaved);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function onPlaceBid(job: CoverJob) {
    setError(null);
    setNotice(null);
    const priceCoins = Number(bidPrice);
    if (!Number.isInteger(priceCoins) || priceCoins < 1) {
      setError(t.studioErrPriceCoins);
      return;
    }
    setBusyKey(`bid-${job.id}`);
    try {
      await bidCoverJob(job.id, { priceCoins, message: bidMessage });
      setPlacedBids((prev) => new Set(prev).add(job.id));
      setOpenJobs((prev) =>
        (prev ?? []).map((j) =>
          j.id === job.id ? { ...j, bidCount: j.bidCount + 1 } : j,
        ),
      );
      setBiddingJobId(null);
      setBidPrice("");
      setBidMessage("");
      setNotice(t.mpBidSubmitted);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusyKey(null);
    }
  }

  async function onToggleBids(job: CoverJob) {
    if (expandedJobId === job.id) {
      setExpandedJobId(null);
      return;
    }
    setExpandedJobId(job.id);
    if (bidsByJob[job.id]) return;
    setBusyKey(`bids-${job.id}`);
    try {
      const { bids } = await fetchCoverJob(job.id);
      setBidsByJob((prev) => ({ ...prev, [job.id]: bids }));
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusyKey(null);
    }
  }

  async function onAcceptBid(job: CoverJob, bid: CoverBid) {
    if (!window.confirm(t.mpConfirmAcceptBid)) return;
    setError(null);
    setNotice(null);
    setBusyKey(`accept-bid-${bid.id}`);
    try {
      await acceptCoverBid(job.id, bid.id);
      void refreshBalance(); // escrow held: header must move
      setNotice(t.illBidAcceptedMsg);
      setExpandedJobId(null);
      setBidsByJob((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusyKey(null);
    }
  }

  function replaceContract(updated: CoverContract) {
    setContracts((prev) =>
      (prev ?? []).map((c) => (c.id === updated.id ? updated : c)),
    );
  }

  async function contractAction(
    contract: CoverContract,
    action: "deliver" | "accept" | "reject" | "cancel",
  ) {
    setError(null);
    setNotice(null);
    if (action === "accept" && !window.confirm(t.illConfirmAcceptCover)) return;
    let rejectReason = "";
    if (action === "reject") {
      rejectReason = window.prompt(t.voiceRevisionReason) ?? "";
      if (rejectReason.trim().length < 3) return;
    }
    if (action === "cancel" && !window.confirm(t.ctConfirmCancel)) return;
    const coverUrl = (deliverUrls[contract.id] ?? "").trim();
    if (action === "deliver" && !isHttpUrl(coverUrl)) {
      setError(t.studioErrCoverUrl);
      return;
    }
    setBusyKey(`${action}-${contract.id}`);
    try {
      const updated =
        action === "deliver"
          ? await deliverCover(contract.id, coverUrl)
          : action === "accept"
            ? await acceptCoverContract(contract.id)
            : action === "reject"
              ? await rejectCoverContract(contract.id, rejectReason.trim())
              : await cancelCoverContract(contract.id);
      replaceContract(updated);
      void refreshBalance(); // accept/cancel moves escrow
      setNotice(
        action === "deliver"
          ? t.illDeliveredMsg
          : action === "accept"
            ? t.illCoverAcceptedMsg
            : action === "reject"
              ? t.illCoverRejectedMsg
              : t.illContractCancelledMsg,
      );
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusyKey(null);
    }
  }

  function jobMeta(job: CoverJob) {
    return (
      <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="min-w-0 font-display text-lg font-bold text-navy dark:text-white">
            <Link
              href={`/novel/${encodeURIComponent(job.novel.slug)}`}
              className="transition hover:text-ice-deep dark:hover:text-ice-bright"
            >
              {job.novel.title}
            </Link>
          </h3>
          <StatusBadge
            label={jobStatusLabel(t, job.status)}
            tone={job.status === "open" ? "green" : "muted"}
          />
        </div>
        <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
          {t.mpWriter}: {job.writer.displayName} · {t.illBudget}:{" "}
          <span className="font-extrabold text-ice-deep dark:text-ice-bright">
            {formatCount(job.budgetCoins, lang)} {t.coins}
          </span>{" "}
          · {t.illBidsCount.replace("{count}", String(job.bidCount))} ·{" "}
          {formatDate(job.createdAt, lang)}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink/85 dark:text-white/85">
          <span className="font-extrabold">{t.illBrief}: </span>
          {job.brief}
        </p>
        {job.styleNotes && (
          <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
            <span className="font-extrabold">{t.illStyleNotes}: </span>
            {job.styleNotes}
          </p>
        )}
      </>
    );
  }

  return (
    <div className="pb-4">
      {header}
      <p className="mt-3 max-w-2xl text-[13px] font-medium leading-relaxed text-ink/60 dark:text-white/60">
        {t.illEscrowNote}
      </p>
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}


      {/* Profile & portfolio */}
      <StudioSection title={t.illProfileTitle} subtitle={t.illProfileHint}>
        {illustratorEarnings !== null && (
          <p className="mb-4 text-sm font-semibold text-ink/65 dark:text-white/65">
            {t.illEarnings}:{" "}
            <span className="font-display text-lg font-extrabold text-ice-deep dark:text-ice-bright">
              {formatCount(illustratorEarnings, lang)} {t.coins}
            </span>
          </p>
        )}
        {!profileLoaded ? (
          <LoadingCards count={2} />
        ) : (
          <form onSubmit={onSaveProfile} noValidate>
            <fieldset>
              <legend className={labelClass}>{t.illPortfolioUrls}</legend>
              <p className="mt-1 text-[13px] font-medium text-ink/55 dark:text-white/55">
                {t.illPortfolioHint}
              </p>
              <div className="mt-3 space-y-3">
                {urls.map((url, i) => (
                  <div key={i} className="flex items-center gap-3">
                    {isHttpUrl(url) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={url.trim()}
                        alt=""
                        loading="lazy"
                        className="aspect-[3/4] w-14 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex aspect-[3/4] w-14 shrink-0 items-center justify-center rounded-lg bg-ice-soft font-display text-lg font-extrabold text-ice-deep/50 ring-1 ring-ice-deep/15 dark:bg-white/10 dark:text-ice-bright/50 dark:ring-white/10"
                      >
                        {i + 1}
                      </span>
                    )}
                    <label className="sr-only" htmlFor={`ill-url-${i}`}>
                      {t.illPortfolioUrls} {i + 1}
                    </label>
                    <input
                      id={`ill-url-${i}`}
                      type="url"
                      value={url}
                      onChange={(e) =>
                        setUrls((prev) =>
                          prev.map((u, j) => (j === i ? e.target.value : u)),
                        )
                      }
                      className={`${inputClass} !mt-0 min-w-0 flex-1`}
                      placeholder="https://…"
                    />
                    {urls.length > 1 && (
                      <button
                        type="button"
                        aria-label={`${t.illRemoveUrl} ${i + 1}`}
                        onClick={() =>
                          setUrls((prev) => prev.filter((_, j) => j !== i))
                        }
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-red-300 text-red-700 transition hover:bg-red-50 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="h-5 w-5"
                        >
                          <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {urls.length < MAX_PORTFOLIO_URLS && (
                <button
                  type="button"
                  onClick={() => setUrls((prev) => [...prev, ""])}
                  className={`${secondaryButtonClass} mt-3`}
                >
                  + {t.illAddUrl}
                </button>
              )}
            </fieldset>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="ill-styles">
                  {t.illStyles}
                </label>
                <input
                  id="ill-styles"
                  type="text"
                  value={stylesText}
                  onChange={(e) => setStylesText(e.target.value)}
                  className={inputClass}
                  placeholder="anime, watercolor"
                />
                <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.illStylesHint}
                </p>
              </div>
              <div>
                <label className={labelClass} htmlFor="ill-bio">
                  {t.mpCapabilityBio}
                </label>
                <textarea
                  id="ill-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className={`${inputClass} min-h-[80px] resize-y`}
                  placeholder={t.illBioPlaceholder}
                />
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ill-rate" className={labelClass}>{t.profileRateNote}</label>
                <input id="ill-rate" value={rateNote} onChange={(e) => setRateNote(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="ill-turnaround" className={labelClass}>{t.profileTurnaround}</label>
                <input id="ill-turnaround" type="number" min={1} max={365} value={turnaroundDays} onChange={(e) => setTurnaroundDays(e.target.value)} className={inputClass} />
              </div>
              <label className="flex min-h-[48px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
                <input type="checkbox" checked={acceptingJobs} onChange={(e) => setAcceptingJobs(e.target.checked)} className="h-5 w-5 accent-[#0284c7]" />
                {t.talentAccepting}
              </label>
            </div>
            <div className="mt-6">
              <button type="submit" disabled={savingProfile} className={primaryButtonClass}>
                {savingProfile ? t.studioSaving : t.illSaveProfile}
              </button>
            </div>
          </form>
        )}
      </StudioSection>

      {/* Open cover jobs + bidding */}
      <StudioSection title={t.illOpenJobs}>
        <div className="mb-4">
          <label className="text-sm font-bold text-ink/70 dark:text-white/70">
            {t.studioFilterLanguage}
            <select
              value={jobLanguage}
              onChange={(e) => setJobLanguage(e.target.value)}
              className="ml-2 min-h-[44px] rounded-xl border border-ice-deep/25 bg-white px-2 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
            >
              <option value="">{t.studioFilterAll}</option>
              {[...new Set((openJobs ?? []).map((job) => job.novel.language))].map(
                (language) => (
                  <option key={language} value={language}>
                    {languageName(language, lang)}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
        {openJobs === null ? (
          <LoadingCards count={2} />
        ) : openJobs.length === 0 ? (
          <EmptyState title={t.illOpenJobsEmpty} hint={t.illOpenJobsHint} />
        ) : (
          <ul className="space-y-4">
            {openJobs
              .filter((job) => !jobLanguage || job.novel.language === jobLanguage)
              .map((job) => {
              const own = job.writer.id === user.id;
              const placed = placedBids.has(job.id);
              return (
                <li
                  key={job.id}
                  className="rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  {jobMeta(job)}
                  <div className="mt-4">
                    {own ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.illOwnJob}
                      </p>
                    ) : placed ? (
                      <p className="text-sm font-bold text-ice-deep dark:text-ice-bright">
                        {t.mpBidSubmitted}
                      </p>
                    ) : biddingJobId === job.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void onPlaceBid(job);
                        }}
                        noValidate
                        className="grid gap-4 border-t border-ice-deep/10 pt-4 dark:border-white/10 sm:grid-cols-[180px_1fr]"
                      >
                        <div>
                          <label className={labelClass} htmlFor={`bid-price-${job.id}`}>
                            {t.illBidPrice}
                          </label>
                          <input
                            id={`bid-price-${job.id}`}
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={bidPrice}
                            onChange={(e) => setBidPrice(e.target.value)}
                            className={inputClass}
                            placeholder={String(job.budgetCoins || 500)}
                          />
                        </div>
                        <div>
                          <label className={labelClass} htmlFor={`bid-msg-${job.id}`}>
                            {t.mpBidMessage}
                          </label>
                          <textarea
                            id={`bid-msg-${job.id}`}
                            value={bidMessage}
                            onChange={(e) => setBidMessage(e.target.value)}
                            className={`${inputClass} min-h-[72px] resize-y`}
                            placeholder={t.illBidMessagePlaceholder}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2 sm:col-span-2">
                          <button
                            type="submit"
                            disabled={busyKey === `bid-${job.id}`}
                            className={primaryButtonClass}
                          >
                            {busyKey === `bid-${job.id}` ? t.submitting : t.mpSubmitBid}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBiddingJobId(null)}
                            className={secondaryButtonClass}
                          >
                            {t.studioCancel}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setBiddingJobId(job.id);
                          setBidPrice("");
                          setBidMessage("");
                        }}
                        className={primaryButtonClass}
                      >
                        {t.mpBidTitle}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </StudioSection>

      {/* Cover contracts (both sides) */}
      <StudioSection title={t.illMyContracts} subtitle={t.illMyContractsHint}>
        {contracts === null ? (
          <LoadingCards count={2} />
        ) : contracts.length === 0 ? (
          <EmptyState title={t.illMyContractsEmpty} />
        ) : (
          <ul className="space-y-4">
            {contracts.map((contract) => {
              const isWriter = contract.writer.id === user.id;
              const isIllustrator = contract.illustrator.id === user.id;
              const isFinal =
                contract.status === "completed" || contract.status === "cancelled";
              const hasDelivery = Boolean(
                contract.deliveredCoverUrl || contract.deliveredCoverPreviewUrl,
              );
              const awaiting = hasDelivery && !isFinal;
              return (
                <li
                  key={contract.id}
                  className="rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  <div className="flex flex-wrap gap-5">
                    <DeliveredCoverPreview contract={contract} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="min-w-0 font-display text-lg font-bold text-navy dark:text-white">
                          <Link
                            href={`/novel/${encodeURIComponent(contract.novel.slug)}`}
                            className="transition hover:text-ice-deep dark:hover:text-ice-bright"
                          >
                            {contract.novel.title}
                          </Link>
                        </h3>
                        <StatusBadge
                          label={contractStatusLabel(t, contract.status)}
                          tone={contractStatusTone(contract.status)}
                        />
                      </div>
                      <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.mpWriter}: {contract.writer.displayName} ·{" "}
                        {t.studioRoleIllustrator}: {contract.illustrator.displayName} ·{" "}
                        {formatDate(contract.createdAt, lang)}
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
                        {[
                          { label: t.illPrice, value: contract.priceCoins },
                          { label: t.ctEscrowTotal, value: contract.escrow.total },
                          { label: t.ctEscrowHeld, value: contract.escrow.held },
                          { label: t.ctEscrowReleased, value: contract.escrow.released },
                          { label: t.ctEscrowRefunded, value: contract.escrow.refunded },
                        ].map((stat) => (
                          <div
                            key={stat.label}
                            className="min-w-0 rounded-xl bg-ice-soft/70 px-2 py-2 ring-1 ring-ice-deep/15 dark:bg-graphite/60 dark:ring-white/10"
                          >
                            <dt className="break-words text-[11px] font-semibold uppercase leading-snug tracking-wide text-ink/55 dark:text-white/55">
                              {stat.label}
                            </dt>
                            <dd className="font-display text-base font-extrabold text-navy dark:text-white">
                              {formatCount(stat.value, lang)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <StudioDealActions
                        refType="cover_contract"
                        id={contract.id}
                        status={contract.status}
                        onChanged={() => setReloadKey((k) => k + 1)}
                      />

                      {isIllustrator && !isFinal && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void contractAction(contract, "deliver");
                          }}
                          noValidate
                          className="mt-4 border-t border-ice-deep/10 pt-4 dark:border-white/10"
                        >
                          <label
                            className={labelClass}
                            htmlFor={`deliver-${contract.id}`}
                          >
                            {hasDelivery
                              ? t.illDeliverRevision
                              : t.illDeliverTitle}{" "}
                            — {t.illCoverUrl}
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <input
                              id={`deliver-${contract.id}`}
                              type="url"
                              value={deliverUrls[contract.id] ?? ""}
                              onChange={(e) =>
                                setDeliverUrls((prev) => ({
                                  ...prev,
                                  [contract.id]: e.target.value,
                                }))
                              }
                              className={`${inputClass} !mt-0 min-w-0 flex-1 basis-56`}
                              placeholder="https://…"
                            />
                            <button
                              type="submit"
                              disabled={busyKey === `deliver-${contract.id}`}
                              className={primaryButtonClass}
                            >
                              {busyKey === `deliver-${contract.id}`
                                ? t.submitting
                                : hasDelivery
                                  ? t.illDeliverRevision
                                  : t.illDeliverTitle}
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2">
                        {isWriter && awaiting && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey === `accept-${contract.id}`}
                              onClick={() => void contractAction(contract, "accept")}
                              className={primaryButtonClass}
                            >
                              {t.illAcceptCover}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `reject-${contract.id}`}
                              onClick={() => void contractAction(contract, "reject")}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-red-300 px-5 font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
                            >
                              {t.illRejectCover}
                            </button>
                          </>
                        )}
                        {!isFinal && (
                          <button
                            type="button"
                            disabled={busyKey === `cancel-${contract.id}`}
                            onClick={() => void contractAction(contract, "cancel")}
                            className={secondaryButtonClass}
                          >
                            {t.ctCancelContract}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </StudioSection>

      {/* Writer side: my cover jobs, bids, post a new one */}
      <StudioSection title={t.illMyJobs} subtitle={t.illMyJobsHint}>
        {myJobs === null ? (
          <LoadingCards count={2} />
        ) : myJobs.length === 0 ? (
          <EmptyState title={t.illMyJobsEmpty} />
        ) : (
          <ul className="space-y-4">
            {myJobs.map((job) => {
              const expanded = expandedJobId === job.id;
              const bids = bidsByJob[job.id];
              return (
                <li
                  key={job.id}
                  className="rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  {jobMeta(job)}
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => void onToggleBids(job)}
                      aria-expanded={expanded}
                      className={secondaryButtonClass}
                    >
                      {busyKey === `bids-${job.id}`
                        ? t.mpLoading
                        : expanded
                          ? t.illHideBids
                          : `${t.illViewBids} (${job.bidCount})`}
                    </button>
                  </div>
                  {expanded && bids && (
                    <div className="mt-4 border-t border-ice-deep/10 pt-4 dark:border-white/10">
                      {bids.length === 0 ? (
                        <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                          {t.mpNoBids}
                        </p>
                      ) : (
                        <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
                          {bids.map((bid) => (
                            <li key={bid.id} className="py-3.5">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                <span className="font-bold text-navy dark:text-white">
                                  {bid.bidder.displayName}
                                </span>
                                <span className="font-display font-extrabold text-ice-deep dark:text-ice-bright">
                                  {formatCount(bid.priceCoins, lang)} {t.coins}
                                </span>
                                <StatusBadge
                                  label={bidStatusLabel(t, bid.status)}
                                  tone={bidStatusTone(bid.status)}
                                />
                                <span className="text-[13px] font-medium text-ink/50 dark:text-white/50">
                                  {formatDate(bid.createdAt, lang)}
                                </span>
                              </div>
                              {bid.message && (
                                <p className="mt-1.5 text-sm leading-relaxed text-ink/75 dark:text-white/75">
                                  {bid.message}
                                </p>
                              )}
                              {job.status === "open" && bid.status === "pending" && (
                                <button
                                  type="button"
                                  disabled={busyKey === `accept-bid-${bid.id}`}
                                  onClick={() => void onAcceptBid(job, bid)}
                                  className={`${primaryButtonClass} mt-3`}
                                >
                                  {busyKey === `accept-bid-${bid.id}`
                                    ? t.submitting
                                    : t.mpAcceptBid}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-6 border-t border-ice-deep/10 pt-6 dark:border-white/10">
          <h3 className="font-display text-lg font-bold text-navy dark:text-white">
            {t.illPostJob}
          </h3>
          <p className="mb-4 mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {t.illPostJobHint}
          </p>
          {myNovelsError ? (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200">
              <p>
                {lang === "id"
                  ? "Daftar novelmu gagal dimuat, jadi form Pesan Cover belum bisa ditampilkan. Ini bukan berarti kamu tidak punya novel."
                  : "Your novel list failed to load, so the order-cover form cannot be shown yet. This does not mean you have no novels."}
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-red-800 px-4 text-sm font-bold text-white transition hover:bg-red-900"
              >
                {t.retry}
              </button>
            </div>
          ) : myNovels === null ? (
            <div role="status" aria-label={t.mpLoading} className="grid gap-3">
              <div aria-hidden="true" className="aks-skeleton h-11" />
              <div aria-hidden="true" className="aks-skeleton h-24" />
            </div>
          ) : (
            <>
              {myNovels.length > 0 && (
                <div className="mb-5">
                  <h4 className="text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                    {lang === "id" ? "Novelmu" : "Your novels"} ({myNovels.length})
                  </h4>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {myNovels.map((novel) => (
                      <li key={novel.id}>
                        <PendingLink
                          href={`/studio/novels/${encodeURIComponent(novel.slug)}`}
                          className="inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full bg-ice-soft px-4 text-sm font-extrabold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright"
                        >
                          <span className="min-w-0 break-words">{novel.title}</span>
                          <span aria-hidden="true">{" · "}</span>
                          <span>{lang === "id" ? "Pesan Cover" : "Order Cover"}</span>
                        </PendingLink>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <CoverJobForm
                novels={myNovels.map((n) => ({ slug: n.slug, title: n.title }))}
                showManageLink={false}
                onCreated={(job) => {
                  setMyJobs((prev) => [job, ...(prev ?? [])]);
                  setOpenJobs((prev) =>
                    (prev ?? []).some((j) => j.id === job.id) ? prev : [job, ...(prev ?? [])],
                  );
                }}
              />
            </>
          )}
        </div>
      </StudioSection>
    </div>
  );
}
