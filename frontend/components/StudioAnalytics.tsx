"use client";

// Author analytics: real aggregates only (unique readers, unlocks,
// writer revenue share, comments, likes, saves) from
// GET /author/analytics. Flat ice-blue editorial layout, one primary
// number row, a daily bar series, per-novel table, and a per-chapter
// funnel with drop-off so the author sees where readers stop.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchAuthorAnalytics,
  type AuthorAnalytics,
} from "@/lib/api";
import { formatCount, formatDecimal, useI18n } from "@/lib/i18n";
import { ErrorBox } from "./MarketplaceUi";
import { StudioSection } from "./StudioUi";

type Days = 7 | 30 | 90;

export function StudioAnalytics({ sectionClassName, hideTitleOnMobile }: { sectionClassName?: string; hideTitleOnMobile?: boolean } = {}) {
  const { t, lang } = useI18n();
  const [days, setDays] = useState<Days>(30);
  const [slug, setSlug] = useState<string>("");
  const [data, setData] = useState<AuthorAnalytics | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await fetchAuthorAnalytics(days, slug || undefined);
      setData(next);
      setError(false);
      if (!slug && next.novels.length > 0) {
        // Focus the busiest novel's funnel by default.
        const busiest = [...next.novels].sort(
          (a, b) => b.unlocks - a.unlocks || b.readers - a.readers,
        )[0];
        if (busiest && busiest.publishedChapters > 0) setSlug(busiest.slug);
      }
    } catch {
      setError(true);
    }
  }, [days, slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxDaily = useMemo(
    () =>
      Math.max(
        1,
        ...(data?.daily.map((d) => d.newReaders + d.unlocks) ?? [1]),
      ),
    [data],
  );
  const maxDailyViews = useMemo(
    () => Math.max(1, ...(data?.daily.map((d) => d.views) ?? [1])),
    [data],
  );
  const hasDailyViews = (data?.daily ?? []).some(
    (d) => d.views > 0 || d.paywallHits > 0,
  );

  if (error && !data) {
    return (
      <StudioSection title={t.studioAnalyticsTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
        <ErrorBox message={t.mpLoadError} onRetry={() => void load()} />
      </StudioSection>
    );
  }
  if (!data) {
    return (
      <StudioSection title={t.studioAnalyticsTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
        <p role="status" className="text-sm font-bold text-ink/60 dark:text-white/60">
          {t.mpLoading}
        </p>
        <div className="aks-skeleton mt-3 h-40 rounded-lg" aria-hidden="true" />
      </StudioSection>
    );
  }

  // Paywall conversion: unlocks per paywall hit in the window.
  // Honest dash when nobody hit the paywall yet — never a fake 0%.
  const conversion =
    data.window.paywallHits > 0
      ? `${formatDecimal(
          Math.min(100, (data.window.unlocks / data.window.paywallHits) * 100),
          lang,
        )}%`
      : "—";
  const stats: { label: string; value: string }[] = [
    { label: t.studioAnalyticsNewReaders, value: formatCount(data.window.newReaders, lang) },
    { label: t.studioAnalyticsUnlocks, value: formatCount(data.window.unlocks, lang) },
    { label: t.studioAnalyticsEarnings, value: formatCount(data.window.earningsCoins, lang) },
    { label: t.studioAnalyticsViews, value: formatCount(data.window.views, lang) },
    { label: t.studioAnalyticsPaywallHits, value: formatCount(data.window.paywallHits, lang) },
    { label: t.studioAnalyticsConversion, value: conversion },
    { label: t.studioAnalyticsComments, value: formatCount(data.window.comments, lang) },
    { label: t.studioAnalyticsLikes, value: formatCount(data.window.likes, lang) },
    { label: t.studioAnalyticsSaves, value: formatCount(data.window.saves, lang) },
  ];
  const empty =
    data.allTime.readers === 0 &&
    data.allTime.unlocks === 0 &&
    data.window.comments === 0 &&
    data.window.views === 0 &&
    data.window.paywallHits === 0;

  return (
    <StudioSection title={t.studioAnalyticsTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink/60 dark:text-white/60">
          {t.studioAnalyticsHint}
        </p>
        <div
          className="flex overflow-hidden rounded-full border border-ice-deep/20 dark:border-white/15"
          role="group"
          aria-label={t.studioAnalyticsTitle}
        >
          {([7, 30, 90] as Days[]).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`min-h-[44px] px-4 text-sm font-bold transition ${
                days === option
                  ? "bg-ice-deep text-white dark:bg-ice-bright dark:text-graphite"
                  : "text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
              }`}
            >
              {option === 7
                ? t.studioAnalyticsDays7
                : option === 30
                  ? t.studioAnalyticsDays30
                  : t.studioAnalyticsDays90}
            </button>
          ))}
        </div>
      </div>

      {error && data && (
        <p role="alert" className="mt-3 text-sm font-bold text-danger dark:text-danger-bright">
          {t.mpLoadError}{" "}
          <button type="button" onClick={() => void load()} className="underline underline-offset-4">
            {t.retry}
          </button>
        </p>
      )}

      {empty ? (
        <p className="mt-4 border-y border-ice-deep/10 px-1 py-3 text-sm font-semibold text-ink/70 dark:border-white/10 dark:text-white/70">
          {t.studioAnalyticsEmpty}
        </p>
      ) : (
        <>
          {/* Editorial number row: inline definition list, no card grid */}
          <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4 border-y border-ice-deep/10 py-4 dark:border-white/10">
            {stats.map((stat) => (
              <div key={stat.label}>
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
                  {stat.label}
                </dt>
                <dd className="mt-0.5 font-display text-[22px] font-extrabold tabular-nums text-navy dark:text-white">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          <div
            className="mt-5 flex h-28 items-end gap-1"
            role="img"
            aria-label={`${t.studioAnalyticsNewReaders} + ${t.studioAnalyticsUnlocks}`}
          >
            {data.daily.map((day) => {
              const total = day.newReaders + day.unlocks;
              return (
                <div
                  key={day.date}
                  className="group relative flex-1"
                  title={`${day.date}: ${day.newReaders} ${t.studioAnalyticsNewReaders}, ${day.unlocks} ${t.studioAnalyticsUnlocks}, ${day.earningsCoins} ${t.coins}`}
                >
                  <div
                    className="w-full rounded-t bg-ice-deep/80 transition group-hover:bg-ice-deep dark:bg-ice-bright/70 dark:group-hover:bg-ice-bright"
                    style={{
                      height: `${Math.max(3, (total / maxDaily) * 100)}%`,
                      minHeight: total > 0 ? 6 : 3,
                    }}
                  />
                </div>
              );
            })}
          </div>

          {hasDailyViews && (
            <>
              <div
                className="mt-5 flex h-20 items-end gap-1"
                role="img"
                aria-label={`${t.studioAnalyticsViews} + ${t.studioAnalyticsPaywallHits}`}
              >
                {data.daily.map((day) => (
                  <div
                    key={day.date}
                    className="group relative flex-1"
                    title={`${day.date}: ${day.views} ${t.studioAnalyticsViews}, ${day.paywallHits} ${t.studioAnalyticsPaywallHits}`}
                  >
                    <div
                      className="w-full rounded-t bg-ice-soft ring-1 ring-inset ring-ice-deep/25 transition group-hover:bg-ice/30 dark:bg-white/10 dark:ring-white/20"
                      style={{
                        height: `${Math.max(3, (day.views / maxDailyViews) * 100)}%`,
                        minHeight: day.views > 0 ? 6 : 3,
                      }}
                    />
                    {day.paywallHits > 0 && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 rounded-t bg-ice-deep dark:bg-ice-bright"
                        style={{
                          height: `${Math.max(6, (day.paywallHits / maxDailyViews) * 100)}%`,
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 flex flex-wrap gap-x-4 text-xs font-semibold text-ink/60 dark:text-white/60">
                <span>
                  <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px] bg-ice-soft ring-1 ring-ice-deep/25 dark:bg-white/10 dark:ring-white/20" />
                  {t.studioAnalyticsViews}
                </span>
                <span>
                  <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px] bg-ice-deep dark:bg-ice-bright" />
                  {t.studioAnalyticsPaywallHits}
                </span>
              </p>
            </>
          )}

          <p className="mt-3 text-sm text-ink/60 dark:text-white/60">
            {`${t.studioAnalyticsAllTime}: ${formatCount(data.allTime.readers, lang)} ${t.studioAnalyticsNewReaders.toLowerCase()} · ${formatCount(data.allTime.unlocks, lang)} ${t.studioAnalyticsUnlocks.toLowerCase()} · ${formatCount(data.allTime.earningsCoins, lang)} ${t.coins}`}
            {data.allTime.heldCoins > 0
              ? ` · ${t.studioAnalyticsHeld}: ${formatCount(data.allTime.heldCoins, lang)} ${t.coins}`
              : ""}
          </p>

          {data.novels.length > 0 && (
            <div className="mt-6 overflow-x-auto">
              <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
                {t.studioAnalyticsPerNovel}
              </h3>
              <table className="mt-2 w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-ice-deep/15 text-[11px] uppercase tracking-[0.12em] text-ink/50 dark:border-white/10 dark:text-white/50">
                    <th className="py-2 pr-3 font-bold">{t.studioNovelsTitle}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsNewReaders}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsUnlocks}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsEarnings}</th>
                    <th className="py-2 text-right font-bold">{t.studioAnalyticsComments}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.novels.map((novel) => (
                    <tr
                      key={novel.slug}
                      className={`border-b border-ice-deep/10 dark:border-white/5 ${
                        slug === novel.slug ? "bg-ice-soft/70 dark:bg-white/5" : ""
                      }`}
                    >
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => setSlug(novel.slug)}
                          className="font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
                          aria-pressed={slug === novel.slug}
                        >
                          {novel.title}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatCount(novel.readers, lang)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatCount(novel.unlocks, lang)}</td>
                      <td className="py-2.5 pr-3 text-right font-bold tabular-nums">{formatCount(novel.earningsCoins, lang)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatCount(novel.comments, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.chapters.length > 0 && (
            <div className="mt-6 overflow-x-auto">
              <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
                {t.studioAnalyticsPerChapter}
              </h3>
              <table className="mt-2 w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-ice-deep/15 text-[11px] uppercase tracking-[0.12em] text-ink/50 dark:border-white/10 dark:text-white/50">
                    <th className="py-2 pr-3 font-bold">{t.chapter}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsReached}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsFinished}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsDropOff}</th>
                    <th className="py-2 pr-3 text-right font-bold">{t.studioAnalyticsUnlocks}</th>
                    <th className="py-2 text-right font-bold">{t.studioAnalyticsEarnings}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.chapters.map((chapter, index) => {
                    const next = data.chapters[index + 1];
                    const drop =
                      next && chapter.readersReached > 0
                        ? Math.max(
                            0,
                            Math.round(
                              (1 - next.readersReached / chapter.readersReached) *
                                100,
                            ),
                          )
                        : null;
                    return (
                      <tr
                        key={chapter.number}
                        className="border-b border-ice-deep/10 dark:border-white/5"
                      >
                        <td className="max-w-[260px] truncate py-2.5 pr-3 font-semibold">
                          {`${chapter.number}. ${chapter.title} · ${
                            chapter.isLocked
                              ? `${t.studioAnalyticsLocked} ${chapter.unlockCostCoins} ${t.coins}`
                              : t.studioAnalyticsFree
                          }`}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{formatCount(chapter.readersReached, lang)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{formatCount(chapter.readersFinished, lang)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">
                          {drop === null ? "—" : `${drop}%`}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{formatCount(chapter.unlocks, lang)}</td>
                        <td className="py-2.5 text-right font-bold tabular-nums">{formatCount(chapter.earningsCoins, lang)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </StudioSection>
  );
}
