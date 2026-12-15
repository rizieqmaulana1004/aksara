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
  fetchIllustratorProfile,
  fetchMyNovels,
  rejectCoverContract,
  saveIllustratorProfile,
  type CoverBid,
  type CoverContract,
  type StudioNovel,
} from "@/lib/studio";
import { IllustratorRolePanel } from "./StudioRolePanels";
import { CoverJobForm } from "./CoverJobForm";
import { IllustratorUpload } from "./IllustratorUpload";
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
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
} from "./StudioUi";

const MAX_PORTFOLIO_URLS = 12;
const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim());

type Section = "queue" | "jobs" | "portfolio" | "myjobs";
const SECTIONS: Section[] = ["queue", "jobs", "portfolio", "myjobs"];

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
          className="flex aspect-[3/4] w-full items-center justify-center rounded-lg bg-ice-soft px-3 text-center text-xs font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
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
  const confirm = useConfirm();
  const tx = useCallback(
    (key: IstudioKey, vars?: Record<string, string | number>) =>
      istudioText(t as unknown as Record<string, unknown>, lang, key, vars),
    [t, lang],
  );
  const { user, loading: authLoading, refreshBalance } = useAuth();
  const [section, setSection] = useState<Section>("queue");

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("section");
    if (param && (SECTIONS as string[]).includes(param)) {
      setSection(param as Section);
    }
  }, []);

  function selectSection(next: Section) {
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
    ]);
    const [profile, open, mine, coverContracts, earnings, novels] = results;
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
    setOpenJobs(open.status === "fulfilled" ? open.value : []);
    setMyJobs(mine.status === "fulfilled" ? mine.value : []);
    setContracts(
      coverContracts.status === "fulfilled" ? coverContracts.value : [],
    );
    if (earnings.status === "fulfilled") {
      setIllustratorEarnings(earnings.value.byRole.illustrator);
    }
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
          <h3 className="min-w-0 font-display text-lg font-bold text-navy dark:text-white">
            <Link
              href={`/novel/${encodeURIComponent(job.novel.slug)}`}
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
        <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
          {`${t.mpWriter}: ${job.writer.displayName} · ${t.illBudget}: `}
          <span className="font-extrabold text-ice-deep dark:text-ice-bright">
            {`${formatCount(job.budgetCoins, lang)} ${t.coins}`}
          </span>
          {` · ${t.illBidsCount.replace("{count}", String(job.bidCount))} · ${formatDate(job.createdAt, lang)}`}
        </p>
        <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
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
            <span className="font-extrabold">{tx("istudio.brief")}: </span>
            {job.brief}
          </p>
        )}
        {job.styleNotes && (
          <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
            <span className="font-extrabold">{tx("istudio.styleNotes")}: </span>
            {job.styleNotes}
          </p>
        )}
      </>
    );
  }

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
        className="rounded-lg border border-ice-deep/15 p-5 dark:border-white/10"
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
                label={contractStatusLabel(t, contract.status, lang)}
                tone={contractStatusTone(contract.status)}
              />
            </div>
            <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
              {`${t.mpWriter}: ${contract.writer.displayName} · ${t.studioRoleIllustrator}: ${contract.illustrator.displayName}`}
            </p>
            <p
              className={`mt-1 text-sm font-bold ${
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
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 border-y border-ice-deep/10 py-3 dark:border-white/10">
              {[
                { label: t.illPrice, value: contract.priceCoins },
                { label: tx("istudio.escrowHeld"), value: contract.escrow.held },
                { label: t.ctEscrowReleased, value: contract.escrow.released },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                    {stat.label}
                  </dt>
                  <dd className="font-display text-base font-extrabold text-navy dark:text-white">
                    {`${formatCount(stat.value, lang)} ${t.coins}}`}
                  </dd>
                </div>
              ))}
            </dl>
            {contract.brief && (
              <p className="mt-3 text-sm leading-relaxed text-ink/85 dark:text-white/85">
                <span className="font-extrabold">{tx("istudio.brief")}: </span>
                {contract.brief}
              </p>
            )}
            {contract.styleNotes && (
              <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
                <span className="font-extrabold">{tx("istudio.styleNotes")}: </span>
                {contract.styleNotes}
              </p>
            )}
            {contract.rejectReason && !isFinal && (
              <p className="mt-3 rounded-lg bg-ice-soft px-3 py-2 text-sm leading-relaxed text-ink/85 dark:bg-ice/10 dark:text-white/85">
                <span className="font-extrabold">
                  {`${tx("istudio.lastRejectReason")}: `}
                </span>
                {contract.rejectReason}
              </p>
            )}
            <StudioDealActions
              refType="cover_contract"
              id={contract.id}
              status={contract.status}
              onChanged={() => setReloadKey((k) => k + 1)}
            />
            {isIllustrator && !isFinal && (
              <>
                {awaiting && (
                  <p className="mt-3 text-sm font-bold text-ice-deep dark:text-ice-bright">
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
                    className={primaryButtonClass}
                  >
                    {t.illAcceptCover}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `reject-${contract.id}` || revisionsLeft <= 0}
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
  }

  const navItems: { section: Section; label: string }[] = [
    { section: "queue", label: tx("istudio.navQueue") },
    { section: "jobs", label: tx("istudio.navJobs") },
    { section: "portfolio", label: tx("istudio.navPortfolio") },
    { section: "myjobs", label: tx("istudio.navMyJobs") },
  ];

  return (
    <div className="pb-4">
      {header}
      <p className="mt-3 max-w-2xl text-[13px] font-medium leading-relaxed text-ink/60 dark:text-white/60">
        {t.illEscrowNote}
      </p>
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="mt-8 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <nav aria-label={tx("istudio.navLabel")} className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {navItems.map((item) => {
              const current = item.section === section;
              return (
                <li key={item.section} className="shrink-0 lg:shrink">
                  <button
                    type="button"
                    aria-current={current ? "page" : undefined}
                    onClick={() => selectSection(item.section)}
                    className={`flex min-h-[44px] w-full items-center whitespace-nowrap rounded-lg px-3.5 text-left text-sm transition lg:whitespace-normal ${
                      current
                        ? "bg-ice-soft font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                        : "font-semibold text-ink/70 hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          {section === "queue" && (
            <section aria-label={tx("istudio.queueTitle")}>
              <h2 className="font-display text-lg font-bold text-navy dark:text-white">
                {tx("istudio.queueTitle")}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink/60 dark:text-white/60">
                {tx("istudio.queueHint")}
              </p>
              {earningsSummary && (
                <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3 border-y border-ice-deep/10 py-4 dark:border-white/10">
                  <div>
                    <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                      {tx("istudio.earningsTitle")} · {tx("istudio.earningsTotal")}
                    </dt>
                    <dd className="font-display text-xl font-extrabold text-ice-deep dark:text-ice-bright">
                      {formatCount(
                        illustratorEarnings ?? earningsSummary.releasedCoins,
                        lang,
                      )}{" "}
                      {t.coins}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                      {tx("istudio.earningsHeld")}
                    </dt>
                    <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                      {`${formatCount(earningsSummary.heldCoins, lang)} ${t.coins}}`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                      {tx("istudio.earningsActive")}
                    </dt>
                    <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                      {formatCount(earningsSummary.activeCount, lang)}
                    </dd>
                  </div>
                </dl>
              )}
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
                <ul className="mt-5 space-y-4">{myCommissions.map(contractCard)}</ul>
              )}

              {writerCommissions.length > 0 && (
                <div className="mt-10">
                  <h2 className="font-display text-lg font-bold text-navy dark:text-white">
                    {tx("istudio.writerSideTitle")}
                  </h2>
                  <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink/60 dark:text-white/60">
                    {tx("istudio.writerSideHint")}
                  </p>
                  <ul className="mt-5 space-y-4">
                    {writerCommissions.map(contractCard)}
                  </ul>
                </div>
              )}
            </section>
          )}

          {section === "jobs" && (
            <section aria-label={t.illOpenJobs}>
              <h2 className="font-display text-lg font-bold text-navy dark:text-white">
                {t.illOpenJobs}
              </h2>
              <div className="mt-4">
                <label className="text-sm font-bold text-ink/70 dark:text-white/70">
                  {t.studioFilterLanguage}
                  <select
                    value={jobLanguage}
                    onChange={(e) => setJobLanguage(e.target.value)}
                    className="ml-2 min-h-[44px] rounded-lg border border-ice-deep/25 bg-white px-2 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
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
                <ul className="mt-5 space-y-4">
                  {openJobs
                    .filter((job) => !jobLanguage || job.novel.language === jobLanguage)
                    .map((job) => {
                      const own = job.writer.id === userId;
                      const placed = placedBids.has(job.id);
                      return (
                        <li
                          key={job.id}
                          className="rounded-lg border border-ice-deep/15 p-5 dark:border-white/10"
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
            </section>
          )}

          {section === "portfolio" && (
            <section aria-label={t.illProfileTitle}>
              <h2 className="font-display text-lg font-bold text-navy dark:text-white">
                {t.illProfileTitle}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink/60 dark:text-white/60">
                {t.illProfileHint}
              </p>
              {!profileLoaded ? (
                <LoadingCards count={2} />
              ) : (
                <form onSubmit={onSaveProfile} noValidate className="mt-5">
                  <fieldset>
                    <legend className={labelClass}>{t.illPortfolioUrls}</legend>
                    <p className="mt-1 text-[13px] font-medium text-ink/55 dark:text-white/55">
                      {t.illPortfolioHint} {tx("istudio.portfolioOrderHint")}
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
                          <div className="flex shrink-0 flex-col">
                            <button
                              type="button"
                              aria-label={tx("istudio.moveUp", { n: i + 1 })}
                              disabled={i === 0}
                              onClick={() =>
                                setUrls((prev) => movePortfolioItem(prev, i, -1))
                              }
                              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-ice-deep/25 text-ice-deep transition hover:bg-ice-soft disabled:opacity-40 dark:border-white/20 dark:text-ice-bright dark:hover:bg-white/10"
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
                              className="mt-1 inline-flex h-11 w-11 items-center justify-center rounded-lg border border-ice-deep/25 text-ice-deep transition hover:bg-ice-soft disabled:opacity-40 dark:border-white/20 dark:text-ice-bright dark:hover:bg-white/10"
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
                              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-red-300 text-red-700 transition hover:bg-red-50 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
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
                        className="h-5 w-5 accent-[#0284c7]"
                      />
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
            </section>
          )}

          {section === "myjobs" && (
            <section aria-label={t.illMyJobs}>
              <h2 className="font-display text-lg font-bold text-navy dark:text-white">
                {t.illMyJobs}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink/60 dark:text-white/60">
                {t.illMyJobsHint}
              </p>
              {myJobs === null ? (
                <LoadingCards count={2} />
              ) : myJobs.length === 0 ? (
                <EmptyState title={t.illMyJobsEmpty} />
              ) : (
                <ul className="mt-5 space-y-4">
                  {myJobs.map((job) => {
                    const expanded = expandedJobId === job.id;
                    const bids = bidsByJob[job.id];
                    return (
                      <li
                        key={job.id}
                        className="rounded-lg border border-ice-deep/15 p-5 dark:border-white/10"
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
                                        {`${formatCount(bid.priceCoins, lang)} ${t.coins}}`}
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

              <div className="mt-8 border-t border-ice-deep/10 pt-6 dark:border-white/10">
                <h3 className="font-display text-lg font-bold text-navy dark:text-white">
                  {t.illPostJob}
                </h3>
                <p className="mb-4 mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
                  {t.illPostJobHint}
                </p>
                {myNovelsError ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200"
                  >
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
        </div>
      </div>

      {/* Role extras: portfolio + illustrator stats. */}
      <IllustratorRolePanel />
    </div>
  );
}
