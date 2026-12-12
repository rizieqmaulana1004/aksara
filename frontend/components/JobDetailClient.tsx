"use client";

// Job detail: terms, bid/apply form (fields depend on scheme), capability
// registration when the bidder lacks the translator/editor role, and for
// the writer: incoming bids with ratings + accept, plus cancel job.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { relativeTime, useI18n } from "@/lib/i18n";
import {
  acceptBid,
  cancelJob,
  capabilityForJob,
  fetchJob,
  fetchUserProfile,
  placeBid,
  registerCapability,
  type Bid,
  type Job,
} from "@/lib/marketplace";
import {
  ErrorBox,
  LoginPrompt,
  RatingText,
  StatusBadge,
  SuccessBox,
  bidStatusLabel,
  bidStatusTone,
  errorCode,
  inputClass,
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

export function JobDetailClient({ jobId }: { jobId: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, refreshBalance } = useAuth();
  const router = useRouter();

  const [job, setJob] = useState<Job | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Bid form
  const [price, setPrice] = useState("");
  const [percent, setPercent] = useState("");
  const [retainer, setRetainer] = useState("");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Capability state: null = unknown (profile not loaded / fetch failed)
  const [hasCapability, setHasCapability] = useState<boolean | null>(null);
  const [capabilityBio, setCapabilityBio] = useState("");
  const [registering, setRegistering] = useState(false);
  // True when a bid attempt was blocked by capability_required, so we can
  // retry it automatically right after registration.
  const [bidBlockedByCapability, setBidBlockedByCapability] = useState(false);

  const [busyBidId, setBusyBidId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    setNotFound(false);
    setNeedsLogin(false);
    try {
      const data = await fetchJob(jobId);
      setJob(data.job);
      setBids(data.bids);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else if (err instanceof ApiError && err.status === 401) setNeedsLogin(true);
      else setLoadError(marketplaceErrorMessage(t, err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const isWriter = Boolean(user && job && user.id === job.writer.id);
  const ownBid = user ? bids.find((b) => b.bidder.id === user.id) : undefined;

  // Check own capability up front so we can prompt before bidding.
  useEffect(() => {
    if (!user || !job || isWriter || job.status !== "open") return;
    let cancelled = false;
    fetchUserProfile(user.id)
      .then((profile) => {
        if (cancelled) return;
        const needed = capabilityForJob(job.type);
        setHasCapability(profile.capabilities.some((c) => c.capability === needed));
      })
      .catch(() => {
        // Unknown — the bid endpoint's capability_required still guards us.
        if (!cancelled) setHasCapability(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, job, isWriter]);

  if (authLoading || (!job && !loadError && !notFound && !needsLogin)) {
    return (
      <div className="mx-auto max-w-2xl py-14" aria-label={t.mpLoading}>
        <div aria-hidden="true" className="aks-skeleton h-10 w-2/3" />
        <div aria-hidden="true" className="aks-skeleton mt-5 h-48" />
        <p className="mt-6 text-center font-semibold text-ink/60 dark:text-white/60">{t.mpLoading}</p>
      </div>
    );
  }
  if (needsLogin || !user) {
    return <LoginPrompt next={`/marketplace/jobs/${jobId}`} />;
  }
  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="aks-section-title">{t.mpJobNotFound}</p>
        <Link href="/marketplace" className="mt-4 inline-block font-semibold text-ice-deep dark:text-ice-bright hover:underline">
          {t.mpBackToMarketplace}
        </Link>
      </div>
    );
  }
  if (loadError || !job) {
    return (
      <div className="animate-fade-up py-8 sm:py-10">
        <ErrorBox
          message={loadError ?? t.mpLoadError}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      </div>
    );
  }

  const capability = capabilityForJob(job.type);
  const capabilityLabel = capability === "editor" ? t.mpTypeEditor : t.mpTranslator;
  const terms = termsText(t, job);
  const canBid =
    !isWriter &&
    job.status === "open" &&
    !(ownBid && (ownBid.status === "pending" || ownBid.status === "accepted"));

  async function submitBid(): Promise<boolean> {
    if (!job) return false;
    setFormError(null);
    const input: Parameters<typeof placeBid>[1] = { message };
    if (job.scheme === "bidding") {
      const value = Number(price);
      if (!Number.isInteger(value) || value < 1) {
        setFormError(t.mpErrPrice);
        return false;
      }
      input.pricePer1000Words = value;
    }
    if (job.scheme === "revenue_share") {
      const value = Number(percent);
      if (!Number.isFinite(value) || value < 1 || value > 100) {
        setFormError(t.mpErrPercent);
        return false;
      }
      input.revenueSharePercent = value;
      if (retainer.trim() !== "") {
        const retainerValue = Number(retainer);
        if (!Number.isInteger(retainerValue) || retainerValue < 0) {
          setFormError(t.mpErrRetainer);
          return false;
        }
        input.retainerCoinsPerMonth = retainerValue;
      }
    }
    setSubmitting(true);
    try {
      await placeBid(job.id, input);
      setSuccess(t.mpBidSubmitted);
      await load();
      return true;
    } catch (err) {
      if (errorCode(err) === "capability_required") {
        setHasCapability(false);
        setBidBlockedByCapability(true);
        setFormError(t.errCapabilityRequired);
      } else {
        setFormError(marketplaceErrorMessage(t, err));
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function onBidSubmit(e: FormEvent) {
    e.preventDefault();
    await submitBid();
  }

  async function onRegisterCapability() {
    setRegistering(true);
    setFormError(null);
    try {
      await registerCapability(capability, capabilityBio);
      setHasCapability(true);
      setSuccess(t.mpCapabilityRegistered);
      // Retry the bid that was blocked by capability_required, if any.
      if (bidBlockedByCapability) {
        setBidBlockedByCapability(false);
        await submitBid();
      }
    } catch (err) {
      setFormError(marketplaceErrorMessage(t, err));
    } finally {
      setRegistering(false);
    }
  }

  async function onAcceptBid(bid: Bid) {
    if (!job || !window.confirm(t.mpConfirmAcceptBid)) return;
    setBusyBidId(bid.id);
    setActionError(null);
    try {
      const contract = await acceptBid(job.id, bid.id);
      void refreshBalance();
      router.push(`/contracts/${contract.id}`);
    } catch (err) {
      setActionError(marketplaceErrorMessage(t, err));
      setBusyBidId(null);
    }
  }

  async function onCancelJob() {
    if (!job || !window.confirm(t.mpConfirmCancelJob)) return;
    setCancelling(true);
    setActionError(null);
    try {
      const updated = await cancelJob(job.id);
      setJob(updated);
    } catch (err) {
      setActionError(marketplaceErrorMessage(t, err));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="animate-fade-up py-8 sm:py-10">
      <Link href="/marketplace" className="text-sm font-semibold text-ice-deep dark:text-ice-bright hover:underline">
        ← {t.mpBackToMarketplace}
      </Link>

      <section className="mt-4 relative overflow-hidden rounded-3xl bg-white ring-1 ring-ice-deep/15 dark:bg-graphite dark:ring-white/10 p-6 text-ink dark:text-white shadow-lift sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={typeLabel(t, job.type)} tone="ice" />
          <StatusBadge label={schemeLabel(t, job.scheme)} tone="ice" />
          <StatusBadge label={jobStatusLabel(t, job.status)} tone={jobStatusTone(job.status)} />
        </div>
        <h1 className="mt-3 font-display text-[32px] font-extrabold leading-[1.1] tracking-tight text-balance sm:text-5xl">
          <Link href={`/novel/${job.novel.slug}`} className="hover:text-ice-deep dark:hover:text-ice-bright">
            {job.novel.title}
          </Link>
        </h1>
        <p className="mt-2 text-ink/85 dark:text-white/85">
          {languageName(job.sourceLanguage, lang)}
          {job.targetLanguage ? ` → ${languageName(job.targetLanguage, lang)}` : ""} ·{" "}
          {job.chaptersCount} {t.chapters} · {job.bidCount} {t.mpBids} ·{" "}
          {relativeTime(job.createdAt, lang)}
        </p>
        {terms && <p className="mt-2 text-lg font-bold text-ice-deep dark:text-ice-bright">{terms}</p>}
        <p className="mt-2 text-sm text-ink/75 dark:text-white/75">
          {t.mpWriter}: {job.writer.displayName}
        </p>
      </section>

      {job.status === "cancelled" && (
        <p role="status" className="mt-5 rounded-2xl bg-ink/10 dark:bg-white/10 px-4 py-3 text-sm font-semibold text-ink/75 dark:text-white/75 ring-1 ring-ink/10 dark:ring-white/10">
          {t.mpJobCancelledMsg}
        </p>
      )}
      {job.status === "filled" && (
        <p role="status" className="mt-5 rounded-2xl bg-ice-soft dark:bg-white/10 px-4 py-3 text-sm font-semibold text-navy dark:text-white ring-1 ring-ice-deep/15 dark:ring-white/10">
          {t.mpJobFilledMsg}
        </p>
      )}
      {success && <SuccessBox message={success} />}
      {actionError && <ErrorBox message={actionError} />}

      <section className="mt-6 aks-card p-6 sm:p-7">
        <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.mpDescription}</h2>
        <p className="mt-2 whitespace-pre-wrap text-ink/85 dark:text-white/85">
          {job.description || t.mpNoDescription}
        </p>
      </section>

      {ownBid && !isWriter && (
        <section className="mt-6 aks-card p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.mpYourBid}</h2>
            <StatusBadge label={bidStatusLabel(t, ownBid.status)} tone={bidStatusTone(ownBid.status)} />
          </div>
          {termsText(t, ownBid) && (
            <p className="mt-2 font-semibold text-ice-deep dark:text-ice-bright">{termsText(t, ownBid)}</p>
          )}
          {ownBid.message && <p className="mt-2 whitespace-pre-wrap text-ink/85 dark:text-white/85">{ownBid.message}</p>}
        </section>
      )}

      {canBid && (
        <section className="mt-6 aks-card p-6 sm:p-7">
          <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">{t.mpBidTitle}</h2>

          {hasCapability === false ? (
            <div className="mt-4">
              <p className="text-ink/85 dark:text-white/85">
                {t.mpCapabilityNeeded} <strong>{capabilityLabel}</strong>{" "}
                {t.mpCapabilityNeededSuffix}
              </p>
              <div className="mt-4 max-w-lg">
                <label htmlFor="capability-bio" className={labelClass}>
                  {t.mpCapabilityBio}
                </label>
                <textarea
                  id="capability-bio"
                  value={capabilityBio}
                  onChange={(e) => setCapabilityBio(e.target.value)}
                  placeholder={t.mpCapabilityBioPlaceholder}
                  rows={3}
                  className={inputClass}
                />
              </div>
              {formError && (
                <p role="alert" className="mt-3 rounded-2xl border border-red-200 dark:border-red-400/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-800 dark:text-red-200">
                  {formError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void onRegisterCapability()}
                disabled={registering}
                className={`mt-4 ${primaryButtonClass}`}
              >
                {registering ? t.submitting : t.mpRegisterCapability}
              </button>
            </div>
          ) : (
            <form onSubmit={onBidSubmit} className="mt-4 max-w-lg space-y-4" noValidate>
              {job.scheme === "bidding" && (
                <div>
                  <label htmlFor="bid-price" className={labelClass}>
                    {t.mpBidPrice}
                  </label>
                  <input
                    id="bid-price"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
              )}
              {job.scheme === "revenue_share" && (
                <>
                  <div>
                    <label htmlFor="bid-percent" className={labelClass}>
                      {t.mpBidPercent}
                    </label>
                    <input
                      id="bid-percent"
                      type="number"
                      min={1}
                      max={100}
                      step="any"
                      inputMode="decimal"
                      value={percent}
                      onChange={(e) => setPercent(e.target.value)}
                      className={inputClass}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="bid-retainer" className={labelClass}>
                      {t.mpBidRetainer} ({t.mpOptional})
                    </label>
                    <input
                      id="bid-retainer"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={retainer}
                      onChange={(e) => setRetainer(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </>
              )}
              <div>
                <label htmlFor="bid-message" className={labelClass}>
                  {t.mpBidMessage} ({t.mpOptional})
                </label>
                <textarea
                  id="bid-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t.mpBidMessagePlaceholder}
                  rows={4}
                  className={inputClass}
                />
              </div>
              {formError && (
                <p role="alert" className="rounded-2xl border border-red-200 dark:border-red-400/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-800 dark:text-red-200">
                  {formError}
                </p>
              )}
              <button type="submit" disabled={submitting} className={primaryButtonClass}>
                {submitting ? t.submitting : t.mpSubmitBid}
              </button>
            </form>
          )}
        </section>
      )}

      {isWriter && (
        <section className="mt-6 aks-card p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
              {t.mpBidsReceived} ({bids.length})
            </h2>
            {job.status === "open" && (
              <button
                type="button"
                onClick={() => void onCancelJob()}
                disabled={cancelling}
                className={secondaryButtonClass}
              >
                {cancelling ? t.submitting : t.mpCancelJob}
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t.mpOwnJobNote}</p>
          {bids.length === 0 ? (
            <p className="mt-4 text-ink/60 dark:text-white/60">{t.mpNoBids}</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {bids.map((bid) => (
                <li key={bid.id} className="rounded-2xl border border-ice-deep/15 dark:border-white/10 bg-ice-soft/50 dark:bg-graphite/50 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="font-display text-lg font-bold text-navy dark:text-white">
                      {bid.bidder.displayName}
                    </p>
                    <StatusBadge
                      label={bidStatusLabel(t, bid.status)}
                      tone={bidStatusTone(bid.status)}
                    />
                    <span className="text-sm text-ink/65 dark:text-white/65">
                      {t.mpRating}: <RatingText rating={bid.bidder.rating} /> ·{" "}
                      {relativeTime(bid.createdAt, lang)}
                    </span>
                  </div>
                  {termsText(t, bid) && (
                    <p className="mt-1 font-semibold text-ice-deep dark:text-ice-bright">{termsText(t, bid)}</p>
                  )}
                  {bid.message && (
                    <p className="mt-2 whitespace-pre-wrap text-ink/85 dark:text-white/85">{bid.message}</p>
                  )}
                  {job.status === "open" && bid.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => void onAcceptBid(bid)}
                      disabled={busyBidId !== null}
                      className={`mt-3 ${primaryButtonClass}`}
                    >
                      {busyBidId === bid.id ? t.submitting : t.mpAcceptBid}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
