"use client";

// Creator Studio hub: greeting, role overview cards with activation,
// earnings summary (balance, by-role breakdown, recent entries), and
// quick actions. Honest states only — no fake data when the API is down.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  becomeAuthor,
  fetchEarningsBreakdown,
  fetchMyCapabilities,
  hasCapability,
  type EarningsBreakdown,
  type MyCapability,
  type StudioCapability,
} from "@/lib/studio";
import { ErrorBox, LoginPrompt, StatusBadge, SuccessBox } from "./MarketplaceUi";
import { FanficOffersInbox } from "./FanficUi";
import {
  ActivateCapabilityButton,
  LoadingCards,
  StudioHeader,
  StudioSection,
  formatDate,
  kindLabel,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
} from "./StudioUi";

interface RoleCard {
  key: string;
  title: string;
  description: string;
  active: boolean;
  openHref: string;
  openLabel: string;
  capability?: StudioCapability;
}

export function StudioHubClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, updateUser, setBalance } = useAuth();
  const [capabilities, setCapabilities] = useState<MyCapability[] | null>(null);
  const [earnings, setEarnings] = useState<EarningsBreakdown | null>(null);
  const [capsError, setCapsError] = useState<string | null>(null);
  const [earningsError, setEarningsError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [becomingAuthor, setBecomingAuthor] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setCapsError(null);
    setEarningsError(null);
    setNeedsLogin(false);
    const [capsResult, earningsResult] = await Promise.allSettled([
      fetchMyCapabilities(),
      fetchEarningsBreakdown(),
    ]);
    if (capsResult.status === "fulfilled") {
      setCapabilities(capsResult.value);
    } else if (capsResult.reason instanceof ApiError && capsResult.reason.status === 401) {
      setNeedsLogin(true);
      setCapabilities([]);
    } else {
      setCapabilities([]);
      setCapsError(studioErrorMessage(t, capsResult.reason));
    }
    if (earningsResult.status === "fulfilled") {
      setEarnings(earningsResult.value);
      setBalance(earningsResult.value.balance);
    } else if (
      !(earningsResult.reason instanceof ApiError && earningsResult.reason.status === 401)
    ) {
      setEarningsError(studioErrorMessage(t, earningsResult.reason));
    }
    // t identity changes with language; reloadKey drives manual retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, setBalance]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (authLoading) {
    return (
      <div className="pb-4">
        <StudioHeader title={t.studioTitle} subtitle={t.studioSubtitle} />
        <LoadingCards />
      </div>
    );
  }

  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        <StudioHeader title={t.studioTitle} subtitle={t.studioLoginBody} />
        <LoginPrompt next="/studio" />
      </div>
    );
  }

  const caps = capabilities ?? [];
  const isWriter = user.role !== "reader";
  const roleCards: RoleCard[] = [
    {
      key: "writer",
      title: t.studioRoleWriter,
      description: t.studioRoleWriterDesc,
      active: isWriter,
      openHref: "/studio/novels",
      openLabel: t.studioOpenWriter,
    },
    {
      key: "editor",
      title: t.mpTypeEditor,
      description: t.studioRoleEditorDesc,
      active: hasCapability(caps, "editor"),
      openHref: "/studio/editor",
      openLabel: t.studioOpenEditor,
      capability: "editor",
    },
    {
      key: "translator",
      title: t.mpTranslator,
      description: t.studioRoleTranslatorDesc,
      active: hasCapability(caps, "translator"),
      openHref: "/studio/translator",
      openLabel: t.studioOpenTranslator,
      capability: "translator",
    },
    {
      key: "illustrator",
      title: t.studioRoleIllustrator,
      description: t.studioRoleIllustratorDesc,
      active: hasCapability(caps, "illustrator"),
      openHref: "/studio/illustrator",
      openLabel: t.studioOpenIllustrator,
      capability: "illustrator",
    },
    {
      key: "voice_over",
      title: t.studioRoleVoice,
      description: t.studioRoleVoiceDesc,
      active: hasCapability(caps, "voice_over"),
      openHref: "/studio/voice",
      openLabel: t.studioOpenVoice,
    },
  ];

  async function onBecomeAuthor() {
    setBecomingAuthor(true);
    setNotice(null);
    try {
      const refreshed = await becomeAuthor();
      updateUser(refreshed);
      setNotice(t.studioActivatedMsg.replace("{role}", t.studioRoleWriter));
    } catch (err) {
      setCapsError(studioErrorMessage(t, err));
    } finally {
      setBecomingAuthor(false);
    }
  }

  function onCapabilityActivated(capability: MyCapability, roleTitle: string) {
    setCapabilities((prev) => [
      ...(prev ?? []).filter((c) => c.capability !== capability.capability),
      capability,
    ]);
    setNotice(t.studioActivatedMsg.replace("{role}", roleTitle));
  }

  const byRole = earnings
    ? [
        { label: t.studioRoleWriter, value: earnings.byRole.writer },
        { label: t.mpTranslator, value: earnings.byRole.translator },
        { label: t.mpTypeEditor, value: earnings.byRole.editor },
        { label: t.studioRoleVoice, value: earnings.byRole.voiceOver },
        { label: t.studioRoleIllustrator, value: earnings.byRole.illustrator },
        { label: t.fanficOriginalAuthor, value: earnings.byRole.originalAuthor },
        { label: t.studioRoleOther, value: earnings.byRole.other },
      ]
    : [];

  return (
    <div className="pb-4">
      <StudioHeader
        title={t.studioGreeting.replace("{name}", user.displayName)}
        subtitle={t.studioSubtitle}
        actions={
          <Link href="/studio/novels/new" className={primaryButtonClass}>
            {t.studioWriteNew}
          </Link>
        }
      />

      {notice && <SuccessBox message={notice} />}
      {capsError && (
        <ErrorBox message={capsError} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      {/* Quick actions */}
      <nav aria-label={t.studioQuickTitle} className="mt-6 flex flex-wrap gap-2">
        <Link href="/studio/novels/new" className={secondaryButtonClass}>
          {t.studioWriteNew}
        </Link>
        <Link href="/marketplace" className={secondaryButtonClass}>
          {t.studioViewMarketplace}
        </Link>
        <Link href="/contracts" className={secondaryButtonClass}>
          {t.studioMyContracts}
        </Link>
      </nav>

      {/* Role overview */}
      <StudioSection title={t.studioRolesTitle}>
        {capabilities === null ? (
          <LoadingCards count={5} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {roleCards.map((card) => (
              <article
                key={card.key}
                className="flex flex-col rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-lg font-bold text-navy dark:text-white">
                    {card.title}
                  </h3>
                  <StatusBadge
                    label={card.active ? t.studioActive : t.studioInactive}
                    tone={card.active ? "green" : "muted"}
                  />
                </div>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
                  {card.description}
                </p>
                <div className="mt-4">
                  {card.active ? (
                    <Link href={card.openHref} className={secondaryButtonClass}>
                      {card.openLabel}
                    </Link>
                  ) : card.key === "writer" ? (
                    <button
                      type="button"
                      disabled={becomingAuthor}
                      onClick={onBecomeAuthor}
                      className={primaryButtonClass}
                    >
                      {becomingAuthor ? t.studioActivating : t.studioBecomeAuthor}
                    </button>
                  ) : card.capability ? (
                    <ActivateCapabilityButton
                      capability={card.capability}
                      label={`${t.studioActivate} ${card.title}`}
                      onActivated={(cap) => onCapabilityActivated(cap, card.title)}
                    />
                  ) : (
                    <Link href="/studio/voice" className={primaryButtonClass}>
                      {t.studioSetupVoice}
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </StudioSection>

      {/* Earnings */}
      <StudioSection title={t.studioEarningsTitle}>
        {earningsError ? (
          <ErrorBox
            message={earningsError}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        ) : earnings === null ? (
          <LoadingCards count={3} />
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 text-center sm:gap-3">
              {[
                { label: t.yourBalance, value: earnings.balance },
                { label: t.ctTotalEarned, value: earnings.totalEarned },
                { label: t.ctTotalSpent, value: earnings.totalSpent },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="min-w-0 rounded-xl bg-ice-soft/70 px-2 py-3 ring-1 ring-ice-deep/15 dark:bg-graphite/60 dark:ring-white/10 sm:px-3"
                >
                  <dt className="break-words text-[11px] font-semibold uppercase tracking-wide text-ink/55 dark:text-white/55 sm:text-xs">
                    {stat.label}
                  </dt>
                  <dd className="mt-0.5 font-display text-xl font-extrabold text-navy dark:text-white sm:text-2xl">
                    {formatCount(stat.value, lang)}{" "}
                    <span className="text-sm font-bold text-ink/55 dark:text-white/55">
                      {t.coins}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>

            <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
              {t.studioByRole}
            </h3>
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
              {byRole.map((row) => (
                <div
                  key={row.label}
                  className="min-w-0 rounded-xl border border-ice-deep/15 px-3 py-2.5 dark:border-white/10"
                >
                  <dt className="truncate text-xs font-semibold text-ink/60 dark:text-white/60">
                    {row.label}
                  </dt>
                  <dd className="font-display text-lg font-bold text-ice-deep dark:text-ice-bright">
                    {formatCount(row.value, lang)}
                  </dd>
                </div>
              ))}
            </dl>

            <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
              {t.ctRecentEntries}
            </h3>
            {earnings.entries.length === 0 ? (
              <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">
                {t.studioNoEntries}
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <tbody className="divide-y divide-ice-deep/10 dark:divide-white/10">
                    {earnings.entries.slice(0, 15).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 pr-3 font-semibold text-ink/85 dark:text-white/85">
                          {kindLabel(t, entry.kind)}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-ink/55 dark:text-white/55">
                          {formatDate(entry.createdAt, lang)}
                        </td>
                        <td
                          className={`whitespace-nowrap py-2.5 text-right font-display font-bold ${
                            entry.amount >= 0
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-red-700 dark:text-red-300"
                          }`}
                        >
                          {entry.amount >= 0 ? "+" : "−"}
                          {formatCount(Math.abs(entry.amount), lang)} {t.coins}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </StudioSection>

      <div className="mt-6">
        <FanficOffersInbox />
      </div>
    </div>
  );
}
