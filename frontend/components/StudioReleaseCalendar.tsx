"use client";

// Release calendar across all the author's novels: scheduled +
// recently published chapters grouped by day, same-novel same-day
// collision warning, and scheduled-stockpile runway per novel.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchReleaseCalendar,
  type ReleaseCalendarEntry,
  type ReleaseStockpile,
} from "@/lib/api";
import { formatCount, useI18n } from "@/lib/i18n";
import { ErrorBox } from "./MarketplaceUi";
import { StudioSection } from "./StudioUi";

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function StudioReleaseCalendar({ sectionClassName, hideTitleOnMobile }: { sectionClassName?: string; hideTitleOnMobile?: boolean } = {}) {
  const { t, lang } = useI18n();
  const [entries, setEntries] = useState<ReleaseCalendarEntry[] | null>(null);
  const [stockpile, setStockpile] = useState<ReleaseStockpile[]>([]);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const data = await fetchReleaseCalendar();
      setEntries(data.entries);
      setStockpile(data.stockpile);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const byDay = new Map<string, ReleaseCalendarEntry[]>();
    for (const entry of entries ?? []) {
      const key = dayKey(new Date(entry.releaseAt));
      byDay.set(key, [...(byDay.get(key) ?? []), entry]);
    }
    return [...byDay.entries()].sort(
      (a, b) =>
        new Date(a[1][0].releaseAt).getTime() -
        new Date(b[1][0].releaseAt).getTime(),
    );
  }, [entries]);

  const collisions = useMemo(() => {
    const seen = new Set<string>();
    const flagged = new Set<string>();
    for (const entry of entries ?? []) {
      if (entry.status !== "scheduled") continue;
      const key = `${entry.novelSlug}:${dayKey(new Date(entry.releaseAt))}`;
      if (seen.has(key)) flagged.add(key);
      seen.add(key);
    }
    return flagged;
  }, [entries]);

  if (error && !entries) {
    return (
      <StudioSection title={t.studioCalendarTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
        <ErrorBox message={t.mpLoadError} onRetry={() => void load()} />
      </StudioSection>
    );
  }
  if (!entries) {
    return (
      <StudioSection title={t.studioCalendarTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
        <p role="status" className="text-sm font-bold text-ink/60 dark:text-white/60">
          {t.mpLoading}
        </p>
        <div className="aks-skeleton mt-3 h-32 rounded-lg" aria-hidden="true" />
      </StudioSection>
    );
  }

  const todayKey = dayKey(new Date());
  const tomorrowKey = dayKey(new Date(Date.now() + 86_400_000));
  const dayLabel = (key: string, first: ReleaseCalendarEntry): string => {
    if (key === todayKey) return t.studioCalendarToday;
    if (key === tomorrowKey) return t.studioCalendarTomorrow;
    return new Date(first.releaseAt).toLocaleDateString(
      lang === "en" ? "en-US" : "id-ID",
      { weekday: "short", day: "numeric", month: "short" },
    );
  };

  const totalScheduled = stockpile.reduce(
    (sum, row) => sum + row.scheduledCount,
    0,
  );

  return (
    <StudioSection title={t.studioCalendarTitle} className={sectionClassName} hideTitleOnMobile={hideTitleOnMobile}>
      <p className="max-w-xl text-sm text-ink/60 dark:text-white/60">
        {t.studioCalendarHint}
      </p>
      {error && entries && (
        <p role="alert" className="mt-3 text-sm font-bold text-danger dark:text-danger-bright">
          {t.mpLoadError}{" "}
          <button type="button" onClick={() => void load()} className="underline underline-offset-4">
            {t.retry}
          </button>
        </p>
      )}

      {totalScheduled === 0 ? (
        <p className="mt-4 border-y border-ice-deep/10 px-1 py-3 text-sm font-semibold text-ink/70 dark:border-white/10 dark:text-white/70">
          {t.studioCalendarStockpileEmpty}
        </p>
      ) : (
        <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
          {stockpile
            .filter((row) => row.scheduledCount > 0)
            .map((row) => (
              <li
                key={row.novelSlug}
                className="border-l-2 border-ice-deep/50 pl-3 text-sm font-bold text-ice-deep dark:border-ice-bright/50 dark:text-ice-bright"
              >
                {`${row.novelTitle}: ${formatCount(row.scheduledCount, lang)} ${t.studioCalendarScheduled.toLowerCase()}${
                  row.lastScheduledAt
                    ? ` ${t.studioCalendarUntil} ${new Date(row.lastScheduledAt).toLocaleDateString(lang === "en" ? "en-US" : "id-ID", { day: "numeric", month: "short" })}`
                    : ""
                }${row.draftCount > 0 ? ` · ${formatCount(row.draftCount, lang)} ${t.studioCalendarDrafts}` : ""}`}
              </li>
            ))}
        </ul>
      )}

      {groups.length === 0 ? (
        totalScheduled === 0 ? null : (
          <p className="mt-4 text-sm text-ink/60 dark:text-white/60">
            {t.studioCalendarEmpty}
          </p>
        )
      ) : (
        <div className="mt-5 space-y-5">
          {groups.map(([key, dayEntries]) => (
            <div key={key}>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {dayLabel(key, dayEntries[0])}
              </h3>
              <ul className="mt-1 divide-y divide-ice-deep/10 border-y border-ice-deep/10 dark:divide-white/5 dark:border-white/10">
                {dayEntries.map((entry) => {
                  const collision = collisions.has(
                    `${entry.novelSlug}:${key}`,
                  );
                  return (
                    <li
                      key={`${entry.novelSlug}-${entry.chapterNumber}`}
                      className="flex min-h-[48px] flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                    >
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                          entry.status === "scheduled"
                            ? "bg-ice-deep text-white dark:bg-ice-bright dark:text-graphite"
                            : "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-ice-bright"
                        }`}
                      >
                        {entry.status === "scheduled"
                          ? t.studioCalendarScheduled
                          : t.studioCalendarPublished}
                      </span>
                      <Link
                        href={`/studio/write/${entry.novelSlug}/${entry.chapterNumber}`}
                        className="font-bold text-navy underline-offset-4 hover:underline dark:text-white"
                      >
                        {`${entry.novelTitle} · ${t.chapter} ${entry.chapterNumber}`}
                      </Link>
                      <span className="min-w-0 flex-1 truncate text-ink/60 dark:text-white/60">
                        {entry.chapterTitle}
                      </span>
                      <span className="tabular-nums text-ink/50 dark:text-white/50">
                        {new Date(entry.releaseAt).toLocaleTimeString(
                          lang === "en" ? "en-US" : "id-ID",
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </span>
                      {collision && (
                        <span className="w-full text-xs font-bold text-ice-deep dark:text-ice-bright">
                          {t.studioCalendarCollision}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </StudioSection>
  );
}
