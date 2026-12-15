"use client";

// My contracts dashboard + earnings summary (total earned/spent and the
// most recent marketplace coin entries).

import { useCallback, useEffect, useRef, useState } from "react";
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
    <article className="border-t-2 border-ice-deep/60 py-4 dark:border-ice-bright/50">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ice-deep dark:text-ice-bright">
          {typeLabel(t, contract.type)}
          <span aria-hidden="true" className="mx-1.5 text-ink/30 dark:text-white/30">{" · "}</span>
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {schemeLabel(t, contract.scheme)}
          </span>
        </p>
        <span className="ml-auto">
          <StatusBadge
            label={contractStatusLabel(t, contract.status)}
            tone={contractStatusTone(contract.status)}
          />
        </span>
      </div>
      {/* One link per contract: the title. No duplicate button below. */}
      <h2 className="mt-2.5 font-reader text-[22px] font-semibold leading-snug text-ink dark:text-white">
        <PendingLink
          href={`/contracts/${contract.id}`}
          className="break-words underline-offset-4 transition hover:text-ice-deep hover:underline dark:hover:text-ice-bright"
        >
          {contract.novel.title}
          <span aria-hidden="true" className="ml-1.5 text-ice-deep/60 dark:text-ice-bright/70">{" →"}</span>
        </PendingLink>
      </h2>
      <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
        {`${languageName(contract.sourceLanguage, lang)}${contract.targetLanguage ? ` → ${languageName(contract.targetLanguage, lang)}` : ""} · ${isWriter ? t.ctYouWriter : t.ctYouWorker} · ${isWriter ? contract.worker.displayName : contract.writer.displayName}`}
      </p>
      {terms && <p className="mt-1.5 font-semibold text-ice-deep dark:text-ice-bright">{terms}</p>}
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2 border-t border-ice-deep/10 pt-3 dark:border-white/[0.07]">
        {[
          { label: t.ctEscrowHeld, value: formatCount(contract.escrow.held, lang) },
          { label: t.ctEscrowReleased, value: formatCount(contract.escrow.released, lang) },
          { label: t.ctProgress, value: `${accepted}/${contract.chaptersCount}` },
        ].map((stat) => (
          <div key={stat.label}>
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
              {stat.label}
            </dt>
            <dd className="font-display text-lg font-extrabold tabular-nums text-navy dark:text-white">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function ContractsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="py-8 sm:py-10">
      <p className="text-sm font-bold text-ink/60 dark:text-white/60">{label}</p>
      <div aria-hidden="true" className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="border-t-2 border-ice-deep/30 pt-4 dark:border-ice-bright/30">
            <div className="aks-skeleton h-3.5 w-2/5" />
            <div className="aks-skeleton mt-3 h-6 w-4/5" />
            <div className="aks-skeleton mt-2.5 h-4 w-3/5" />
            <div className="mt-4 flex gap-7 border-t border-ice-deep/10 pt-3 dark:border-white/[0.07]">
              <div className="aks-skeleton h-8 w-16" />
              <div className="aks-skeleton h-8 w-16" />
              <div className="aks-skeleton h-8 w-16" />
            </div>
          </div>
        ))}
      </div>
    </div>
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
    // Each panel renders as soon as ITS fetch lands: awaiting both
    // (allSettled) made the slower earnings summary hold the whole
    // contract list hostage behind the skeleton.
    void fetchEarningsBreakdown()
      .then(setEarnings)
      .catch(() => setEarnings(null));
    try {
      setContracts(await fetchMyContracts());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setNeedsLogin(true);
        setContracts([]);
      } else {
        setError(marketplaceErrorMessage(t, err));
        setContracts([]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // Keyed by user id, not the user object: a /me roles refresh
  // replaces the object for the SAME account and must not reset
  // the list to a skeleton + refetch everything.
  const userId = user?.id ?? null;
  const loadedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading || !userId) return;
    // Skeleton only for a different account's first load; an
    // explicit retry keeps the current list on screen.
    if (loadedForRef.current !== userId) {
      loadedForRef.current = userId;
      setContracts(null);
      setEarnings(null);
    }
    void load();
  }, [authLoading, userId, load]);

  if (authLoading) {
    return <ContractsSkeleton label={t.mpLoading} />;
  }
  if (!user || needsLogin) {
    return <LoginPrompt next="/contracts" />;
  }

  return (
    <div className="py-8 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words font-reader text-[34px] font-semibold leading-tight text-ink dark:text-white text-balance sm:text-[40px]">{t.ctTitle}</h1>
          <p className="mt-2 max-w-2xl text-ink/75 dark:text-white/75">{t.ctSubtitle}</p>
        </div>
        <PendingLink href="/studio" className="aks-btn-secondary">
          {t.studioBackToStudio}
        </PendingLink>
      </div>

      {earnings &&
        // Empty state stays human: no row of zeros above it when
        // there are no contracts and nothing has moved yet. Balance
        // still shows in the header/profile.
        !(
          contracts !== null &&
          contracts.length === 0 &&
          earnings.totalEarned === 0 &&
          earnings.totalSpent === 0 &&
          earnings.entries.length === 0
        ) && (
        <section aria-label={t.ctEarnings} className="mt-8 border-y-2 border-ice-deep/70 py-6 text-ink dark:border-ice-bright/60 dark:text-white">
          <h2 className="font-reader text-[24px] font-semibold">{t.ctEarnings}</h2>
          <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          <div className="min-w-0">
          <div className="grid grid-cols-1 content-start gap-5 min-[560px]:grid-cols-3 lg:grid-cols-1 lg:gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.yourBalance}
              </p>
              <p className="break-words font-display text-2xl font-bold tabular-nums text-ink dark:text-white sm:text-3xl">
                {`${formatCount(earnings.balance, lang)} ${t.coins}}`}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.ctTotalEarned}
              </p>
              <p className="break-words font-display text-2xl font-bold tabular-nums text-ice-deep dark:text-ice-bright sm:text-3xl">
                {`${formatCount(earnings.totalEarned, lang)} ${t.coins}}`}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/65 dark:text-white/65">
                {t.ctTotalSpent}
              </p>
              <p className="break-words font-display text-2xl font-bold tabular-nums sm:text-3xl">
                {`${formatCount(earnings.totalSpent, lang)} ${t.coins}}`}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[13px] font-medium leading-relaxed text-ink/60 dark:text-white/60">
            {lang === "id"
              ? "Total dikeluarkan mencakup buka bab berbayar dan dana kontrak (escrow/retainer). Total penghasilan hanya koin dari karya & kontrak — check-in dan hadiah baca tidak dihitung sebagai penghasilan, jadi aktivitas di bawah bisa lebih besar dari total penghasilan."
              : "Total spent covers paid-chapter unlocks and contract funds (escrow/retainer). Total earned only counts coins from your work and contracts — check-ins and reading rewards are not earnings, so the activity below can exceed total earned."}
          </p>
          </div>
          <div className="min-w-0 lg:border-l lg:border-ice-deep/15 lg:pl-10 dark:lg:border-white/10">
          <h3 className="text-sm font-bold uppercase tracking-wide text-ink/65 dark:text-white/65">
            {t.ctRecentEntries}
          </h3>
          {earnings.entries.length === 0 ? (
            <p className="mt-2 text-sm text-ink/75 dark:text-white/75">{t.ctNoEntries}</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink/10 dark:divide-white/10">
              {earnings.entries.slice(0, 10).map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    {kindLabel(t, entry.kind, lang)}
                    <span className="text-ink/60 dark:text-white/60"> · {relativeTime(entry.createdAt, lang)}</span>
                  </span>
                  <span
                    className={`whitespace-nowrap font-bold ${entry.amount >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
                  >
                    {entry.amount >= 0 ? "+" : "−"}
                    {`${formatCount(Math.abs(entry.amount), lang)} ${t.coins}}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          </div>
          </div>
        </section>
      )}

      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!error && contracts === null && <ContractsSkeleton label={t.mpLoading} />}
      {!error && contracts !== null && contracts.length === 0 && (
        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          <div className="min-w-0">
          <h2 className="font-reader text-[27px] font-semibold leading-tight text-ink dark:text-white">
            {t.ctEmpty}
          </h2>
          <p className="mt-2 leading-relaxed text-ink/65 dark:text-white/65">
            {lang === "id"
              ? "Kontrak terbentuk saat tawaran diterima di Marketplace. Dana koin ditahan (escrow) sampai bab atau pekerjaan diterima, jadi kedua pihak aman."
              : "A contract forms when a bid is accepted in the Marketplace. Coins are held (escrow) until the chapter or work is accepted, so both sides are protected."}
          </p>
          <PendingLink href="/marketplace" className="aks-btn-primary mt-5">
            {`${t.navMarketplace} →`}
          </PendingLink>
          </div>
          <div className="border-t-2 border-ice-deep/60 pt-4 dark:border-ice-bright/50 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0 dark:lg:border-white/15">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
              {lang === "id" ? "Dari lowongan jadi kontrak" : "From job to contract"}
            </h3>
            <ol className="mt-3 space-y-3.5 text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
              {(lang === "id"
                ? [
                    "Terima satu tawaran di Marketplace — kontrak terbentuk otomatis.",
                    "Koin masuk escrow; pekerja mengerjakan bab demi bab.",
                    "Bab yang kamu terima mencairkan koinnya. Sengketa bisa diajukan kapan pun.",
                  ]
                : [
                    "Accept a bid in the Marketplace — the contract forms automatically.",
                    "Coins move into escrow while the work proceeds chapter by chapter.",
                    "Each accepted chapter releases its coins. Disputes can be raised anytime.",
                  ]).map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span aria-hidden="true" className="font-reader text-lg font-semibold leading-snug text-ice-deep dark:text-ice-bright">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {contracts !== null && contracts.length > 0 && (
        <div className="mt-8 grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {contracts.map((contract) => (
            <ContractCard key={contract.id} contract={contract} userId={user.id} />
          ))}
        </div>
      )}
    </div>
  );
}
