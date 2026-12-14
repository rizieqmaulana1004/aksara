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
import { formatCount, useI18n } from "@/lib/i18n";
import { StudioSection } from "./StudioUi";

type Days = 7 | 30 | 90;

export function StudioAnalytics() {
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

  if (error && !data) return null;
  if (!data) {
    return (
      <StudioSection title={t.studioAnalyticsTitle}>
        <div className="aks-skeleton h-40 rounded-3xl" aria-hidden="true" />
      </StudioSection>
    );
  }

  const stats: { label: string; value: number }[] = [
    { label: t.studioAnalyticsNewReaders, value: data.window.newReaders },
    { label: t.studioAnalyticsUnlocks, value: data.window.unlocks },
    { label: t.studioAnalyticsEarnings, value: data.window.earningsCoins },
    { label: t.studioAnalyticsComments, value: data.window.comments },
    { label: t.studioAnalyticsLikes, value: data.window.likes },
    { label: t.studioAnalyticsSaves, value: data.window.saves },
    { label: t.studioAnalyticsViews, value: data.window.views },
    { label: t.studioAnalyticsPaywallHits, value: data.window.paywallHits },
  ];
  const empty =
    data.allTime.readers === 0 &&
    data.allTime.unlocks === 0 &&
    data.window.comments === 0;

  return (
    <StudioSection title={t.studioAnalyticsTitle}>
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

      {empty ? (
        <p className="mt-5 rounded-3xl bg-ice-soft px-5 py-4 text-sm font-semibold text-ice-deep dark:bg-white/5 dark:text-ice-bright">
          {t.studioAnalyticsEmpty}
        </p>
      ) : (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-ice-deep/10 ring-1 ring-ice-deep/10 dark:bg-white/10 dark:ring-white/10 sm:grid-cols-3 lg:grid-cols-6">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="bg-white px-4 py-4 dark:bg-graphite-surface"
              >
                <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
                  {stat.label}
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums text-navy dark:text-white">
                  {formatCount(stat.value, lang)}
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
