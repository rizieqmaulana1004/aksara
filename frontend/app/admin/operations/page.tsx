"use client";

// Admin operations & moderation: overview counters/queues, report
// queue (dismiss / hide comment / take down novel), studio dispute
// decisions, dispute-hold release, coin-abuse flags, manual coin
// adjustment, user suspension, and the audit log. Every mutation is
// confirmed first and written to the audit log server-side; this
// page never decides amounts — the API validates caps, outcomes,
// and state transitions. AdminGuard is UX only; the API enforces
// admin|super_admin on every endpoint.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AdminGuard,
  AdminPageHeading,
  adminErrorMessage,
} from "@/components/AdminUi";
import { ErrorBox, SuccessBox } from "@/components/MarketplaceUi";
import { useI18n, type UiLanguage } from "@/lib/i18n";
import {
  adminAdjustCoins,
  adminAuditLog,
  adminListAbuseFlags,
  adminListReports,
  adminOverview,
  adminReleaseDisputeHolds,
  adminResolveContractDispute,
  adminResolveAbuseFlag,
  adminResolveReport,
  adminResolveStudioDispute,
  adminSuspendUser,
  adminUnsuspendUser,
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
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="mt-12">
      <h2 className="aks-section-title">{title}</h2>
      {hint && (
        <p className="mt-1.5 max-w-2xl text-sm font-semibold leading-relaxed text-ink/65 dark:text-white/65">
          {hint}
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <p className="border-t border-ice-deep/15 py-5 font-reader text-[17px] italic text-ink/60 dark:border-white/10 dark:text-white/60">
      {text}
    </p>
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

/** Flatten nested overview counters into label/value pairs. */
function overviewCounters(
  overview: AdminOverview | null,
): [string, string][] {
  if (!overview) return [];
  const pairs: [string, string][] = [];
  const walk = (prefix: string, value: unknown) => {
    if (typeof value === "number" || typeof value === "boolean") {
      pairs.push([prefix, String(value)]);
      return;
    }
    const record = asRecord(value);
    if (record) {
      for (const [key, inner] of Object.entries(record)) {
        if (Array.isArray(inner)) continue; // queues render below
        walk(prefix ? `${prefix} · ${key}` : key, inner);
      }
    }
  };
  for (const [key, value] of Object.entries(overview)) {
    if (Array.isArray(value)) continue;
    walk(key, value);
  }
  return pairs;
}

function OperationsAdmin() {
  const { t, lang } = useI18n();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [flags, setFlags] = useState<CoinAbuseFlag[]>([]);
  const [audit, setAudit] = useState<AdminAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const requestSeq = useRef(0);

  // Manual-action forms (usable even when a queue endpoint is empty
  // or the overview shape carries no queue rows).
  const [disputeRefType, setDisputeRefType] =
    useState<StudioDisputeRefType>("cover_contract");
  const [disputeId, setDisputeId] = useState("");
  const [holdContractId, setHoldContractId] = useState("");
  const [adjustUserId, setAdjustUserId] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const adjustKeyRef = useRef<string | null>(null);
  const [suspendUserId, setSuspendUserId] = useState("");
  const [suspendReason, setSuspendReason] = useState("");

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
    if (!window.confirm(t.admConfirmAction)) return;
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

  const scalarOverview = overviewCounters(overview);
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

  function onAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    const amount = Number.parseInt(adjustAmount, 10);
    if (!adjustUserId.trim() || !Number.isFinite(amount) || amount === 0) {
      return;
    }
    // One idempotency key per deliberate adjustment: a retry after
    // a network failure replays instead of double-granting.
    adjustKeyRef.current ??=
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `adj-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const key = adjustKeyRef.current;
    void runAction("adjust", async () => {
      const result = await adminAdjustCoins({
        userId: adjustUserId.trim(),
        amount,
        reason: adjustReason.trim(),
        idempotencyKey: key,
      });
      adjustKeyRef.current = null;
      setAdjustAmount("");
      setAdjustReason("");
      return t.admAdjustDone.replace("{balance}", String(result.balance));
    });
  }

  return (
    <div className="pb-6">
      <AdminPageHeading
        title={t.admOpsTitle}
        subtitle={t.admOpsSubtitle}
        backHref="/admin"
      />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="aks-btn-secondary aks-btn-sm"
        >
          {loading ? t.mpLoading : t.admRefresh}
        </button>
      </div>
      {loadError && (
        <div className="mt-5">
          <ErrorBox message={loadError} />
        </div>
      )}
      {actionError && (
        <div className="mt-5">
          <ErrorBox message={actionError} />
        </div>
      )}
      {notice && (
        <div className="mt-5">
          <SuccessBox message={notice} />
        </div>
      )}

      <Section title={t.admOverview}>
        {scalarOverview.length === 0 ? (
          <EmptyNote text={t.admOverviewEmpty} />
        ) : (
          <dl className="grid gap-x-10 border-t border-ice-deep/15 dark:border-white/10 sm:grid-cols-2 lg:grid-cols-3">
            {scalarOverview.map(([key, value]) => (
              <div
                key={key}
                className="flex items-baseline justify-between gap-4 border-b border-ice-deep/10 py-3 dark:border-white/[0.07]"
              >
                <dt className="text-sm font-bold text-ink/65 dark:text-white/65">
                  {key.replace(/_/g, " ")}
                </dt>
                <dd className="font-display text-xl font-extrabold tabular-nums text-navy dark:text-white">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Section>

      <Section title={t.admReports}>
        {reports.length === 0 ? (
          <EmptyNote text={t.admReportsEmpty} />
        ) : (
          <ul className="border-t border-ice-deep/15 dark:border-white/10">
            {reports.map((report) => (
              <li
                key={report.id}
                className="border-b border-ice-deep/10 py-4 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-extrabold text-navy dark:text-white">
                    {report.targetType || t.admTarget}
                  </strong>
                  <span className="break-all font-semibold text-ink/60 dark:text-white/60">
                    {report.targetId}
                  </span>
                  <span className="font-semibold text-ink/50 dark:text-white/50">
                    {`${t.admStatusLabel}: ${report.status}`}
                  </span>
                  {report.createdAt && (
                    <time className="font-semibold text-ink/50 dark:text-white/50">
                      {formatDate(report.createdAt, lang)}
                    </time>
                  )}
                </p>
                {report.context && (
                  <p className="mt-1 font-semibold text-ink/80 dark:text-white/80">
                    {report.context}
                  </p>
                )}
                <p className="mt-1 leading-relaxed text-ink/85 dark:text-white/85">
                  {report.reason}
                </p>
                {report.reporterName && (
                  <p className="mt-1 text-sm font-semibold text-ink/55 dark:text-white/55">
                    {`${t.mpWriter}: ${report.reporterName}`}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2.5">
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
        )}
      </Section>

      <Section title={t.admDisputes} hint={t.admDisputesHint}>
        {disputes.length > 0 && (
          <ul className="mb-6 border-t border-ice-deep/15 dark:border-white/10">
            {disputes.map((dispute) => (
              <li
                key={`${dispute.refType}-${dispute.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ice-deep/10 py-3.5 dark:border-white/[0.07]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-navy dark:text-white">
                    {dispute.label}
                  </span>
                  <span className="block break-all text-sm font-semibold text-ink/55 dark:text-white/55">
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
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy !== null || !disputeId.trim()}
            onClick={() => resolveDispute(disputeRefType, disputeId, "worker")}
            className="aks-btn-primary aks-btn-sm"
          >
            {`${t.admResolve}: ${t.admOutcomeWorker}`}
          </button>
          <button
            type="button"
            disabled={busy !== null || !disputeId.trim()}
            onClick={() => resolveDispute(disputeRefType, disputeId, "writer")}
            className="aks-btn-secondary aks-btn-sm"
          >
            {`${t.admResolve}: ${t.admOutcomeWriter}`}
          </button>
        </div>
      </Section>

      <Section title={t.admHoldRelease} hint={t.admHoldHint}>
        {holdGroups.length > 0 && (
          <ul className="mb-6 border-t border-ice-deep/15 dark:border-white/10">
            {holdGroups.map((hold) => (
              <li
                key={hold.contractId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ice-deep/10 py-3.5 dark:border-white/[0.07]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-all font-bold text-navy dark:text-white">
                    {hold.contractId}
                  </span>
                  <span className="block text-sm font-semibold text-ink/55 dark:text-white/55">
                    {`${hold.status} · ${hold.holds} · ${hold.totalCoins} ${t.coins}`}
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
        <div className="mt-3 flex flex-wrap gap-2.5">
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
                  ? "aks-btn-primary aks-btn-sm"
                  : "aks-btn-secondary aks-btn-sm"
              }
            >
              {outcome === "worker" ? t.admOutcomeWorker : t.admOutcomeWriter}
            </button>
          ))}
        </div>
      </Section>

      {contractDisputes.length > 0 && (
        <Section title={t.admContractDisputes}>
          <ul className="border-t border-ice-deep/15 dark:border-white/10">
            {contractDisputes.map((dispute) => (
              <li
                key={dispute.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ice-deep/10 py-3.5 dark:border-white/[0.07]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-navy dark:text-white">
                    {dispute.label}
                  </span>
                  <span className="block break-all text-sm font-semibold text-ink/55 dark:text-white/55">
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
        </Section>
      )}

      <Section title={t.admAbuseFlags}>
        {flags.length === 0 ? (
          <EmptyNote text={t.admAbuseEmpty} />
        ) : (
          <ul className="border-t border-ice-deep/15 dark:border-white/10">
            {flags.map((flag) => (
              <li
                key={flag.id}
                className="border-b border-ice-deep/10 py-4 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-extrabold text-navy dark:text-white">
                    {flag.displayName}
                  </strong>
                  <span className="break-all font-semibold text-ink/60 dark:text-white/60">
                    {flag.userId}
                  </span>
                  {flag.createdAt && (
                    <time className="font-semibold text-ink/50 dark:text-white/50">
                      {formatDate(flag.createdAt, lang)}
                    </time>
                  )}
                </p>
                <p className="mt-1 leading-relaxed text-ink/85 dark:text-white/85">
                  {flag.reason}
                </p>
                {flag.evidence && flag.evidence !== "{}" && (
                  <p className="mt-1 break-all text-sm font-semibold text-ink/55 dark:text-white/55">
                    {flag.evidence}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2.5">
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
        )}
      </Section>

      <Section title={t.admAdjustCoins} hint={t.admAdjustHint}>
        <form onSubmit={onAdjustSubmit} className="grid max-w-2xl gap-4">
          <div>
            <label htmlFor="adjust-user-id" className="aks-label">
              {t.admUserId}
            </label>
            <input
              id="adjust-user-id"
              value={adjustUserId}
              onChange={(e) => setAdjustUserId(e.target.value)}
              className="aks-input"
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label htmlFor="adjust-amount" className="aks-label">
              {t.admAmount}
            </label>
            <input
              id="adjust-amount"
              type="number"
              step={1}
              min={-10000}
              max={10000}
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              className="aks-input"
              required
            />
          </div>
          <div>
            <label htmlFor="adjust-reason" className="aks-label">
              {t.admReason}
            </label>
            <input
              id="adjust-reason"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="aks-input"
              maxLength={500}
              required
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={busy !== null}
              className="aks-btn-primary"
            >
              {t.admAdjustSubmit}
            </button>
          </div>
        </form>
      </Section>

      <Section title={t.admSuspend} hint={t.admSuspendHint}>
        <div className="grid max-w-2xl gap-4">
          <div>
            <label htmlFor="suspend-user-id" className="aks-label">
              {t.admUserId}
            </label>
            <input
              id="suspend-user-id"
              value={suspendUserId}
              onChange={(e) => setSuspendUserId(e.target.value)}
              className="aks-input"
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="suspend-reason" className="aks-label">
              {t.admReason}
            </label>
            <input
              id="suspend-reason"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              className="aks-input"
              maxLength={500}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={
              busy !== null || !suspendUserId.trim() || !suspendReason.trim()
            }
            onClick={() =>
              void runAction("suspend", async () => {
                await adminSuspendUser(
                  suspendUserId.trim(),
                  suspendReason.trim(),
                );
                setSuspendReason("");
              })
            }
            className="aks-btn-danger"
          >
            {t.admSuspendSubmit}
          </button>
          <button
            type="button"
            disabled={busy !== null || !suspendUserId.trim()}
            onClick={() =>
              void runAction("unsuspend", async () => {
                await adminUnsuspendUser(suspendUserId.trim());
              })
            }
            className="aks-btn-secondary"
          >
            {t.admUnsuspendSubmit}
          </button>
        </div>
      </Section>

      <Section title={t.admAuditLog}>
        {audit.length === 0 ? (
          <EmptyNote text={t.admAuditEmpty} />
        ) : (
          <ul className="border-t border-ice-deep/15 dark:border-white/10">
            {audit.map((entry) => (
              <li
                key={entry.id}
                className="border-b border-ice-deep/10 py-3 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <strong className="font-extrabold text-navy dark:text-white">
                    {entry.action}
                  </strong>
                  <span className="break-all font-semibold text-ink/60 dark:text-white/60">
                    {entry.targetType}
                    {entry.targetId ? ` · ${entry.targetId}` : ""}
                  </span>
                  {(entry.actorName || entry.actorId) && (
                    <span className="break-all font-semibold text-ink/55 dark:text-white/55">
                      {entry.actorName || entry.actorId}
                    </span>
                  )}
                  {entry.createdAt && (
                    <time className="font-semibold text-ink/50 dark:text-white/50">
                      {formatDate(entry.createdAt, lang)}
                    </time>
                  )}
                </p>
                {entry.details && entry.details !== "{}" && (
                  <p className="mt-1 break-all text-sm font-semibold text-ink/55 dark:text-white/55">
                    {entry.details}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

export default function AdminOperationsPage() {
  return (
    <AdminGuard>
      <OperationsAdmin />
    </AdminGuard>
  );
}
