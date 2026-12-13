"use client";

// Shared marketplace UI pieces: labels, badges, terms line, error mapping.
// Style: white + ice blue in light mode, graphite gray + ice blue in dark.

import Link from "next/link";
import { ApiError } from "@/lib/api";
import { formatCount, useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import type {
  BidStatus,
  ContractStatus,
  JobStatus,
  JobType,
  MilestoneStatus,
  Rating,
  Scheme,
  Terms,
} from "@/lib/marketplace";

export const inputClass = "aks-input";
/** Filter selects: pill-shaped like the site's other filter controls. */
export const filterSelectClass =
  "mt-1.5 h-11 w-full appearance-none rounded-full border border-ice-deep/25 bg-white bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2214%22 height=%2214%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%230369a1%22 stroke-width=%222.5%22 stroke-linecap=%22round%22%3E%3Cpath d=%22m6 9 6 6 6-6%22/%3E%3C/svg%3E')] bg-[position:right_1rem_center] bg-no-repeat py-0 pl-4 pr-10 text-base font-semibold text-navy shadow-sm transition hover:border-ice focus:border-ice focus:outline-none focus:ring-4 focus:ring-ice/20 dark:border-white/20 dark:bg-graphite-surface dark:text-white";
export const labelClass = "aks-label";
export const primaryButtonClass = "aks-btn-primary";
export const secondaryButtonClass = "aks-btn-secondary";

/** Localized language name for an ISO code, e.g. "ja" -> "Jepang"/"Japanese". */
export function languageName(code: string, lang: UiLanguage): string {
  try {
    return (
      new Intl.DisplayNames([lang === "id" ? "id-ID" : "en-US"], {
        type: "language",
      }).of(code) ?? code.toUpperCase()
    );
  } catch {
    return code.toUpperCase();
  }
}

export function typeLabel(t: Dict, type: JobType): string {
  return type === "editor" ? t.mpTypeEditor : t.mpTypeTranslation;
}

export function schemeLabel(t: Dict, scheme: Scheme): string {
  switch (scheme) {
    case "direct":
      return t.mpSchemeDirect;
    case "revenue_share":
      return t.mpSchemeRevenueShare;
    case "bidding":
      return t.mpSchemeBidding;
  }
}

export function jobStatusLabel(t: Dict, status: JobStatus): string {
  switch (status) {
    case "open":
      return t.mpStatusOpen;
    case "filled":
      return t.mpStatusFilled;
    case "cancelled":
      return t.mpStatusCancelled;
  }
}

export function bidStatusLabel(t: Dict, status: BidStatus): string {
  switch (status) {
    case "pending":
      return t.mpBidStatusPending;
    case "accepted":
      return t.mpBidStatusAccepted;
    case "rejected":
      return t.mpBidStatusRejected;
    case "withdrawn":
      return t.mpBidStatusWithdrawn;
  }
}

export function contractStatusLabel(t: Dict, status: ContractStatus): string {
  switch (status) {
    case "active":
      return t.ctStatusActive;
    case "completed":
      return t.ctStatusCompleted;
    case "cancelled":
      return t.ctStatusCancelled;
    case "disputed":
      return t.ctStatusDisputed;
    case "payment_failed":
      return t.ctStatusPaymentFailed;
  }
}

export function milestoneStatusLabel(t: Dict, status: MilestoneStatus): string {
  switch (status) {
    case "delivered":
      return t.ctMilestoneDelivered;
    case "accepted":
      return t.ctMilestoneAccepted;
    case "rejected":
      return t.ctMilestoneRejected;
  }
}

type Tone = "green" | "navy" | "ice" | "red" | "muted";

const TONE_CLASSES: Record<Tone, string> = {
  green: "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-600/25 dark:ring-emerald-400/30",
  navy: "bg-ice-soft dark:bg-white/10 text-navy dark:text-white ring-1 ring-ice-deep/15 dark:ring-white/20",
  ice: "bg-ice-soft dark:bg-ice/15 text-ice-deep dark:text-ice-bright ring-1 ring-ice/35",
  red: "bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-200 ring-1 ring-red-600/25 dark:ring-red-400/30",
  muted: "bg-ink/10 dark:bg-white/10 text-ink/60 dark:text-white/60 ring-1 ring-ink/15 dark:ring-white/15",
};

export function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ring-1 ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}

export function jobStatusTone(status: JobStatus): Tone {
  return status === "open" ? "green" : status === "filled" ? "navy" : "muted";
}

export function contractStatusTone(status: ContractStatus): Tone {
  switch (status) {
    case "active":
      return "green";
    case "completed":
      return "navy";
    case "disputed":
    case "payment_failed":
      return "red";
    case "cancelled":
      return "muted";
  }
}

export function bidStatusTone(status: BidStatus): Tone {
  switch (status) {
    case "pending":
      return "ice";
    case "accepted":
      return "green";
    case "rejected":
      return "red";
    case "withdrawn":
      return "muted";
  }
}

export function milestoneStatusTone(status: MilestoneStatus): Tone {
  switch (status) {
    case "delivered":
      return "ice";
    case "accepted":
      return "green";
    case "rejected":
      return "red";
  }
}

/** "50 koin / 1.000 kata · 20% bagi hasil · 5 koin / bulan retainer" */
export function termsText(t: Dict, terms: Terms, lang: UiLanguage = "id"): string {
  const parts: string[] = [];
  if (terms.pricePer1000Words !== null) {
    parts.push(`${formatCount(terms.pricePer1000Words, lang)} ${t.mpPer1000}`);
  }
  if (terms.revenueSharePercent !== null) {
    parts.push(`${terms.revenueSharePercent}% ${t.mpRevenueShare}`);
  }
  if (terms.retainerCoinsPerMonth !== null && terms.retainerCoinsPerMonth > 0) {
    parts.push(`${formatCount(terms.retainerCoinsPerMonth, lang)} ${t.mpRetainerPerMonth}`);
  }
  return parts.join(" · ");
}

export function RatingText({ rating }: { rating: Rating }) {
  const { t } = useI18n();
  if (rating.count === 0) return <span>{t.mpNoRating}</span>;
  return (
    <span>
      ★ {rating.average.toFixed(1)} ({rating.count} {t.mpReviews})
    </span>
  );
}

/** Server error code from an ApiError, or null for network/other failures. */
export function errorCode(err: unknown): string | null {
  if (err instanceof ApiError && typeof err.data.error === "string") {
    return err.data.error;
  }
  return null;
}

/** Human-readable, localized message for a marketplace API failure. */
export function marketplaceErrorMessage(t: Dict, err: unknown): string {
  const code = errorCode(err);
  if (code === null) {
    // Network failure / timeout / abort — API unreachable.
    return err instanceof ApiError ? t.errGeneric : t.errApiDown;
  }
  switch (code) {
    case "capability_required":
      return t.errCapabilityRequired;
    case "insufficient_balance":
      return t.errInsufficientBalance;
    case "already_rated":
      return t.errAlreadyRated;
    case "not_found":
    case "job_not_found":
    case "contract_not_found":
    case "bid_not_found":
      return t.errNotFound;
    case "novel_not_found":
      return t.errNovelNotFound;
    case "forbidden":
    case "not_your_novel":
    case "not_a_party":
      return t.errForbidden;
    case "unauthorized":
    case "no_refresh_token":
    case "invalid_token":
      return t.errUnauthorized;
    case "job_not_open":
    case "job_closed":
      return t.errJobNotOpen;
    case "already_bid":
    case "duplicate_bid":
      return t.errAlreadyBid;
    case "contract_not_active":
      return t.errContractNotActive;
    default:
      if (code.startsWith("invalid") || code.startsWith("validation")) {
        return `${t.errValidation} (${code})`;
      }
      return `${t.errGeneric} (${code})`;
  }
}

export function LoginPrompt({ next }: { next: string }) {
  const { t } = useI18n();
  return (
    <div className="aks-card mx-auto my-14 max-w-md px-6 py-14 text-center">
      <p aria-hidden="true" className="font-display text-4xl text-navy/20 dark:text-white/20">❦</p>
      <p className="aks-section-title mt-3">{t.mpLoginRequired}</p>
      <Link
        href={`/login?next=${encodeURIComponent(next)}`}
        className={`mt-5 inline-block ${primaryButtonClass}`}
      >
        {t.login}
      </Link>
      <p className="mt-5 text-sm font-semibold text-ink/65 dark:text-white/65">
        {t.noAccount}{" "}
        <Link
          href={`/register?next=${encodeURIComponent(next)}`}
          className="font-extrabold text-ice-deep dark:text-ice-bright hover:underline"
        >
          {t.register}
        </Link>
      </p>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="mt-6 rounded-3xl border border-red-200 dark:border-red-400/30 bg-red-50 dark:bg-red-500/10 px-5 py-4 font-semibold text-red-800 dark:text-red-200 shadow-card">
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-red-800 px-4 text-sm font-bold text-white transition hover:bg-red-900 active:scale-[0.98]"
        >
          {t.retry}
        </button>
      )}
    </div>
  );
}

export function SuccessBox({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="mt-6 rounded-3xl border border-emerald-200 dark:border-emerald-400/30 bg-emerald-50 dark:bg-emerald-500/10 px-5 py-4 font-semibold text-emerald-800 dark:text-emerald-200 shadow-card"
    >
      {message}
    </p>
  );
}
