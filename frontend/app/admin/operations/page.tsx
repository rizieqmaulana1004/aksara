"use client";

import { useConfirm } from "@/components/ConfirmDialog";
import { AbuseFlagExplain } from "@/components/AbuseFlagExplain";

// Admin operations & moderation, one section at a time inside the
// AdminShell side panel (?section=overview|reports|disputes|holds|
// audit): overview counters, report queue, studio/contract dispute
// decisions, dispute-hold release, coin-abuse flags, and the audit
// log. This is employee work; owner-only account actions (users &
// roles, partner, coin adjustment, suspension) live on /admin/users
// and are refused by the API for employees regardless of the UI.
// Every mutation is confirmed first and audited server-side.

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AdminGuard,
  AdminShell,
  AdminShowMore,
  useVisibleCount,
  adminErrorMessage,
  type AdminSection,
} from "@/components/AdminUi";
import { ErrorBox, SuccessBox } from "@/components/MarketplaceUi";
import { humanizeKey } from "@/lib/apiShape";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import {
  adminAuditLog,
  adminListAbuseFlags,
  adminListReports,
  adminOverview,
  adminReleaseDisputeHolds,
  adminResolveContractDispute,
  adminResolveAbuseFlag,
  adminResolveReport,
  adminResolveStudioDispute,
  type AdminAuditEntry,
  type AdminOverview,
  type AdminReport,
  type CoinAbuseFlag,
  type DisputeOutcome,
  type ReportAction,
  type StudioDisputeRefType,
} from "@/lib/platformApi";

function formatDate(iso: string, lang: UiLanguage): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function Section({
  title,
  hint,
  children,
}: {
  /** Omit when the shell heading already names this section. */
  title?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="mt-10 first:mt-0">
      {title && <h2 className="aks-section-title">{title}</h2>}
      {hint && (
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink/60 dark:text-white/60">
          {hint}
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="aks-empty">
      <p className="aks-empty-title">{text}</p>
    </div>
  );
}

interface OverviewDispute {
  refType: StudioDisputeRefType;
  id: string;
  label: string;
  escrowHeld: number;
}

interface OverviewContractDispute {
  id: string;
  label: string;
  escrowHeld: number;
}

interface OverviewHold {
  contractId: string;
  status: string;
  holds: number;
  totalCoins: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function disputeLabel(row: Record<string, unknown>, fallback: string): string {
  const title = row.novel_title ?? row.title;
  return typeof title === "string" && title ? title : fallback;
}

/**
 * Overview shape (backend moderation.go): nested counters plus
 * queues — studio_disputes.{cover,audiobook}, disputed_contracts,
 * dispute_holds.contracts. Parse tolerantly so an older/newer
 * backend degrades to the manual forms instead of crashing.
 */
function overviewDisputes(overview: AdminOverview | null): OverviewDispute[] {
  const studio = asRecord(overview?.studio_disputes);
  if (!studio) return [];
  const rows: OverviewDispute[] = [];
  const collect = (value: unknown, refType: StudioDisputeRefType) => {
    if (!Array.isArray(value)) return;
    for (const item of value) {
      const row = asRecord(item);
      if (!row || typeof row.id !== "string" || !row.id) continue;
      rows.push({
        refType,
        id: row.id,
        label: disputeLabel(row, row.id),
        escrowHeld:
          typeof row.escrow_held_coins === "number"
            ? row.escrow_held_coins
            : 0,
      });
    }
  };
  collect(studio.cover, "cover_contract");
  collect(studio.audiobook, "audiobook_project");
  return rows;
}

function overviewContractDisputes(
  overview: AdminOverview | null,
): OverviewContractDispute[] {
  const value = overview?.disputed_contracts;
  if (!Array.isArray(value)) return [];
  const rows: OverviewContractDispute[] = [];
  for (const item of value) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string" || !row.id) continue;
    rows.push({
      id: row.id,
      label: disputeLabel(row, row.id),
      escrowHeld:
        typeof row.escrow_held_coins === "number" ? row.escrow_held_coins : 0,
    });
  }
  return rows;
}

function overviewHolds(overview: AdminOverview | null): OverviewHold[] {
  const holds = asRecord(overview?.dispute_holds);
  const value = holds?.contracts;
  if (!Array.isArray(value)) return [];
  const rows: OverviewHold[] = [];
  for (const item of value) {
    const row = asRecord(item);
    if (!row || typeof row.contract_id !== "string" || !row.contract_id) {
      continue;
    }
    rows.push({
      contractId: row.contract_id,
      status: typeof row.contract_status === "string" ? row.contract_status : "",
      holds: typeof row.holds === "number" ? row.holds : 0,
      totalCoins: typeof row.total_coins === "number" ? row.total_coins : 0,
    });
  }
  return rows;
}

function numAt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Human-labelled overview counters (ID/EN from the dictionary).
 * The backend shape is nested (moderation.go adminOverview); raw API
 * keys like openReports must never reach the screen.
 */
function overviewCounters(
  overview: AdminOverview | null,
  t: Dict,
  lang: UiLanguage,
): [string, string][] {
  if (!overview) return [];
  const reports = asRecord(overview.reports);
  const studio = asRecord(overview.studio_disputes);
  const holds = asRecord(overview.dispute_holds);
  const flags = asRecord(overview.coin_abuse_flags);
  const rows: [string, number | null][] = [
    [t.admCountOpenReports, numAt(reports?.open)],
    [t.admCountDisputedCover, numAt(studio?.cover_count)],
    [t.admCountDisputedAudiobook, numAt(studio?.audiobook_count)],
    [t.admCountDisputedContracts, numAt(overview.disputed_contracts_count)],
    [t.admCountDisputeHolds, numAt(holds?.holds)],
    [t.admCountDisputeHoldCoins, numAt(holds?.total_coins)],
    [t.admCountOpenFlags, numAt(flags?.open)],
    [t.admCountConfirmedFlags, numAt(flags?.confirmed)],
    [t.admCountSuspendedUsers, numAt(overview.suspended_users)],
  ];
  const pairs: [string, string][] = rows
    .filter((row): row is [string, number] => row[1] !== null)
    .map(([label, value]) => [label, String(value)]);
  const oldest = reports?.oldest_open_at;
  if (typeof oldest === "string" && oldest) {
    pairs.splice(1, 0, [t.admCountOldestReport, formatDate(oldest, lang)]);
  }
  return pairs;
}

const OPS_SECTIONS: AdminSection[] = [
  "overview",
  "reports",
  "disputes",
  "holds",
  "audit",
];

function OperationsAdmin() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const rawSection = searchParams.get("section") as AdminSection | null;
  const section: AdminSection =
    rawSection && OPS_SECTIONS.includes(rawSection) ? rawSection : "overview";
  const sectionTitle =
    section === "reports"
      ? t.admReports
      : section === "disputes"
        ? t.admDisputes
        : section === "holds"
          ? t.admNavHoldsFlags
          : section === "audit"
            ? t.admAuditLog
            : t.admOverview;
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [flags, setFlags] = useState<CoinAbuseFlag[]>([]);
  const [audit, setAudit] = useState<AdminAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [auditQuery, setAuditQuery] = useState("");
  const auditPages = useVisibleCount(25);
  const reportPages = useVisibleCount(20);
  const flagPages = useVisibleCount(20);
  const disputePages = useVisibleCount(15);
  const contractDisputePages = useVisibleCount(15);
  const holdPages = useVisibleCount(15);
  const requestSeq = useRef(0);

  // Manual-action forms (usable even when a queue endpoint is empty
  // or the overview shape carries no queue rows).
  const [disputeRefType, setDisputeRefType] =
    useState<StudioDisputeRefType>("cover_contract");
  const [disputeId, setDisputeId] = useState("");
  const [holdContractId, setHoldContractId] = useState("");

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    const [overviewR, reportsR, flagsR, auditR] = await Promise.allSettled([
      adminOverview(),
      adminListReports(),
      adminListAbuseFlags(),
      adminAuditLog(),
    ]);
    if (seq !== requestSeq.current) return;
    if (overviewR.status === "fulfilled") setOverview(overviewR.value);
    if (reportsR.status === "fulfilled") setReports(reportsR.value);
    if (flagsR.status === "fulfilled") setFlags(flagsR.value);
    if (auditR.status === "fulfilled") setAudit(auditR.value);
    const firstFailure = [overviewR, reportsR, flagsR, auditR].find(
      (r) => r.status === "rejected",
    );
    if (firstFailure && firstFailure.status === "rejected") {
      setLoadError(adminErrorMessage(t, firstFailure.reason));
    }
    setLoading(false);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(
    key: string,
    action: () => Promise<string | void>,
  ) {
    if (!(await confirm(t.admConfirmAction, { destructive: true }))) return;
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      const message = await action();
      setNotice(message || t.admActionDone);
      await load();
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  const scalarOverview = overviewCounters(overview, t, lang);
  const disputes = overviewDisputes(overview);
  const contractDisputes = overviewContractDisputes(overview);
  const holdGroups = overviewHolds(overview);

  function resolveReport(report: AdminReport, action: ReportAction) {
    void runAction(`report-${report.id}-${action}`, async () => {
      await adminResolveReport(report.id, action);
    });
  }

  function resolveDispute(
    refType: StudioDisputeRefType,
    id: string,
    outcome: DisputeOutcome,
  ) {
    if (!id.trim()) return;
    void runAction(`dispute-${id}-${outcome}`, async () => {
      await adminResolveStudioDispute(refType, id.trim(), outcome);
      setDisputeId("");
    });
  }

  return (
    <AdminShell active={section} title={sectionTitle} subtitle={t.admOpsSubtitle}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="aks-btn-secondary"
        >
          {loading ? t.mpLoading : t.admRefresh}
        </button>
      </div>
      {loadError && (
        <div className="mt-4">
          <ErrorBox message={loadError} />
        </div>
      )}
      {actionError && (
        <div className="mt-4">
          <ErrorBox message={actionError} />
        </div>
      )}
      {notice && (
        <div className="mt-4">
          <SuccessBox message={notice} />
        </div>
      )}

      {section === "overview" && (
      <Section>
        {scalarOverview.length === 0 ? (
          <EmptyNote text={t.admOverviewEmpty} />
        ) : (
          <dl className="grid gap-x-10 border-t border-ink/10 dark:border-white/10 sm:grid-cols-2 lg:grid-cols-3">
            {scalarOverview.map(([key, value]) => (
              <div
                key={key}
                className="flex items-baseline justify-between gap-4 border-b border-ink/[0.07] py-2.5 dark:border-white/[0.07]"
              >
                <dt className="text-sm text-ink/60 dark:text-white/60">
                  {key}
                </dt>
                <dd className="aks-stat-num text-lg">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Section>
      )}

      {section === "reports" && (
      <Section>
        {reports.length === 0 ? (
          <EmptyNote text={t.admReportsEmpty} />
        ) : (
          <>
          <ul className="border-t border-ink/10 dark:border-white/10">
            {reports.slice(0, reportPages.visible).map((report) => (
              <li
                key={report.id}
                className="border-b border-ink/[0.07] py-3.5 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-semibold text-ink dark:text-white">
                    {`${report.targetType ? humanizeKey(report.targetType, lang) : t.admTarget} `}
                  </strong>
                  <span className="aks-id break-all">
                    {report.targetId}
                  </span>
                  <span className="aks-meta">
                    {`${t.admStatusLabel}: ${humanizeKey(report.status, lang)}`}
                  </span>
                  {report.createdAt && (
                    <time className="aks-meta tabular-nums">
                      {formatDate(report.createdAt, lang)}
                    </time>
                  )}
                </p>
                {report.context && (
                  <p className="mt-1 text-sm font-semibold text-ink dark:text-white">
                    {report.context}
                  </p>
                )}
                <p className="mt-1 text-sm leading-6 text-ink/80 dark:text-white/80">
                  {report.reason}
                </p>
                {report.reporterName && (
                  <p className="aks-meta mt-1">
                    {`${t.mpWriter}: ${report.reporterName}`}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => resolveReport(report, "dismiss")}
                    className="aks-btn-secondary aks-btn-sm"
                  >
                    {t.admReportDismiss}
                  </button>
                  {report.targetType === "comment" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => resolveReport(report, "hide_comment")}
                      className="aks-btn-secondary aks-btn-sm"
                    >
                      {t.admReportHideComment}
                    </button>
                  )}
                  {(report.targetType === "novel" ||
                    report.targetType === "chapter") && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => resolveReport(report, "takedown_novel")}
                      className="aks-btn-danger aks-btn-sm"
                    >
                      {t.admReportTakedown}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <AdminShowMore total={reports.length} visible={reportPages.visible} onShowMore={reportPages.showMore} />
          </>
        )}
      </Section>
      )}

      {section === "disputes" && (
        <>
      <Section title={t.admDisputes} hint={t.admDisputesHint}>
        {disputes.length > 0 && (
          <>
          <ul className="border-t border-ink/10 dark:border-white/10">
            {disputes.slice(0, disputePages.visible).map((dispute) => (
              <li
                key={`${dispute.refType}-${dispute.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink/[0.07] py-3 dark:border-white/[0.07]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink dark:text-white">
                    {`${dispute.label} `}
                  </span>
                  <span className="aks-meta block break-all">
                    {dispute.refType === "cover_contract"
                      ? t.admDisputeCover
                      : t.admDisputeAudiobook}
                    {dispute.escrowHeld > 0 &&
                      ` · ${t.admEscrowHeld.replace("{coins}", String(dispute.escrowHeld))}`}
                    {` · ${dispute.id}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    resolveDispute(dispute.refType, dispute.id, "worker")
                  }
                  className="aks-btn-secondary aks-btn-sm"
                >
                  {t.admOutcomeWorker}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    resolveDispute(dispute.refType, dispute.id, "writer")
                  }
                  className="aks-btn-secondary aks-btn-sm"
                >
                  {t.admOutcomeWriter}
                </button>
              </li>
            ))}
          </ul>
          <div className="mb-6">
            <AdminShowMore total={disputes.length} visible={disputePages.visible} onShowMore={disputePages.showMore} />
          </div>
          </>
        )}
        <div className="grid max-w-2xl gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div>
            <label htmlFor="dispute-ref-type" className="aks-label">
              {t.mpFilterType}
            </label>
            <select
              id="dispute-ref-type"
              value={disputeRefType}
              onChange={(e) =>
                setDisputeRefType(e.target.value as StudioDisputeRefType)
              }
              className="aks-input"
            >
              <option value="cover_contract">{t.admDisputeCover}</option>
              <option value="audiobook_project">{t.admDisputeAudiobook}</option>
            </select>
          </div>
          <div>
            <label htmlFor="dispute-id" className="aks-label">
              {t.admDisputeId}
            </label>
            <input
              id="dispute-id"
              value={disputeId}
              onChange={(e) => setDisputeId(e.target.value)}
              className="aks-input"
              autoComplete="off"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null || !disputeId.trim()}
            onClick={() => resolveDispute(disputeRefType, disputeId, "worker")}
            className="aks-btn-primary"
          >
            {`${t.admResolve}: ${t.admOutcomeWorker}`}
          </button>
          <button
            type="button"
            disabled={busy !== null || !disputeId.trim()}
            onClick={() => resolveDispute(disputeRefType, disputeId, "writer")}
            className="aks-btn-secondary"
          >
            {`${t.admResolve}: ${t.admOutcomeWriter}`}
          </button>
        </div>
      </Section>
      <Section title={t.admContractDisputes}>
        {contractDisputes.length === 0 ? (
          <EmptyNote text={t.admContractDisputesEmpty} />
        ) : (
        <>
        <ul className="border-t border-ink/10 dark:border-white/10">
          {contractDisputes.slice(0, contractDisputePages.visible).map((dispute) => (
            <li
              key={dispute.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink/[0.07] py-3 dark:border-white/[0.07]"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink dark:text-white">
                  {`${dispute.label} `}
                </span>
                <span className="aks-meta block break-all">
                  {dispute.escrowHeld > 0 &&
                    `${t.admEscrowHeld.replace("{coins}", String(dispute.escrowHeld))} · `}
                  {dispute.id}
                </span>
              </span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void runAction(`contract-${dispute.id}-resume`, async () => {
                    await adminResolveContractDispute(dispute.id, "resume");
                  })
                }
                className="aks-btn-secondary aks-btn-sm"
              >
                {t.admResumeContract}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void runAction(`contract-${dispute.id}-cancel`, async () => {
                    await adminResolveContractDispute(dispute.id, "cancel");
                  })
                }
                className="aks-btn-danger aks-btn-sm"
              >
                {t.admCancelContract}
              </button>
            </li>
          ))}
        </ul>
        <AdminShowMore total={contractDisputes.length} visible={contractDisputePages.visible} onShowMore={contractDisputePages.showMore} />
        </>
        )}
      </Section>
        </>
      )}

      {section === "holds" && (
        <>
      <Section title={t.admHoldRelease} hint={t.admHoldHint}>
        {holdGroups.length > 0 && (
          <>
          <ul className="border-t border-ink/10 dark:border-white/10">
            {holdGroups.slice(0, holdPages.visible).map((hold) => (
              <li
                key={hold.contractId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink/[0.07] py-3 dark:border-white/[0.07]"
              >
                <span className="min-w-0 flex-1">
                  <span className="aks-id block break-all">
                    {`${hold.contractId} `}
                  </span>
                  <span className="aks-meta block">
                    {`${humanizeKey(hold.status, lang)} · ${hold.holds} · ${hold.totalCoins} ${t.coins}`}
                  </span>
                </span>
                {(["worker", "writer"] as DisputeOutcome[]).map((outcome) => (
                  <button
                    key={outcome}
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runAction(
                        `hold-${hold.contractId}-${outcome}`,
                        async () => {
                          await adminReleaseDisputeHolds(
                            hold.contractId,
                            outcome,
                          );
                        },
                      )
                    }
                    className="aks-btn-secondary aks-btn-sm"
                  >
                    {outcome === "worker"
                      ? t.admOutcomeWorker
                      : t.admOutcomeWriter}
                  </button>
                ))}
              </li>
            ))}
          </ul>
          <div className="mb-6">
            <AdminShowMore total={holdGroups.length} visible={holdPages.visible} onShowMore={holdPages.showMore} />
          </div>
          </>
        )}
        <div className="max-w-2xl">
          <label htmlFor="hold-contract-id" className="aks-label">
            {t.admContractId}
          </label>
          <input
            id="hold-contract-id"
            value={holdContractId}
            onChange={(e) => setHoldContractId(e.target.value)}
            className="aks-input"
            autoComplete="off"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["worker", "writer"] as DisputeOutcome[]).map((outcome) => (
            <button
              key={outcome}
              type="button"
              disabled={busy !== null || !holdContractId.trim()}
              onClick={() =>
                void runAction(`hold-${outcome}`, async () => {
                  await adminReleaseDisputeHolds(
                    holdContractId.trim(),
                    outcome,
                  );
                  setHoldContractId("");
                })
              }
              className={
                outcome === "worker"
                  ? "aks-btn-primary"
                  : "aks-btn-secondary"
              }
            >
              {outcome === "worker" ? t.admOutcomeWorker : t.admOutcomeWriter}
            </button>
          ))}
        </div>
      </Section>
      <Section title={t.admAbuseFlags}>
        {flags.length === 0 ? (
          <EmptyNote text={t.admAbuseEmpty} />
        ) : (
          <>
          <ul className="border-t border-ink/10 dark:border-white/10">
            {flags.slice(0, flagPages.visible).map((flag) => (
              <li
                key={flag.id}
                className="border-b border-ink/[0.07] py-3.5 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-semibold text-ink dark:text-white">
                    {`${flag.displayName} `}
                  </strong>
                  {flag.email && <span className="aks-meta">{flag.email}</span>}
                  {flag.createdAt && (
                    <time className="aks-meta tabular-nums">
                      {formatDate(flag.createdAt, lang)}
                    </time>
                  )}
                </p>
                <AbuseFlagExplain
                  reason={flag.reason}
                  evidence={flag.evidence}
                  riskScore={flag.riskScore}
                  relatedAccounts={flag.relatedAccounts}
                  deviceDetail={flag.deviceDetail}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  {(
                    [
                      ["reviewed", t.admFlagReviewed],
                      ["dismissed", t.admFlagDismissed],
                      ["confirmed", t.admFlagConfirmed],
                    ] as const
                  ).map(([status, label]) => (
                    <button
                      key={status}
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        void runAction(`flag-${flag.id}-${status}`, async () => {
                          await adminResolveAbuseFlag(flag.id, status);
                        })
                      }
                      className={
                        status === "confirmed"
                          ? "aks-btn-danger aks-btn-sm"
                          : "aks-btn-secondary aks-btn-sm"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <AdminShowMore total={flags.length} visible={flagPages.visible} onShowMore={flagPages.showMore} />
          </>
        )}
      </Section>
        </>
      )}

      {section === "audit" && (
      <Section>
        <div className="mb-4 max-w-xl">
          <label htmlFor="audit-search" className="aks-label">
            {lang === "id" ? "Cari aksi / pelaku / target" : "Search action / actor / target"}
          </label>
          <input
            id="audit-search"
            type="search"
            value={auditQuery}
            onChange={(e) => {
              setAuditQuery(e.target.value);
              auditPages.reset();
            }}
            className="aks-input"
          />
        </div>
        {audit.length === 0 ? (
          <EmptyNote text={t.admAuditEmpty} />
        ) : (
          <>
          <ul className="border-t border-ink/10 dark:border-white/10">
            {audit
              .filter((entry) => {
                const needle = auditQuery.trim().toLowerCase();
                if (!needle) return true;
                return [entry.action, entry.targetType, entry.targetId, entry.actorName, entry.actorId, entry.details]
                  .join(" ")
                  .toLowerCase()
                  .includes(needle);
              })
              .slice(0, auditPages.visible)
              .map((entry) => (
              <li
                key={entry.id}
                className="border-b border-ink/[0.07] py-2.5 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-semibold text-ink dark:text-white">
                    {`${humanizeKey(entry.action, lang)} `}
                  </strong>
                  <span className="aks-id break-all">
                    {humanizeKey(entry.targetType, lang)}
                    {entry.targetId ? ` · ${entry.targetId}` : ""}
                  </span>
                  {(entry.actorName || entry.actorId) && (
                    <span className="aks-id break-all">
                      {entry.actorName || entry.actorId}
                    </span>
                  )}
                  {entry.createdAt && (
                    <time className="aks-meta tabular-nums">
                      {formatDate(entry.createdAt, lang)}
                    </time>
                  )}
                </p>
                {entry.details && entry.details !== "{}" && (
                  <p className="aks-id mt-1 break-all">
                    {entry.details}
                  </p>
                )}
              </li>
              ))}
          </ul>
          <AdminShowMore
            total={
              audit.filter((entry) => {
                const needle = auditQuery.trim().toLowerCase();
                if (!needle) return true;
                return [entry.action, entry.targetType, entry.targetId, entry.actorName, entry.actorId, entry.details]
                  .join(" ")
                  .toLowerCase()
                  .includes(needle);
              }).length
            }
            visible={auditPages.visible}
            onShowMore={auditPages.showMore}
          />
          </>
        )}
      </Section>
      )}
    </AdminShell>
  );
}

export default function AdminOperationsPage() {
  return (
    <AdminGuard>
      <Suspense fallback={null}>
        <OperationsAdmin />
      </Suspense>
    </AdminGuard>
  );
}
