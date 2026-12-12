"use client";

// Studio Editor + Studio Translator: my worker-side contracts from
// /me/contracts. Editors edit chapter title/body in-place (PATCH);
// translators track milestones/escrow and deliver via the contract page.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  fetchContract,
  fetchMyContracts,
  type Contract,
} from "@/lib/marketplace";
import {
  fetchMyCapabilities,
  fetchStudioChapter,
  fetchStudioChapters,
  hasCapability,
  patchChapter,
  type MyCapability,
  type StudioChapterMeta,
} from "@/lib/studio";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  SuccessBox,
  contractStatusLabel,
  contractStatusTone,
  languageName,
  schemeLabel,
  termsText,
} from "./MarketplaceUi";
import {
  ActivateCapabilityButton,
  ChapterEditorForm,
  EmptyState,
  LoadingCards,
  StudioHeader,
  StudioSection,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  type ChapterFormValue,
} from "./StudioUi";

function useWorkerContracts(type: "editor" | "translation") {
  const { t } = useI18n();
  const { user } = useAuth();
  const [contracts, setContracts] = useState<Contract[] | null>(null);
  const [capabilities, setCapabilities] = useState<MyCapability[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    setNeedsLogin(false);
    const [contractsResult, capsResult] = await Promise.allSettled([
      fetchMyContracts(),
      fetchMyCapabilities(),
    ]);
    if (capsResult.status === "fulfilled") setCapabilities(capsResult.value);
    else setCapabilities([]);
    if (contractsResult.status === "fulfilled") {
      const mine = contractsResult.value.filter(
        (c) => c.type === type && c.worker.id === user.id,
      );
      if (type === "translation" && mine.length > 0) {
        // Milestone progress lives on the contract detail endpoint.
        const details = await Promise.allSettled(mine.map((c) => fetchContract(c.id)));
        setContracts(
          mine.map((c, i) =>
            details[i].status === "fulfilled"
              ? (details[i] as PromiseFulfilledResult<Contract>).value
              : c,
          ),
        );
      } else {
        setContracts(mine);
      }
    } else if (
      contractsResult.reason instanceof ApiError &&
      contractsResult.reason.status === 401
    ) {
      setNeedsLogin(true);
      setContracts([]);
    } else {
      setContracts([]);
      setError(studioErrorMessage(t, contractsResult.reason));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, type, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    contracts,
    capabilities,
    setCapabilities,
    error,
    needsLogin,
    retry: () => setReloadKey((k) => k + 1),
  };
}

function ContractMeta({ contract }: { contract: Contract }) {
  const { t, lang } = useI18n();
  const terms = termsText(t, contract);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge label={schemeLabel(t, contract.scheme)} tone="ice" />
        <StatusBadge
          label={contractStatusLabel(t, contract.status)}
          tone={contractStatusTone(contract.status)}
        />
      </div>
      <h3 className="mt-2 font-display text-xl font-bold leading-snug text-navy dark:text-white">
        {contract.novel.title}
      </h3>
      <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
        {t.mpWriter}: {contract.writer.displayName} ·{" "}
        {languageName(contract.sourceLanguage, lang)}
        {contract.targetLanguage
          ? ` → ${languageName(contract.targetLanguage, lang)}`
          : ""}
      </p>
      {terms && (
        <p className="mt-1.5 font-semibold text-ice-deep dark:text-ice-bright">{terms}</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Editor studio
// ---------------------------------------------------------------------------

export function StudioEditorClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { contracts, capabilities, setCapabilities, error, needsLogin, retry } =
    useWorkerContracts("editor");
  const [selected, setSelected] = useState<Contract | null>(null);
  const [chapters, setChapters] = useState<StudioChapterMeta[] | null>(null);
  const [chaptersError, setChaptersError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChapterFormValue | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const header = (
    <StudioHeader
      title={t.studioEditorTitle}
      subtitle={t.studioEditorSubtitle}
      actions={
        <Link href="/marketplace" className={secondaryButtonClass}>
          {t.studioFindEditorJobs}
        </Link>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/editor" />
      </div>
    );
  }

  const isEditor = capabilities !== null && hasCapability(capabilities, "editor");

  async function openChapters(contract: Contract) {
    setSelected(contract);
    setChapters(null);
    setChaptersError(null);
    setEditing(null);
    setNotice(null);
    try {
      setChapters(await fetchStudioChapters(contract.novel.slug));
    } catch (err) {
      setChapters([]);
      setChaptersError(studioErrorMessage(t, err));
    }
  }

  async function onEditChapter(chapter: StudioChapterMeta) {
    if (!selected) return;
    setChaptersError(null);
    try {
      const full = await fetchStudioChapter(selected.novel.slug, chapter.number);
      setEditing({
        number: full.number,
        title: full.title,
        body: full.body,
        isLocked: full.isLocked,
        isPublished: full.isPublished,
        unlockCostCoins: full.unlockCostCoins,
      });
    } catch (err) {
      setChaptersError(studioErrorMessage(t, err));
    }
  }

  return (
    <div className="pb-4">
      {header}
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={retry} />}

      {capabilities !== null && !isEditor && (
        <StudioSection title={t.mpTypeEditor} subtitle={t.studioRoleEditorDesc}>
          <ActivateCapabilityButton
            capability="editor"
            label={t.studioActivateEditor}
            onActivated={(cap) => {
              setCapabilities((prev) => [...(prev ?? []), cap]);
              setNotice(t.studioActivatedMsg.replace("{role}", t.mpTypeEditor));
            }}
          />
        </StudioSection>
      )}

      <StudioSection title={t.studioEditorContracts}>
        {contracts === null ? (
          <LoadingCards count={2} />
        ) : contracts.length === 0 && !error ? (
          <EmptyState
            title={t.studioEditorEmpty}
            hint={t.studioEditorEmptyHint}
            action={
              <Link href="/marketplace" className={primaryButtonClass}>
                {t.studioFindEditorJobs}
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {contracts.map((contract) => (
              <article
                key={contract.id}
                className="flex flex-col rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
              >
                <ContractMeta contract={contract} />
                <p className="mt-2 text-sm text-ink/65 dark:text-white/65">
                  {t.ctEscrowReleased}:{" "}
                  <strong className="text-navy dark:text-white">
                    {formatCount(contract.escrow.released, lang)} {t.coins}
                  </strong>{" "}
                  · {t.ctEscrowHeld}:{" "}
                  <strong className="text-navy dark:text-white">
                    {formatCount(contract.escrow.held, lang)} {t.coins}
                  </strong>
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() => void openChapters(contract)}
                    className={primaryButtonClass}
                  >
                    {t.studioEditChapters}
                  </button>
                  <Link href={`/contracts/${contract.id}`} className={secondaryButtonClass}>
                    {t.ctViewContract}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </StudioSection>

      {selected && (
        <StudioSection
          title={`${t.studioChaptersTitle} — ${selected.novel.title}`}
          subtitle={t.studioEditorChapterNote}
          actions={
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setEditing(null);
              }}
              className={secondaryButtonClass}
            >
              {t.studioBackToEditorContracts}
            </button>
          }
        >
          {chaptersError && <ErrorBox message={chaptersError} />}
          {chapters === null ? (
            <LoadingCards count={2} />
          ) : chapters.length === 0 && !chaptersError ? (
            <EmptyState title={t.studioNoChapters} />
          ) : (
            <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
              {chapters.map((chapter) => (
                <li
                  key={chapter.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                >
                  <span className="w-14 shrink-0 font-display text-lg font-extrabold text-ice-deep dark:text-ice-bright">
                    {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-navy dark:text-white">
                      {chapter.title}
                    </span>
                    <span className="block text-[13px] font-medium text-ink/55 dark:text-white/55">
                      {formatCount(chapter.wordCount, lang)} {t.words}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <StatusBadge
                      label={chapter.isPublished ? t.studioPublished : t.studioDraft}
                      tone={chapter.isPublished ? "green" : "muted"}
                    />
                    <StatusBadge
                      label={chapter.isLocked ? t.locked : t.free}
                      tone={chapter.isLocked ? "ice" : "navy"}
                    />
                  </span>
                  <button
                    type="button"
                    onClick={() => void onEditChapter(chapter)}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-ice-deep/25 px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep dark:border-white/20 dark:text-white dark:hover:text-ice-bright"
                  >
                    {t.studioEdit}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {editing && (
            <div className="mt-6 border-t border-ice-deep/10 pt-6 dark:border-white/10">
              <h3 className="mb-4 font-display text-lg font-bold text-navy dark:text-white">
                {t.studioEditChapter} — {t.chapter} {editing.number}
              </h3>
              <ChapterEditorForm
                key={editing.number}
                initial={editing}
                mode="editor"
                submitLabel={t.studioSaveChapter}
                idPrefix="editor-chapter"
                onCancel={() => setEditing(null)}
                onSubmit={async (value) => {
                  const updated = await patchChapter(selected.novel.slug, value.number, {
                    title: value.title,
                    body: value.body,
                  });
                  setChapters((prev) =>
                    (prev ?? []).map((c) => (c.number === updated.number ? updated : c)),
                  );
                  setEditing(null);
                  setNotice(t.studioChapterSaved);
                }}
              />
            </div>
          )}
        </StudioSection>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Translator studio
// ---------------------------------------------------------------------------

export function StudioTranslatorClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const { contracts, capabilities, setCapabilities, error, needsLogin, retry } =
    useWorkerContracts("translation");
  const [notice, setNotice] = useState<string | null>(null);

  const header = (
    <StudioHeader
      title={t.studioTranslatorTitle}
      subtitle={t.studioTranslatorSubtitle}
      actions={
        <Link href="/marketplace" className={secondaryButtonClass}>
          {t.studioFindTranslationJobs}
        </Link>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/translator" />
      </div>
    );
  }

  const isTranslator =
    capabilities !== null && hasCapability(capabilities, "translator");

  return (
    <div className="pb-4">
      {header}
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={retry} />}

      {capabilities !== null && !isTranslator && (
        <StudioSection title={t.mpTranslator} subtitle={t.studioRoleTranslatorDesc}>
          <ActivateCapabilityButton
            capability="translator"
            label={t.studioActivateTranslator}
            onActivated={(cap) => {
              setCapabilities((prev) => [...(prev ?? []), cap]);
              setNotice(t.studioActivatedMsg.replace("{role}", t.mpTranslator));
            }}
          />
        </StudioSection>
      )}

      <StudioSection title={t.studioTranslatorContracts}>
        {contracts === null ? (
          <LoadingCards count={2} />
        ) : contracts.length === 0 && !error ? (
          <EmptyState
            title={t.studioTranslatorEmpty}
            hint={t.studioTranslatorEmptyHint}
            action={
              <Link href="/marketplace" className={primaryButtonClass}>
                {t.studioFindTranslationJobs}
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {contracts.map((contract) => {
              const delivered = contract.milestones.length;
              const accepted = contract.milestones.filter(
                (m) => m.status === "accepted",
              ).length;
              return (
                <article
                  key={contract.id}
                  className="flex flex-col rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  <ContractMeta contract={contract} />
                  <p className="mt-1.5 text-sm text-ink/65 dark:text-white/65">
                    {contract.translatedNovel
                      ? `→ ${contract.translatedNovel.title}`
                      : t.studioNotYetTranslated}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                    {[
                      {
                        label: t.studioDelivered,
                        value: `${delivered}/${contract.chaptersCount}`,
                      },
                      {
                        label: t.ctMilestoneAccepted,
                        value: `${accepted}/${contract.chaptersCount}`,
                      },
                      {
                        label: t.ctEscrowHeld,
                        value: formatCount(contract.escrow.held, lang),
                      },
                      {
                        label: t.ctEscrowReleased,
                        value: formatCount(contract.escrow.released, lang),
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="min-w-0 rounded-xl bg-ice-soft/70 px-2 py-2.5 ring-1 ring-ice-deep/15 dark:bg-graphite/60 dark:ring-white/10"
                      >
                        <dt className="break-words text-[11px] font-semibold uppercase tracking-wide text-ink/55 dark:text-white/55">
                          {stat.label}
                        </dt>
                        <dd className="font-display text-lg font-bold text-navy dark:text-white">
                          {stat.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link href={`/contracts/${contract.id}`} className={primaryButtonClass}>
                      {t.ctDeliver}
                    </Link>
                    <Link
                      href={`/contracts/${contract.id}`}
                      className={secondaryButtonClass}
                    >
                      {t.ctViewContract}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </StudioSection>
    </div>
  );
}
