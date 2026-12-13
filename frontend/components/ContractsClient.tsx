"use client";

// My contracts dashboard + earnings summary (total earned/spent and the
// most recent marketplace coin entries).

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, relativeTime, useI18n } from "@/lib/i18n";
import { fetchMyContracts, type Contract } from "@/lib/marketplace";
import {
  fetchEarningsBreakdown,
  type EarningsBreakdown,
} from "@/lib/studio";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  contractStatusLabel,
  contractStatusTone,
  languageName,
  marketplaceErrorMessage,
  schemeLabel,
  termsText,
  typeLabel,
} from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import { kindLabel } from "./StudioUi";

function ContractCard({ contract, userId }: { contract: Contract; userId: string }) {
  const { t, lang } = useI18n();
  const isWriter = contract.writer.id === userId;
  const terms = termsText(t, contract, lang);
  const accepted = contract.milestones.filter((m) => m.status === "accepted").length;
  return (
    <article className="aks-card group flex flex-col p-5 transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={typeLabel(t, contract.type)} tone="navy" />
        <StatusBadge label={schemeLabel(t, contract.scheme)} tone="ice" />
        <StatusBadge
          label={contractStatusLabel(t, contract.status)}
          tone={contractStatusTone(contract.status)}
        />
      </div>
      <Link href={`/contracts/${contract.id}`}>
        <h2 className="mt-3 break-words font-display text-[22px] font-bold leading-snug text-navy dark:text-white transition hover:text-ice-deep dark:hover:text-ice-bright">
          {contract.novel.title}
        </h2>
      </Link>
      <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
        {languageName(contract.sourceLanguage, lang)}
        {contract.targetLanguage ? ` → ${languageName(contract.targetLanguage, lang)}` : ""} ·{" "}
        {isWriter ? t.ctYouWriter : t.ctYouWorker} ·{" "}
        {isWriter ? contract.worker.displayName : contract.writer.displayName}
      </p>
      {terms && <p className="mt-2 font-semibold text-ice-deep dark:text-ice-bright">{terms}</p>}
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center [&>*]:min-w-0">
        <div className="rounded-xl bg-ice-soft/70 dark:bg-graphite/60 px-2 py-2.5 ring-1 ring-ice-deep/15 dark:ring-white/10 sm:px-3">
          <dt className="break-words text-[11px] font-semibold uppercase tracking-wide text-ink/55 dark:text-white/55 sm:text-xs">
            {t.ctEscrowHeld}
          </dt>
          <dd className="font-display text-lg font-bold text-navy dark:text-white">
            {formatCount(contract.escrow.held, lang)}
          </dd>
        </div>
        <div className="rounded-xl bg-ice-soft/70 dark:bg-graphite/60 px-2 py-2.5 ring-1 ring-ice-deep/15 dark:ring-white/10 sm:px-3">
          <dt className="break-words text-[11px] font-semibold uppercase tracking-wide text-ink/55 dark:text-white/55 sm:text-xs">
            {t.ctEscrowReleased}
          </dt>
          <dd className="font-display text-lg font-bold text-navy dark:text-white">
            {formatCount(contract.escrow.released, lang)}
          </dd>
        </div>
        <div className="rounded-xl bg-ice-soft/70 dark:bg-graphite/60 px-2 py-2.5 ring-1 ring-ice-deep/15 dark:ring-white/10 sm:px-3">
          <dt className="break-words text-[11px] font-semibold uppercase tracking-wide text-ink/55 dark:text-white/55 sm:text-xs">
            {t.ctProgress}
          </dt>
          <dd className="font-display text-lg font-bold text-navy dark:text-white">
            {accepted}/{contract.chaptersCount}
          </dd>
        </div>
      </dl>
      <div className="mt-auto pt-4">
        <PendingLink
          href={`/contracts/${contract.id}`}
          className="aks-btn-secondary w-full !px-4 text-sm sm:w-auto"
        >
          {t.ctViewContract}
        </PendingLink>
      </div>
    </article>
  );
}

export function ContractsClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [contracts, setContracts] = useState<Contract[] | null>(null);
  const [earnings, setEarnings] = useState<EarningsBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    const [contractsResult, earningsResult] = await Promise.allSettled([
      fetchMyContracts(),
      fetchEarningsBreakdown(),
    ]);
    if (contractsResult.status === "fulfilled") {
      setContracts(contractsResult.value);
    } else if (
      contractsResult.reason instanceof ApiError &&
      contractsResult.reason.status === 401
    ) {
      setNeedsLogin(true);
      setContracts([]);
    } else {
      setError(marketplaceErrorMessage(t, contractsResult.reason));
      setContracts([]);
    }
    // Earnings is a summary panel — its failure must not hide contracts.
    setEarnings(earningsResult.status === "fulfilled" ? earningsResult.value : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (authLoading || !user) return;
    setContracts(null);
    void load();
  }, [authLoading, user, load]);

  if (authLoading) {
    return (
      <div className="grid gap-4 py-10 sm:grid-cols-2" aria-label={t.mpLoading}>
        {[0,1].map((i)=>(<div key={i} aria-hidden="true" className="aks-skeleton h-56" />))}
      </div>
    );
  }
  if (!user || needsLogin) {
    return <LoginPrompt next="/contracts" />;
  }

  return (
    <div className="py-8 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words font-display text-[32px] font-extrabold leading-tight tracking-tight text-navy dark:text-white text-balance sm:text-5xl">{t.ctTitle}</h1>
          <p className="mt-2 max-w-2xl text-ink/75 dark:text-white/75">{t.ctSubtitle}</p>
        </div>
        <PendingLink href="/studio" className="aks-btn-secondary">
          {t.studioBackToStudio}
        </PendingLink>
      </div>

      {earnings && (
        <section aria-label={t.ctEarnings} className="mt-6 relative overflow-hidden rounded-3xl bg-white ring-1 ring-ice-deep/15 dark:bg-graphite dark:ring-white/10 p-5 text-ink dark:text-white shadow-lift sm:p-6">
          <h2 className="font-display text-xl font-bold">{t.ctEarnings}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 min-[560px]:grid-cols-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.yourBalance}
              </p>
              <p className="break-words font-display text-2xl font-bold text-navy dark:text-white sm:text-3xl">
                {formatCount(earnings.balance, lang)} {t.coins}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.ctTotalEarned}
              </p>
              <p className="break-words font-display text-2xl font-bold text-ice-deep dark:text-ice-bright sm:text-3xl">
                {formatCount(earnings.totalEarned, lang)} {t.coins}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.ctTotalSpent}
              </p>
              <p className="break-words font-display text-2xl font-bold sm:text-3xl">
                {formatCount(earnings.totalSpent, lang)} {t.coins}
              </p>
            </div>
          </div>
          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-ink/65 dark:text-white/65">
            {t.ctRecentEntries}
          </h3>
          {earnings.entries.length === 0 ? (
            <p className="mt-2 text-sm text-ink/75 dark:text-white/75">{t.ctNoEntries}</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink/10 dark:divide-white/10">
              {earnings.entries.slice(0, 10).map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    {kindLabel(t, entry.kind)}
                    <span className="text-ink/60 dark:text-white/60"> · {relativeTime(entry.createdAt, lang)}</span>
                  </span>
                  <span
                    className={`whitespace-nowrap font-bold ${entry.amount >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
                  >
                    {entry.amount >= 0 ? "+" : "−"}
                    {formatCount(Math.abs(entry.amount), lang)} {t.coins}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!error && contracts === null && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2" aria-label={t.mpLoading}>{[0,1].map((i)=>(<div key={i} aria-hidden="true" className="aks-skeleton h-48" />))}</div>
      )}
      {!error && contracts !== null && contracts.length === 0 && (
        <div className="mt-12 text-center">
          <p className="text-ink/60 dark:text-white/60">{t.ctEmpty}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <PendingLink href="/marketplace" className="aks-btn-primary">
              {t.navMarketplace} →
            </PendingLink>
            <PendingLink href="/studio" className="aks-btn-secondary">
              {t.studioBackToStudio}
            </PendingLink>
          </div>
        </div>
      )}
      {contracts !== null && contracts.length > 0 && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {contracts.map((contract) => (
            <ContractCard key={contract.id} contract={contract} userId={user.id} />
          ))}
        </div>
      )}
    </div>
  );
}
