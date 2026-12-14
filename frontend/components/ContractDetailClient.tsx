"use client";

// Contract detail: terms snapshot, escrow view, milestones, and role-based
// actions — translator delivers chapters; writer accepts/rejects
// milestones, completes, charges retainer; either party cancels/disputes;
// both can rate once the contract is completed.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, relativeTime, useI18n } from "@/lib/i18n";
import {
  acceptMilestone,
  cancelContract,
  chargeRetainer,
  completeContract,
  deliverChapter,
  disputeContract,
  fetchContract,
  rateContract,
  rejectMilestone,
  type Contract,
  type Milestone,
  type RejectCategory,
} from "@/lib/marketplace";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  SuccessBox,
  contractStatusLabel,
  contractStatusTone,
  inputClass,
  labelClass,
  languageName,
  marketplaceErrorMessage,
  milestoneStatusLabel,
  milestoneStatusTone,
  primaryButtonClass,
  schemeLabel,
  secondaryButtonClass,
  termsText,
  typeLabel,
} from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import { TranslatorWorkbench } from "./TranslatorWorkbench";
import { ContractMessages } from "./ContractMessages";

export function ContractDetailClient({ contractId }: { contractId: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, refreshBalance } = useAuth();

  const [contract, setContract] = useState<Contract | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // Action succeeded but the refetch failed: keep showing the
  // contract with a "don't repeat the action" warning instead of
  // replacing the page with a load-error + retry that reads as
  // "the action failed, try it again".
  const [reloadWarning, setReloadWarning] = useState<string | null>(null);
  const identity = `${user?.id ?? "anon"}:${contractId}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;

  // Deliver form
  const [chapterNumber, setChapterNumber] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");
  const [chapterBody, setChapterBody] = useState("");

  // Reject-with-reason form (per milestone)
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectCategory, setRejectCategory] = useState<RejectCategory>("accuracy");

  // Rating form
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");

  const load = useCallback(
    async (opts?: { keepOnError?: boolean }): Promise<boolean> => {
      const forIdentity = identityRef.current;
      if (!opts?.keepOnError) {
        setLoadError(null);
        setNotFound(false);
        setNeedsLogin(false);
      }
      try {
        const fresh = await fetchContract(contractId);
        if (identityRef.current !== forIdentity) return false;
        setContract(fresh);
        setLoadError(null);
        setReloadWarning(null);
        return true;
      } catch (err) {
        if (identityRef.current !== forIdentity) return false;
        if (opts?.keepOnError) {
          // Caller (post-action reload) reports this itself; the
          // already-loaded contract stays on screen.
          return false;
        }
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          setNotFound(true);
        } else if (err instanceof ApiError && err.status === 401) {
          setNeedsLogin(true);
        } else {
          setLoadError(marketplaceErrorMessage(t, err));
        }
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contractId, reloadKey],
  );

  const resetIdentityRef = useRef(identity);
  useEffect(() => {
    if (resetIdentityRef.current !== identity) {
      resetIdentityRef.current = identity;
      setContract(null);
      setSuccess(null);
      setActionError(null);
      setReloadWarning(null);
    }
    void load();
  }, [identity, load]);

  if (authLoading || (!contract && !loadError && !notFound && !needsLogin)) {
    return (
      <div className="mx-auto max-w-2xl py-14" aria-label={t.mpLoading}>
        <div aria-hidden="true" className="aks-skeleton h-10 w-2/3" />
        <div aria-hidden="true" className="aks-skeleton mt-5 h-48" />
        <p className="mt-6 text-center font-semibold text-ink/60 dark:text-white/60">{t.mpLoading}</p>
      </div>
    );
  }
  if (needsLogin || !user) {
    return <LoginPrompt next={`/contracts/${contractId}`} />;
  }
  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="aks-section-title">{t.ctNotFound}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <PendingLink href="/contracts" className="aks-btn-primary">
            {t.ctBackToContracts}
          </PendingLink>
          <PendingLink href="/studio" className="aks-btn-secondary">
            {t.studioBackToStudio}
          </PendingLink>
        </div>
      </div>
    );
  }
  if (loadError || !contract) {
    return (
      <div className="py-8 sm:py-10">
        <ErrorBox message={loadError ?? t.mpLoadError} onRetry={() => setReloadKey((k) => k + 1)} />
      </div>
    );
  }

  const isWriter = user.id === contract.writer.id;
  const isWorker = user.id === contract.worker.id;
  const isActive = contract.status === "active";
  const terms = termsText(t, contract, lang);
  const milestones = [...contract.milestones].sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
  const acceptedCount = milestones.filter((m) => m.status === "accepted").length;
  const releasedPercent =
    contract.escrow.total > 0
      ? Math.min(100, Math.round((contract.escrow.released / contract.escrow.total) * 100))
      : 0;
  const hasRetainer =
    contract.retainerCoinsPerMonth !== null && contract.retainerCoinsPerMonth > 0;

  /** Run an action, then refetch so escrow/milestones reflect the server. */
  async function runAction(
    key: string,
    action: () => Promise<string | null>,
    moneyMoved = false,
  ) {
    const forIdentity = identityRef.current;
    setBusy(key);
    setActionError(null);
    setSuccess(null);
    setReloadWarning(null);
    let message: string | null;
    try {
      message = await action();
    } catch (err) {
      if (identityRef.current === forIdentity) {
        setActionError(marketplaceErrorMessage(t, err));
        setBusy(null);
      }
      return;
    }
    // The action itself succeeded from here on. A failed refetch
    // must never be presented as a failed action inviting a retry
    // of e.g. a retainer charge or milestone acceptance.
    if (identityRef.current !== forIdentity) return;
    if (message) setSuccess(message);
    if (moneyMoved) void refreshBalance();
    const reloaded = await load({ keepOnError: true });
    if (identityRef.current === forIdentity) {
      if (!reloaded) {
        setReloadWarning(
          lang === "id"
            ? "Aksi berhasil, tapi tampilan gagal dimuat ulang. Jangan ulangi aksinya — muat ulang halaman ini saja untuk melihat keadaan terbaru."
            : "The action succeeded, but the view failed to reload. Do not repeat the action — just reload this page to see the latest state.",
        );
      }
      setBusy(null);
    }
  }

  async function onDeliver(e: FormEvent) {
    e.preventDefault();
    if (!contract) return;
    const number = Number(chapterNumber);
    if (!Number.isInteger(number) || number < 1 || !chapterTitle.trim() || !chapterBody.trim()) {
      setActionError(t.ctErrDeliver);
      return;
    }
    await runAction("deliver", async () => {
      await deliverChapter(contract.id, {
        chapterNumber: number,
        title: chapterTitle,
        body: chapterBody,
      });
      setChapterNumber("");
      setChapterTitle("");
      setChapterBody("");
      return t.ctDeliveredMsg;
    });
  }

  function onMilestone(milestone: Milestone, kind: "accept" | "reject") {
    if (!contract) return;
    void runAction(
      `milestone-${milestone.id}`,
      async () => {
        if (kind === "accept") await acceptMilestone(contract.id, milestone.id);
        else {
          await rejectMilestone(contract.id, milestone.id, rejectReason.trim(), rejectCategory);
          setRejectingId(null);
          setRejectReason("");
        }
        return null;
      },
      kind === "accept",
    );
  }

  function onComplete() {
    if (!contract || !window.confirm(t.ctConfirmComplete)) return;
    void runAction("complete", async () => {
      await completeContract(contract.id);
      return null;
    }, true);
  }

  function onCancel() {
    if (!contract || !window.confirm(t.ctConfirmCancel)) return;
    void runAction("cancel", async () => {
      await cancelContract(contract.id);
      return null;
    }, true);
  }

  function onDispute() {
    if (!contract || !window.confirm(t.ctConfirmDispute)) return;
    void runAction("dispute", async () => {
      await disputeContract(contract.id);
      return null;
    });
  }

  function onChargeRetainer() {
    if (!contract) return;
    void runAction(
      "retainer",
      async () => {
        const result = await chargeRetainer(contract.id);
        return result.alreadyPaid ? t.ctRetainerAlreadyPaid : t.ctRetainerCharged;
      },
      true,
    );
  }

  async function onRate(e: FormEvent) {
    e.preventDefault();
    if (!contract) return;
    await runAction("rate", async () => {
      await rateContract(contract.id, stars, ratingComment);
      return t.ctRateThanks;
    });
  }

  return (
    <div className="py-8 sm:py-10">
      <nav aria-label={t.ctBackToContracts} className="flex flex-wrap gap-2">
        <PendingLink href="/contracts" className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/10">
          ← {t.ctBackToContracts}
        </PendingLink>
        <PendingLink href="/studio" className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/10">
          {t.studioBackToStudio}
        </PendingLink>
      </nav>

      <section className="mt-4 border-b-2 border-ice-deep/70 pb-7 text-ink dark:border-ice-bright/60 dark:text-white">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={typeLabel(t, contract.type)} tone="ice" />
          <StatusBadge label={schemeLabel(t, contract.scheme)} tone="ice" />
          <StatusBadge
            label={contractStatusLabel(t, contract.status)}
            tone={contractStatusTone(contract.status)}
          />
        </div>
        <h1 className="mt-3 break-words font-display text-[32px] font-extrabold leading-[1.1] tracking-tight text-balance sm:text-5xl">
          <Link href={`/novel/${contract.novel.slug}`} className="hover:text-ice-deep dark:hover:text-ice-bright">
            {contract.novel.title}
          </Link>
        </h1>
        <p className="mt-2 text-ink/85 dark:text-white/85">
          {languageName(contract.sourceLanguage, lang)}
          {contract.targetLanguage ? ` → ${languageName(contract.targetLanguage, lang)}` : ""} ·{" "}
          {contract.chaptersCount} {t.chapters} · {t.ctProgress}: {acceptedCount}/
          {contract.chaptersCount}
        </p>
        <p className="mt-2 text-sm text-ink/75 dark:text-white/75">
          {t.mpWriter}: {contract.writer.displayName} ·{" "}
          {contract.type === "editor" ? t.mpTypeEditor : t.mpTranslator}:{" "}
          {contract.worker.displayName}
          {isWriter ? ` · ${t.ctYouWriter}` : isWorker ? ` · ${t.ctYouWorker}` : ""}
        </p>
        {contract.translatedNovel && (
          <p className="mt-2 text-sm">
            {t.ctTranslatedNovel}:{" "}
            <Link
              href={`/novel/${contract.translatedNovel.slug}`}
              className="font-semibold text-ice-deep dark:text-ice-bright hover:underline"
            >
              {contract.translatedNovel.title}
            </Link>
          </p>
        )}
      </section>

      {success && <SuccessBox message={success} />}
      {reloadWarning && (
        <div role="alert" className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p>{reloadWarning}</p>
          <button
            type="button"
            onClick={() => void load({ keepOnError: true }).then((ok) => {
              if (ok) setReloadWarning(null);
            })}
            className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-white px-4 font-extrabold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100 dark:bg-white/10 dark:text-amber-100 dark:ring-amber-400/40"
          >
            {lang === "id" ? "Muat Ulang Tampilan Saja" : "Reload View Only"}
          </button>
        </div>
      )}
      {actionError && <ErrorBox message={actionError} />}

      <div className="mt-6 grid min-w-0 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="aks-card p-6 sm:p-7">
          <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.ctTerms}</h2>
          {terms && <p className="mt-2 text-lg font-bold text-ice-deep dark:text-ice-bright">{terms}</p>}
          <dl className="mt-3 space-y-1.5 text-sm text-ink/80 dark:text-white/80">
            <div className="flex justify-between">
              <dt>{t.mpScheme}</dt>
              <dd className="font-semibold text-navy dark:text-white">{schemeLabel(t, contract.scheme)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{t.ctPlatformFee}</dt>
              <dd className="font-semibold text-navy dark:text-white">{contract.platformFeePercent}%</dd>
            </div>
            <div className="flex justify-between">
              <dt>{t.mpChaptersCount}</dt>
              <dd className="font-semibold text-navy dark:text-white">{contract.chaptersCount}</dd>
            </div>
          </dl>
        </section>

        <section className="aks-card p-6 sm:p-7">
          <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.ctEscrowTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {lang === "id"
              ? "Koin kontrak ditahan Novelovia dan dicairkan bertahap setiap pekerjaan diterima."
              : "Contract coins are held by Novelovia and released step by step as work is accepted."}
          </p>
          <div
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
            role="progressbar"
            aria-valuenow={releasedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${t.ctEscrowReleased}: ${releasedPercent}%`}
          >
            <div className="h-full rounded-full bg-ice" style={{ width: `${releasedPercent}%` }} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm [&>*]:min-w-0">
            <div>
              <dt className="text-ink/60 dark:text-white/60">{t.ctEscrowTotal}</dt>
              <dd className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
                {formatCount(contract.escrow.total, lang)} {t.coins}
              </dd>
            </div>
            <div>
              <dt className="text-ink/60 dark:text-white/60">{t.ctEscrowHeld}</dt>
              <dd className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
                {formatCount(contract.escrow.held, lang)} {t.coins}
              </dd>
            </div>
            <div>
              <dt className="text-ink/60 dark:text-white/60">{t.ctEscrowReleased}</dt>
              <dd className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-300">
                {formatCount(contract.escrow.released, lang)} {t.coins}
              </dd>
            </div>
            <div>
              <dt className="text-ink/60 dark:text-white/60">{t.ctEscrowRefunded}</dt>
              <dd className="font-display text-xl font-bold text-ink/70 dark:text-white/70">
                {formatCount(contract.escrow.refunded, lang)} {t.coins}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section className="mt-6 aks-card p-6 sm:p-7">
        <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
          {t.ctMilestones} ({milestones.length})
        </h2>
        {milestones.length === 0 ? (
          <p className="mt-3 text-ink/60 dark:text-white/60">{t.ctNoMilestones}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {milestones.map((milestone) => (
              <li
                key={milestone.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-ice-deep/15 dark:border-white/10 bg-ice-soft/50 dark:bg-graphite/50 p-4"
              >
                <p className="font-display text-lg font-bold text-navy dark:text-white">
                  {t.chapter} {milestone.chapterNumber}
                </p>
                <StatusBadge
                  label={milestoneStatusLabel(t, milestone.status)}
                  tone={milestoneStatusTone(milestone.status)}
                />
                <span className="text-sm text-ink/65 dark:text-white/65">
                  {formatCount(milestone.wordCount, lang)} {t.words} ·{" "}
                  {formatCount(milestone.amountCoins, lang)} {t.coins}
                  {milestone.deliveredAt
                    ? ` · ${relativeTime(milestone.deliveredAt, lang)}`
                    : ""}
                </span>
                {isWriter && isActive && milestone.status === "delivered" && (
                  <span className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={() => onMilestone(milestone, "accept")}
                      disabled={busy !== null}
                      className="aks-btn-primary !px-4 text-sm"
                    >
                      {busy === `milestone-${milestone.id}` ? t.submitting : t.ctAcceptMilestone}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(rejectingId === milestone.id ? null : milestone.id)}
                      disabled={busy !== null}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-white dark:bg-graphite-surface px-4 text-sm font-bold text-red-700 dark:text-red-300 ring-1 ring-red-300 dark:ring-red-400/40 transition hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-60"
                    >
                      {t.ctRejectMilestone}
                    </button>
                  </span>
                )}
                {milestone.status === "rejected" && milestone.rejectReason && (
                  <p className="w-full rounded-xl bg-ice-soft px-3 py-2 text-sm font-semibold text-ice-deep dark:bg-white/5 dark:text-ice-bright">
                    {`${t.ctRejectReasonShown}: ${milestone.rejectReason}`}
                  </p>
                )}
                {rejectingId === milestone.id && (
                  <div className="w-full space-y-3 rounded-2xl bg-white p-4 ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/10">
                    <div>
                      <label htmlFor={`reject-cat-${milestone.id}`} className={labelClass}>
                        {t.ctRejectCategoryLabel}
                      </label>
                      <select
                        id={`reject-cat-${milestone.id}`}
                        value={rejectCategory}
                        onChange={(e) => setRejectCategory(e.target.value as RejectCategory)}
                        className={inputClass}
                      >
                        <option value="accuracy">{t.ctRejectCatAccuracy}</option>
                        <option value="terminology">{t.ctRejectCatTerminology}</option>
                        <option value="fluency">{t.ctRejectCatFluency}</option>
                        <option value="format">{t.ctRejectCatFormat}</option>
                        <option value="other">{t.ctRejectCatOther}</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`reject-reason-${milestone.id}`} className={labelClass}>
                        {t.ctRejectReasonLabel}
                      </label>
                      <textarea
                        id={`reject-reason-${milestone.id}`}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        rows={3}
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy !== null || rejectReason.trim().length < 3}
                      onClick={() => onMilestone(milestone, "reject")}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-ice-deep px-5 text-sm font-bold text-white transition hover:bg-ice-deep/90 disabled:opacity-60 dark:bg-ice-bright dark:text-graphite"
                    >
                      {t.ctRejectConfirm}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ContractMessages contractId={contract.id} currentUserId={user.id} />

      {isWorker && isActive && contract.type === "translation" && (
        <TranslatorWorkbench
          contractId={contract.id}
          novelSlug={contract.novel.slug}
          onDelivered={() => {
            setSuccess(t.ctDeliveredMsg);
            void load({ keepOnError: true });
          }}
        />
      )}

      {(isWriter || isWorker) && (isActive || contract.status === "payment_failed") && (
        <section className="mt-6 aks-card p-6 sm:p-7">
          <div className="flex flex-wrap gap-3">
            {isWriter && isActive && hasRetainer && (
              <button
                type="button"
                onClick={onChargeRetainer}
                disabled={busy !== null}
                className={secondaryButtonClass}
              >
                {busy === "retainer" ? t.submitting : t.ctChargeRetainer}
              </button>
            )}
            {isWriter && isActive && (
              <button
                type="button"
                onClick={onComplete}
                disabled={busy !== null}
                className={primaryButtonClass}
              >
                {busy === "complete" ? t.submitting : t.ctComplete}
              </button>
            )}
            {isActive && (
              <button
                type="button"
                onClick={onCancel}
                disabled={busy !== null}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-white dark:bg-graphite-surface px-5 py-2.5 font-bold text-red-700 dark:text-red-300 ring-1 ring-red-300 dark:ring-red-400/40 transition hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-60"
              >
                {busy === "cancel" ? t.submitting : t.ctCancelContract}
              </button>
            )}
            <button
              type="button"
              onClick={onDispute}
              disabled={busy !== null}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-white dark:bg-graphite-surface px-5 py-2.5 font-bold text-red-700 dark:text-red-300 ring-1 ring-red-300 dark:ring-red-400/40 transition hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-[0.98] disabled:opacity-60"
            >
              {busy === "dispute" ? t.submitting : t.ctDispute}
            </button>
          </div>
        </section>
      )}

      {contract.myRating ? (
        <section className="mt-6 aks-card p-6 sm:p-7">
          <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.ctYourRating}</h2>
          <p className="mt-2 text-2xl text-ice" aria-label={`${contract.myRating.stars}/5`}>
            {"★".repeat(contract.myRating.stars)}
            <span className="text-ink/25 dark:text-white/25">{"★".repeat(5 - contract.myRating.stars)}</span>
          </p>
          {contract.myRating.comment && (
            <p className="mt-2 whitespace-pre-wrap text-ink/85 dark:text-white/85">{contract.myRating.comment}</p>
          )}
        </section>
      ) : (
        contract.status === "completed" &&
        (isWriter || isWorker) && (
          <section className="mt-6 aks-card p-6 sm:p-7">
            <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.ctRateTitle}</h2>
            <form onSubmit={onRate} className="mt-4 max-w-lg space-y-4">
              <div role="radiogroup" aria-label={t.ctRateTitle} className="flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={stars === value}
                    aria-label={`${value}/5`}
                    onClick={() => setStars(value)}
                    className={`grid h-11 w-11 place-items-center rounded-full text-3xl leading-none transition hover:bg-ice-soft dark:hover:bg-white/10 ${
                      value <= stars ? "text-ice" : "text-ink/25 dark:text-white/25 hover:text-ice/60"
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="rating-comment" className={labelClass}>
                  {t.ctRateComment}
                </label>
                <textarea
                  id="rating-comment"
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  rows={3}
                  className={inputClass}
                />
              </div>
              <button type="submit" disabled={busy !== null} className={primaryButtonClass}>
                {busy === "rate" ? t.submitting : t.ctRateSubmit}
              </button>
            </form>
          </section>
        )
      )}
    </div>
  );
}
