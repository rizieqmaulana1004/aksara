"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Illustrator Studio — slim by direction (Clara, 2026-12-14): the
// illustrator just uploads images. Side-panel sections: commission
// queue (brief, deadline, escrow, upload draft/final, revision
// reason), open cover jobs + bidding, simple portfolio + rate /
// availability, and the writer side (my cover jobs, bids, post a
// job). Delivered covers show a watermarked preview to the writer;
// the final URL stays hidden until acceptance (server-redacted).

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { usableCoverUrl } from "@/lib/coverArt";
import { useAuth } from "@/lib/auth";
import {
  formatCount,
  useI18n,
  type Dict,
  type UiLanguage,
} from "@/lib/i18n";
import { humanizeKey } from "@/lib/apiShape";
import {
  fetchCoverJobsDetailed,
  fetchIllustratorContracts,
  type CoverJobDetailed,
} from "@/lib/illustratorApi";
import {
  deadlineState,
  istudioText,
  movePortfolioItem,
  sortCommissionQueue,
  summarizeIllustratorEarnings,
  type IllustratorContract,
  type IstudioKey,
} from "@/lib/illustratorStudio";
import {
  acceptCoverBid,
  acceptCoverContract,
  bidCoverJob,
  cancelCoverContract,
  fetchCoverJob,
  fetchCoverPreviewBlobUrl,
  fetchEarningsBreakdown,
  fetchEarningsSeries,
  type EarningsSeries,
  fetchIllustratorProfile,
  fetchMyNovels,
  rejectCoverContract,
  saveIllustratorProfile,
  type CoverBid,
  type CoverContract,
  type StudioNovel,
} from "@/lib/studio";
import { IllustratorRolePanel, StudioSubTabs } from "./StudioRolePanels";
import {
  CreatorStats,
  CreatorStudioFrame,
  CreatorWorkActions,
  CreatorWorkNav,
  CreatorHeadline,
  type CreatorTopTab,
} from "./CreatorStudioFrame";
import { fetchMyCoverOffers } from "@/lib/creatorOffersApi";
import type { CreatorOffer, CreatorWork } from "@/lib/creatorStudio";
import { fetchMyAchievements } from "@/lib/api";
import type { MyAchievements } from "@/lib/achievements";
import {
  resolveStudioSection,
  type StudioSectionKey,
} from "@/lib/studioShell";
import { CoverJobForm } from "./CoverJobForm";
import { IllustratorUpload } from "./IllustratorUpload";
import { CoverSketchPanel } from "./CoverSketchPanel";
import { StudioDealExtras } from "./StudioDealExtras";
import { TalentPackagesEditor } from "./TalentPackagesEditor";
import { withdrawCoverBid, type TalentPackage } from "@/lib/roleWorkflows";
import { PendingLink } from "./PendingLink";
import { StudioDealActions } from "./StudioDealActions";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  SuccessBox,
  bidStatusLabel,
  bidStatusTone,
  ghostButtonClass,
  languageName,
} from "./MarketplaceUi";
import {
  EmptyState,
  LoadingCards,
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  studioPageClass,
} from "./StudioUi";

const MAX_PORTFOLIO_URLS = 12;
const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim());

// Canonical StudioShell taxonomy; writer-side cover jobs are a
// Lowongan sub-tab, gallery/stats is Ruang Kerja, earnings has its
// own section (no longer buried in the queue).

function contractStatusLabel(
  t: Dict,
  status: string,
  lang: UiLanguage = "en",
): string {
  switch (status) {
    case "active":
      return t.ctStatusActive;
    case "delivered":
      return t.illStatusAwaiting;
    case "completed":
      return t.ctStatusCompleted;
    case "cancelled":
      return t.ctStatusCancelled;
    case "disputed":
      return t.ctStatusDisputed;
    default:
      return humanizeKey(status, lang);
  }
}

function contractStatusTone(
  status: string,
): "green" | "navy" | "ice" | "red" | "muted" {
  switch (status) {
    case "active":
      return "green";
    case "delivered":
      return "ice";
    case "completed":
      return "navy";
    case "disputed":
      return "red";
    default:
      return "muted";
  }
}

/**
 * Delivered cover figure. Before acceptance the writer only gets
 * the watermarked preview endpoint (auth required): fetch it with
 * Authorization and render via blob URL until acceptance unlocks
 * the final URL. The illustrator sees their own final directly.
 */
function DeliveredCoverPreview({ contract }: { contract: IllustratorContract }) {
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
          className="aspect-[3/4] w-full rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10"
        />
      ) : (
        <div
          role="status"
          className="flex aspect-[3/4] w-full items-center justify-center rounded-lg bg-ink/[0.04] px-3 text-center font-reader text-sm font-semibold text-ink/45 dark:bg-white/[0.06] dark:text-white/45"
        >
          {failed ? t.readerError : t.loadingChapter}
        </div>
      )}
      <figcaption className="aks-meta mt-1.5 text-center font-semibold">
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
  const confirm = useConfirm();
  const tx = useCallback(
    (key: IstudioKey, vars?: Record<string, string | number>) =>
      istudioText(t as unknown as Record<string, unknown>, lang, key, vars),
    [t, lang],
  );
  const { user, loading: authLoading, refreshBalance } = useAuth();
  const [section, setSection] = useState<StudioSectionKey>("queue");
  const [home, setHome] = useState(true);
  const [offers, setOffers] = useState<CreatorOffer[]>([]);
  const [series, setSeries] = useState<EarningsSeries | null>(null);
  const [achievements, setAchievements] = useState<MyAchievements | null>(null);
  const [jobsTab, setJobsTab] = useState<"open" | "mine" | "ordered">("open");

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("section");
    setSection(resolveStudioSection("illustrator", param));
    if (param) setHome(false);
    if (param === "myjobs") setJobsTab("mine");
  }, []);

  function selectSection(next: StudioSectionKey) {
    setHome(false);
    setSection(next);
    const url = new URL(window.location.href);
    url.searchParams.set("section", next);
    window.history.replaceState(null, "", url);
  }

  const [urls, setUrls] = useState<string[]>([""]);
  const [stylesText, setStylesText] = useState("");
  const [bio, setBio] = useState("");
  const [rateNote, setRateNote] = useState("");
  const [acceptingJobs, setAcceptingJobs] = useState(true);
  const [turnaroundDays, setTurnaroundDays] = useState("");
  const [packages, setPackages] = useState<TalentPackage[]>([]);
  const [availableFrom, setAvailableFrom] = useState("");
  const [weeklyHours, setWeeklyHours] = useState("");
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [illustratorEarnings, setIllustratorEarnings] = useState<number | null>(null);

  const [openJobs, setOpenJobs] = useState<CoverJobDetailed[] | null>(null);
  const [jobLanguage, setJobLanguage] = useState("");
  const [myJobs, setMyJobs] = useState<CoverJobDetailed[] | null>(null);
  const [contracts, setContracts] = useState<IllustratorContract[] | null>(null);
  const [myNovels, setMyNovels] = useState<StudioNovel[] | null>(null);
  const [myNovelsError, setMyNovelsError] = useState(false);

  const [biddingJobId, setBiddingJobId] = useState<string | null>(null);
  const [bidPrice, setBidPrice] = useState("");
  const [bidMessage, setBidMessage] = useState("");
  const [placedBids, setPlacedBids] = useState<ReadonlySet<string>>(new Set());
  const [placedBidIds, setPlacedBidIds] = useState<Record<string, string>>({});
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [bidsByJob, setBidsByJob] = useState<Record<string, CoverBid[]>>({});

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
      fetchCoverJobsDetailed(false),
      fetchCoverJobsDetailed(true),
      fetchIllustratorContracts(),
      fetchEarningsBreakdown(),
      fetchMyNovels(),
      fetchMyCoverOffers(),
      fetchEarningsSeries(90),
      fetchMyAchievements(),
    ]);
    const [profile, open, mine, coverContracts, earnings, novels, myOffers, earningsSeries, myAchievements] = results;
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
      setPackages(p?.packages ?? []);
      setAvailableFrom(p?.availableFrom ?? "");
      setWeeklyHours(p?.weeklyHours ? String(p.weeklyHours) : "");
      setProfileLoaded(true);
    }
    setOpenJobs(open.status === "fulfilled" ? open.value : []);
    setMyJobs(mine.status === "fulfilled" ? mine.value : []);
    setContracts(
      coverContracts.status === "fulfilled" ? coverContracts.value : [],
    );
    if (earnings.status === "fulfilled") {
      setIllustratorEarnings(earnings.value.byRole.illustrator);
    }
    if (myOffers.status === "fulfilled") setOffers(myOffers.value);
    if (earningsSeries.status === "fulfilled") setSeries(earningsSeries.value);
    if (myAchievements.status === "fulfilled") setAchievements(myAchievements.value);
    if (novels.status === "fulfilled") {
      setMyNovels(novels.value);
      setMyNovelsError(false);
    } else {
      setMyNovels(null);
      setMyNovelsError(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const header = <CreatorHeadline title={t.illTitle} iconPath="M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.586 7.586" />;

  const myCommissions = useMemo(
    () =>
      sortCommissionQueue(
        (contracts ?? []).filter((c) => user && c.illustrator.id === user.id),
      ),
    [contracts, user],
  );
  const writerCommissions = useMemo(
    () =>
      sortCommissionQueue(
        (contracts ?? []).filter(
          (c) => user && c.writer.id === user.id && c.illustrator.id !== user.id,
        ),
      ),
    [contracts, user],
  );
  const earningsSummary = useMemo(
    () =>
      user
        ? summarizeIllustratorEarnings(contracts ?? [], user.id)
        : null,
    [contracts, user],
  );

  if (authLoading) {
    return (
      <div className={studioPageClass}>
        {header}
        <LoadingCards count={3} />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className={studioPageClass}>
        {header}
        <LoginPrompt next="/studio/illustrator" />
      </div>
    );
  }

  const userId = user.id;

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
        packages,
        availableFrom: availableFrom || null,
        weeklyHours: weeklyHours ? Number(weeklyHours) : null,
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

  async function onPlaceBid(job: CoverJobDetailed) {
    setError(null);
    setNotice(null);
    const priceCoins = Number(bidPrice);
    if (!Number.isInteger(priceCoins) || priceCoins < 1) {
      setError(t.studioErrPriceCoins);
      return;
    }
    setBusyKey(`bid-${job.id}`);
    try {
      const bid = await bidCoverJob(job.id, { priceCoins, message: bidMessage });
      setPlacedBids((prev) => new Set(prev).add(job.id));
      setPlacedBidIds((prev) => ({ ...prev, [job.id]: bid.id }));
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

  async function onToggleBids(job: CoverJobDetailed) {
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

  async function onAcceptBid(job: CoverJobDetailed, bid: CoverBid) {
    if (!(await confirm(t.mpConfirmAcceptBid))) return;
    setError(null);
    setNotice(null);
    setBusyKey(`accept-bid-${bid.id}`);
    try {
      await acceptCoverBid(job.id, bid.id);
      void refreshBalance();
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

  function mergeContract(updated: CoverContract) {
    setContracts((prev) =>
      (prev ?? []).map((c) =>
        c.id === updated.id ? { ...c, ...updated } : c,
      ),
    );
  }

  async function contractAction(
    contract: IllustratorContract,
    action: "accept" | "reject" | "cancel",
  ) {
    setError(null);
    setNotice(null);
    if (action === "accept" && !(await confirm(t.illConfirmAcceptCover))) return;
    let rejectReason = "";
    if (action === "reject") {
      rejectReason = window.prompt(t.voiceRevisionReason) ?? "";
      if (rejectReason.trim().length < 3) return;
    }
    if (action === "cancel" && !(await confirm(t.ctConfirmCancel, { destructive: true }))) return;
    setBusyKey(`${action}-${contract.id}`);
    try {
      const updated =
        action === "accept"
          ? await acceptCoverContract(contract.id)
          : action === "reject"
            ? await rejectCoverContract(contract.id, rejectReason.trim())
            : await cancelCoverContract(contract.id);
      mergeContract(updated);
      if (action === "reject") {
        setContracts((prev) =>
          (prev ?? []).map((c) =>
            c.id === contract.id
              ? {
                  ...c,
                  rejectReason: rejectReason.trim(),
                  revisionCount: c.revisionCount + 1,
                }
              : c,
          ),
        );
      }
      void refreshBalance();
      setNotice(
        action === "accept"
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

  function deadlineLine(contract: IllustratorContract) {
    const state = deadlineState(contract.deadlineAt, new Date());
    if (state.kind === "none") return tx("istudio.noDeadline");
    const date = formatDate(contract.deadlineAt, lang);
    const relative =
      state.kind === "overdue"
        ? tx("istudio.deadlineOverdue", { days: state.days })
        : state.kind === "today"
          ? tx("istudio.deadlineToday")
          : tx("istudio.deadlineInDays", { days: state.days });
    return `${tx("istudio.deadline")} ${date} · ${relative}`;
  }

  function jobMeta(job: CoverJobDetailed) {
    return (
      <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="min-w-0 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
            <Link
              href={`/novel/${encodeURIComponent(job.novel.id)}`}
              className="transition hover:text-ice-deep dark:hover:text-ice-bright"
            >
              {job.novel.title}
            </Link>
          </h3>
          <StatusBadge
            label={
              job.status === "open"
                ? t.mpStatusOpen
                : job.status === "filled"
                  ? t.mpStatusFilled
                  : job.status === "cancelled"
                    ? t.mpStatusCancelled
                    : t.ctStatusCompleted
            }
            tone={job.status === "open" ? "green" : "muted"}
          />
        </div>
        <p className="aks-meta mt-1 font-semibold">
          {`${t.mpWriter}: ${job.writer.displayName} · ${t.illBudget}: `}
          <span className="font-semibold text-ice-deep dark:text-ice-bright">
            {`${formatCount(job.budgetCoins, lang)} ${t.coins}`}
          </span>
          {` · ${t.illBidsCount.replace("{count}", String(job.bidCount))} · ${formatDate(job.createdAt, lang)}`}
        </p>
        <p className="aks-meta mt-1 font-semibold">
          {job.deadlineDays
            ? tx("istudio.jobTerms", {
                days: job.deadlineDays,
                revisions: job.revisionsIncluded,
              })
            : tx("istudio.jobTermsNoDeadline", {
                revisions: job.revisionsIncluded,
              })}
        </p>
        {job.brief && (
          <p className="mt-3 text-sm leading-relaxed text-ink/85 dark:text-white/85">
            <span className="font-semibold">{tx("istudio.brief")}: </span>
            {job.brief}
          </p>
        )}
        {job.styleNotes && (
          <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
            <span className="font-semibold">{tx("istudio.styleNotes")}: </span>
            {job.styleNotes}
          </p>
        )}
      </>
    );
  }

  // One filled-blue action per screen: only the first cover waiting
  // for the writer's accept is primary; later ones are secondary.
  const firstAcceptId = [...myCommissions, ...writerCommissions].find(
    (c) =>
      c.writer.id === userId &&
      c.status === "delivered" &&
      Boolean(c.deliveredCoverUrl || c.deliveredCoverPreviewUrl),
  )?.id;

  function contractCard(contract: IllustratorContract) {
    const isWriter = contract.writer.id === userId;
    const isIllustrator = contract.illustrator.id === userId;
    const isFinal =
      contract.status === "completed" || contract.status === "cancelled";
    const hasDelivery = Boolean(
      contract.deliveredCoverUrl || contract.deliveredCoverPreviewUrl,
    );
    const awaiting = hasDelivery && !isFinal && contract.status === "delivered";
    const revisionsLeft = contract.revisionsIncluded - contract.revisionCount;
    return (
      <li
        key={contract.id}
        className="py-4"
      >
        <div className="flex flex-wrap gap-5">
          <DeliveredCoverPreview contract={contract} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="min-w-0 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
                <Link
                  href={`/novel/${encodeURIComponent(contract.novel.id)}`}
                  className="transition hover:text-ice-deep dark:hover:text-ice-bright"
                >
                  {contract.novel.title}
                </Link>
              </h3>
              <StatusBadge
                label={contractStatusLabel(t, contract.status, lang)}
                tone={contractStatusTone(contract.status)}
              />
            </div>
            <p className="aks-meta mt-1 font-semibold">
              {`${t.mpWriter}: ${contract.writer.displayName} · ${t.studioRoleIllustrator}: ${contract.illustrator.displayName}`}
            </p>
            <p
              className={`mt-1 text-sm font-semibold ${
                deadlineState(contract.deadlineAt, new Date()).kind === "overdue" &&
                !isFinal
                  ? "text-danger dark:text-danger-bright"
                  : "text-ink/60 dark:text-white/60"
              }`}
            >
              {deadlineLine(contract)}
              {contract.revisionsIncluded > 0 && (
                <>
                  {" · "}
                  {tx("istudio.revisions", {
                    used: contract.revisionCount,
                    included: contract.revisionsIncluded,
                  })}
                  {revisionsLeft <= 0 && !isFinal
                    ? ` · ${tx("istudio.revisionsExhausted")}`
                    : ""}
                </>
              )}
            </p>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 border-y aks-divider py-3">
              {[
                { label: t.illPrice, value: contract.priceCoins },
                { label: tx("istudio.escrowHeld"), value: contract.escrow.held },
                { label: t.ctEscrowReleased, value: contract.escrow.released },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="aks-stat-label">
                    {stat.label}
                  </dt>
                  <dd className="aks-stat-num mt-0.5 !text-lg">
                    {`${formatCount(stat.value, lang)} ${t.coins}`}
                  </dd>
                </div>
              ))}
            </dl>
            {contract.brief && (
              <p className="mt-3 text-sm leading-relaxed text-ink/85 dark:text-white/85">
                <span className="font-semibold">{tx("istudio.brief")}: </span>
                {contract.brief}
              </p>
            )}
            {contract.styleNotes && (
              <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
                <span className="font-semibold">{tx("istudio.styleNotes")}: </span>
                {contract.styleNotes}
              </p>
            )}
            {contract.rejectReason && !isFinal && (
              <p className="mt-3 border-l-[3px] border-ice-calm bg-ice-soft/60 px-3 py-2 text-sm leading-relaxed text-ink/85 dark:border-ice dark:bg-ice/10 dark:text-white/85">
                <span className="font-semibold">
                  {`${tx("istudio.lastRejectReason")}: `}
                </span>
                {contract.rejectReason}
              </p>
            )}
            <CoverSketchPanel
              contract={contract}
              isWriter={isWriter}
              isIllustrator={isIllustrator}
              onChanged={() => setReloadKey((k) => k + 1)}
            />
            <StudioDealExtras
              refType="cover_contract"
              dealId={contract.id}
              currentUserId={userId}
              active={contract.status === "active" || contract.status === "delivered"}
            />
            <StudioDealActions
              refType="cover_contract"
              id={contract.id}
              status={contract.status}
              onChanged={() => setReloadKey((k) => k + 1)}
            />
            {isIllustrator && !isFinal && (
              <>
                {awaiting && (
                  <p className="mt-3 text-sm font-semibold text-ice-deep dark:text-ice-bright">
                    {tx("istudio.deliveredWaiting")}
                  </p>
                )}
                <IllustratorUpload
                  contractId={contract.id}
                  hasDelivery={hasDelivery}
                  onDelivered={(updated) => {
                    mergeContract(updated);
                    setNotice(t.illDeliveredMsg);
                  }}
                />
              </>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {isWriter && awaiting && (
                <>
                  <button
                    type="button"
                    disabled={busyKey === `accept-${contract.id}`}
                    onClick={() => void contractAction(contract, "accept")}
                    className={
                      contract.id === firstAcceptId
                        ? primaryButtonClass
                        : secondaryButtonClass
                    }
                  >
                    {t.illAcceptCover}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `reject-${contract.id}` || revisionsLeft <= 0}
                    onClick={() => void contractAction(contract, "reject")}
                    className="aks-btn-danger"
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
                  className={ghostButtonClass}
                >
                  {t.ctCancelContract}
                </button>
              )}
            </div>
          </div>
        </div>
      </li>
    );
  }

  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const topTab: CreatorTopTab = home ? "home" : section === "earnings" ? "stats" : "work";
  const goTopTab = (next: CreatorTopTab) => {
    if (next === "home") { setHome(true); setSection("queue"); }
    else if (next === "stats") selectSection("earnings");
    else selectSection("queue");
  };
  const activeCommissions = myCommissions.filter((c) => c.status === "active" || c.status === "delivered");
  const monthPrefix = new Intl.DateTimeFormat("en-CA", { timeZone: series?.timezone ?? "Asia/Jakarta", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const monthEarnings = series ? series.points.filter((pt) => pt.date.startsWith(monthPrefix)).reduce((sum, pt) => sum + (pt.byCategory.illustrator ?? 0), 0) : 0;
  const gelar = achievements?.items.filter((i) => i.category === "ilustrator" && i.unlocked).sort((a, b) => b.tier - a.tier)[0];
  const works: CreatorWork[] = myCommissions.map((c) => ({ novelId: c.novel.id, title: c.novel.title, status: c.status, earningsCoins: c.escrow.released, createdAt: c.createdAt }));
  const workNav = topTab === "work" ? (
    <>
      <CreatorWorkActions
        workIconPath="M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"
        onNewJob={() => { setJobsTab("open"); selectSection("jobs"); }}
        onWorkStudio={() => selectSection("workspace")}
      />
      <CreatorWorkNav
        label={L("Bagian pekerjaan", "Job sections")}
        items={[
          { key: "queue", label: L("Antrean Cover", "Cover Queue"), badge: activeCommissions.length, active: section === "queue", onClick: () => selectSection("queue") },
          { key: "workspace", label: L("Studio Kerja", "Work Studio"), active: section === "workspace", onClick: () => selectSection("workspace") },
          { key: "jobs", label: L("Lowongan & Kontrak", "Jobs & Contracts"), active: section === "jobs", onClick: () => selectSection("jobs") },
          { key: "profile", label: L("Profil & Portofolio", "Profile & Portfolio"), active: section === "profile", onClick: () => selectSection("profile") },
        ]}
      />
    </>
  ) : undefined;

  return (
    <CreatorStudioFrame
      title={t.illTitle}
      iconPath="M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.586 7.586"
      topTab={topTab}
      onTopTab={goTopTab}
      belowTabs={workNav}
    >
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="mt-6 min-w-0">

          {home && (
            <section aria-label={L("Beranda", "Home")} className="aks-page-in">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold text-ink dark:text-white">{L(`Halo, ${user.displayName}`, `Hi, ${user.displayName}`)}</h2>
                {gelar && <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">{lang === "id" ? gelar.titleId : gelar.titleEn}</span>}
              </div>
              <div className="aks-stagger aks-stagger-in mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { label: L("Antrean cover", "Cover queue"), value: formatCount(activeCommissions.length, lang), hint: L("komisi berjalan", "active commissions"), onClick: () => selectSection("queue") },
                  { label: L("Kontrak aktif", "Active contracts"), value: formatCount(activeCommissions.length, lang), hint: L("cover", "covers"), onClick: () => selectSection("queue") },
                  { label: L("Pendapatan bulan ini", "Earnings this month"), value: formatCount(monthEarnings, lang), hint: t.coins, onClick: () => selectSection("earnings") },
                  { label: L("Gelar", "Title"), value: gelar ? (lang === "id" ? gelar.titleId : gelar.titleEn) : "—", hint: gelar ? `${L("tingkat", "tier")} ${gelar.tier}` : L("belum ada", "none yet"), onClick: () => selectSection("profile") },
                ].map((card) => (
                  <button key={card.label} type="button" onClick={card.onClick} className="aks-card aks-card-pad-compact text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]">
                    <span className="aks-stat-label block">{card.label}</span>
                    <span className="aks-stat-num mt-1 block break-words">{card.value}</span>
                    <span className="aks-meta mt-0.5 block">{card.hint}</span>
                  </button>
                ))}
              </div>
              {activeCommissions.length > 0 && (
                <div className="aks-stagger aks-stagger-in mt-6 grid gap-3 md:grid-cols-2">
                  {activeCommissions.slice(0, 4).map((c) => (
                    <button key={c.id} type="button" onClick={() => selectSection("queue")} className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]">
                      <span className="block truncate font-reader text-[18px] font-bold text-ink dark:text-white">{c.novel.title}</span>
                      <span className="aks-meta mt-2 block">{`${contractStatusLabel(t, c.status, lang)} · ${deadlineLine(c)}`}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {!home && section === "queue" && (
            <section aria-label={tx("istudio.queueTitle")}>
              <h2 className="aks-h2">
                {tx("istudio.queueTitle")}
              </h2>
              <p className="aks-meta mt-1 max-w-xl">
                {tx("istudio.queueHint")}
              </p>
              {contracts === null ? (
                <LoadingCards count={2} />
              ) : myCommissions.length === 0 ? (
                <EmptyState
                  title={tx("istudio.queueEmpty")}
                  hint={tx("istudio.queueEmptyHint")}
                  action={
                    <button
                      type="button"
                      onClick={() => selectSection("jobs")}
                      className={primaryButtonClass}
                    >
                      {tx("istudio.navJobs")}
                    </button>
                  }
                />
              ) : (
                <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">{myCommissions.map(contractCard)}</ul>
              )}

            </section>
          )}

          {section === "jobs" && (
            <>
            <StudioSubTabs
              idPrefix="illustrator-jobs"
              label={lang === "id" ? "Lowongan cover" : "Cover jobs"}
              tabs={[
                { key: "open" as const, label: tx("istudio.navJobs") },
                { key: "mine" as const, label: tx("istudio.navMyJobs") },
                {
                  key: "ordered" as const,
                  label: tx("istudio.writerSideTitle"),
                },
              ]}
              active={jobsTab}
              onChange={setJobsTab}
            />
            {jobsTab === "ordered" && (
              <section aria-label={tx("istudio.writerSideTitle")} className="mt-5">
                <p className="aks-meta max-w-xl">
                  {tx("istudio.writerSideHint")}
                </p>
                {writerCommissions.length === 0 ? (
                  <EmptyState
                    title={tx("istudio.queueEmpty")}
                    hint={tx("istudio.writerSideHint")}
                  />
                ) : (
                  <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                    {writerCommissions.map(contractCard)}
                  </ul>
                )}
              </section>
            )}
            {jobsTab === "open" && (
            <section aria-label={t.illOpenJobs} className="mt-5">
              <h2 className="aks-h2">
                {t.illOpenJobs}
              </h2>
              <div className="mt-4">
                <label className="text-sm font-semibold text-ink/70 dark:text-white/70">
                  {t.studioFilterLanguage}
                  <select
                    value={jobLanguage}
                    onChange={(e) => setJobLanguage(e.target.value)}
                    className="ml-2 min-h-[40px] rounded-lg border border-ink/15 bg-white px-2 font-semibold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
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
                <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                  {openJobs
                    .filter((job) => !jobLanguage || job.novel.language === jobLanguage)
                    .map((job) => {
                      const own = job.writer.id === userId;
                      const placed = placedBids.has(job.id);
                      return (
                        <li
                          key={job.id}
                          className="py-4"
                        >
                          {jobMeta(job)}
                          <div className="mt-4">
                            {own ? (
                              <p className="aks-meta font-semibold">
                                {t.illOwnJob}
                              </p>
                            ) : placed ? (
                              <div className="flex flex-wrap items-center gap-3">
                                <p className="text-sm font-semibold text-ice-deep dark:text-ice-bright">
                                  {t.mpBidSubmitted}
                                </p>
                                {placedBidIds[job.id] && (
                                  <button
                                    type="button"
                                    className={secondaryButtonClass}
                                    disabled={busyKey === `withdraw-${job.id}`}
                                    onClick={async () => {
                                      setBusyKey(`withdraw-${job.id}`);
                                      setError(null);
                                      try {
                                        await withdrawCoverBid(job.id, placedBidIds[job.id]);
                                        setPlacedBids((prev) => {
                                          const next = new Set(prev);
                                          next.delete(job.id);
                                          return next;
                                        });
                                        setPlacedBidIds((prev) => {
                                          const next = { ...prev };
                                          delete next[job.id];
                                          return next;
                                        });
                                        setNotice(lang === "id" ? "Tawaranmu ditarik." : "Your bid was withdrawn.");
                                      } catch (err) {
                                        setError(studioErrorMessage(t, err));
                                      } finally {
                                        setBusyKey(null);
                                      }
                                    }}
                                  >
                                    {lang === "id" ? "Tarik tawaran" : "Withdraw bid"}
                                  </button>
                                )}
                              </div>
                            ) : biddingJobId === job.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void onPlaceBid(job);
                                }}
                                noValidate
                                className="grid gap-4 border-t aks-divider pt-4 sm:grid-cols-[180px_1fr]"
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
                                    className={ghostButtonClass}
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
                                className={secondaryButtonClass}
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
            </section>
            )}
          {jobsTab === "mine" && (
            <section aria-label={t.illMyJobs} className="mt-5">
              <h2 className="aks-h2">
                {t.illMyJobs}
              </h2>
              <p className="aks-meta mt-1 max-w-xl">
                {t.illMyJobsHint}
              </p>
              {myJobs === null ? (
                <LoadingCards count={2} />
              ) : myJobs.length === 0 ? (
                <EmptyState title={t.illMyJobsEmpty} />
              ) : (
                <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                  {myJobs.map((job) => {
                    const expanded = expandedJobId === job.id;
                    const bids = bidsByJob[job.id];
                    return (
                      <li
                        key={job.id}
                        className="py-4"
                      >
                        {jobMeta(job)}
                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() => void onToggleBids(job)}
                            aria-expanded={expanded}
                            className={ghostButtonClass}
                          >
                            {busyKey === `bids-${job.id}`
                              ? t.mpLoading
                              : expanded
                                ? t.illHideBids
                                : `${t.illViewBids} (${job.bidCount})`}
                          </button>
                        </div>
                        {expanded && bids && (
                          <div className="mt-4 border-t aks-divider pt-4">
                            {bids.length === 0 ? (
                              <p className="aks-meta font-semibold">
                                {t.mpNoBids}
                              </p>
                            ) : (
                              <ul className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                                {bids.map((bid, bidIndex) => (
                                  <li key={bid.id} className="py-3.5">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                      <span className="font-reader text-[16px] font-semibold text-ink dark:text-white">
                                        {bid.bidder.displayName}
                                      </span>
                                      <span className="font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
                                        {`${formatCount(bid.priceCoins, lang)} ${t.coins}`}
                                      </span>
                                      <StatusBadge
                                        label={bidStatusLabel(t, bid.status)}
                                        tone={bidStatusTone(bid.status)}
                                      />
                                      <span className="aks-meta">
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
                                        className={`${
                                          bidIndex ===
                                          bids.findIndex(
                                            (row) => row.status === "pending",
                                          )
                                            ? primaryButtonClass
                                            : secondaryButtonClass
                                        } mt-3`}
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

              <div className="mt-8 border-t aks-divider pt-6">
                <h3 className="aks-h2">
                  {t.illPostJob}
                </h3>
                <p className="aks-meta mb-4 mt-1">
                  {t.illPostJobHint}
                </p>
                {myNovelsError ? (
                  <div
                    role="alert"
                    className="border-l-[3px] border-danger bg-danger-soft px-4 py-3 font-semibold text-danger dark:border-danger-bright dark:bg-danger/10 dark:text-danger-bright"
                  >
                    <p>
                      {lang === "id"
                        ? "Daftar novelmu gagal dimuat, jadi form Pesan Cover belum bisa ditampilkan. Ini bukan berarti kamu tidak punya novel."
                        : "Your novel list failed to load, so the order-cover form cannot be shown yet. This does not mean you have no novels."}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReloadKey((k) => k + 1)}
                      className="aks-btn-secondary mt-3"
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
                  <CoverJobForm
                    novels={myNovels.map((n) => ({ slug: n.slug, title: n.title }))}
                    showManageLink={false}
                    onCreated={() => {
                      // Reload so deadline/revision terms come from
                      // the server, not a guessed default.
                      setReloadKey((k) => k + 1);
                    }}
                  />
                )}
              </div>
            </section>
          )}

            </>
          )}

          {section === "profile" && (
            <section aria-label={t.illProfileTitle}>
              <h2 className="aks-h2">
                {t.illProfileTitle}
              </h2>
              <p className="aks-meta mt-1 max-w-xl">
                {t.illProfileHint}
              </p>
              {!profileLoaded ? (
                <LoadingCards count={2} />
              ) : (
                <form onSubmit={onSaveProfile} noValidate className="mt-5">
                  <fieldset>
                    <legend className={labelClass}>{t.illPortfolioUrls}</legend>
                    <p className="mt-1 aks-meta">
                      {`${t.illPortfolioHint} ${tx("istudio.portfolioOrderHint")}`}
                    </p>
                    <div className="mt-3 space-y-3">
                      {urls.map((url, i) => (
                        <div key={i} className="flex items-center gap-2">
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
                              className="flex aspect-[3/4] w-14 shrink-0 items-center justify-center rounded-lg bg-ink/[0.04] font-reader text-lg font-semibold text-ink/40 ring-1 ring-ink/10 dark:bg-white/10 dark:text-white/40 dark:ring-white/10"
                            >
                              {i + 1}
                            </span>
                          )}
                          <label className="sr-only" htmlFor={`ill-url-${i}`}>
                            {`${t.illPortfolioUrls} ${i + 1}`}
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
                          <div className="flex shrink-0 flex-col">
                            <button
                              type="button"
                              aria-label={tx("istudio.moveUp", { n: i + 1 })}
                              disabled={i === 0}
                              onClick={() =>
                                setUrls((prev) => movePortfolioItem(prev, i, -1))
                              }
                              className="aks-icon-btn text-ice-deep dark:text-ice-bright"
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
                                <path d="M6 15l6-6 6 6" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              aria-label={tx("istudio.moveDown", { n: i + 1 })}
                              disabled={i === urls.length - 1}
                              onClick={() =>
                                setUrls((prev) => movePortfolioItem(prev, i, 1))
                              }
                              className="aks-icon-btn mt-1 text-ice-deep dark:text-ice-bright"
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
                                <path d="M6 9l6 6 6-6" />
                              </svg>
                            </button>
                          </div>
                          {urls.length > 1 && (
                            <button
                              type="button"
                              aria-label={`${t.illRemoveUrl} ${i + 1}`}
                              onClick={() =>
                                setUrls((prev) => prev.filter((_, j) => j !== i))
                              }
                              className="aks-icon-btn shrink-0 text-danger dark:text-danger-bright"
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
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
                        className={`${ghostButtonClass} mt-3`}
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
                      <p className="mt-1.5 aks-meta">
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
                      <label htmlFor="ill-rate" className={labelClass}>
                        {t.profileRateNote}
                      </label>
                      <input
                        id="ill-rate"
                        value={rateNote}
                        onChange={(e) => setRateNote(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="ill-turnaround" className={labelClass}>
                        {t.profileTurnaround}
                      </label>
                      <input
                        id="ill-turnaround"
                        type="number"
                        min={1}
                        max={365}
                        value={turnaroundDays}
                        onChange={(e) => setTurnaroundDays(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <label className="flex min-h-[48px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
                      <input
                        type="checkbox"
                        checked={acceptingJobs}
                        onChange={(e) => setAcceptingJobs(e.target.checked)}
                        className="h-5 w-5 accent-[#0369a1]"
                      />
                      {t.talentAccepting}
                    </label>
                  </div>
                  <div className="mt-6">
                    <TalentPackagesEditor
                      idPrefix="illustrator"
                      packages={packages}
                      onPackagesChange={setPackages}
                      availability={{ availableFrom, weeklyHours }}
                      onAvailabilityChange={(next) => {
                        setAvailableFrom(next.availableFrom);
                        setWeeklyHours(next.weeklyHours);
                      }}
                    />
                  </div>
                  <div className="mt-6">
                    <button type="submit" disabled={savingProfile} className={primaryButtonClass}>
                      {savingProfile ? t.studioSaving : t.illSaveProfile}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* Ruang Kerja: gallery + stats, tabbed inside. */}
          {section === "workspace" && (
            <IllustratorRolePanel className="mt-0 !border-t-0 !pt-0" />
          )}

          {!home && section === "earnings" && (
            <CreatorStats
              category="illustrator"
              roleLabelId="ilustrator"
              roleLabelEn="Illustrator"
              totalEarnings={illustratorEarnings ?? earningsSummary?.releasedCoins ?? 0}
              series={series}
              offers={offers}
              works={works}
            />
          )}
        </div>
    </CreatorStudioFrame>
  );
}
