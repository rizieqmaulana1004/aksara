"use client";

// Studio dashboard (props-driven, no API calls — parent wires data):
// continue-writing card, today's stats with a daily-target ring,
// recent documents, and quick actions. Empty state uses a Velo still.
// Flat ice blue #38BDF8; white light / graphite dark; Plus Jakarta Sans
// via the existing aks-* classes and font-display.

import { useState, type ReactNode } from "react";
import { formatCount, relativeTime, useI18n, wordReadMeta } from "@/lib/i18n";
import { StudioEmptyState, useStudio2Text } from "./StudioEmptyState";

export interface StudioDashboardContinue {
  novelId?: string;
  novelTitle: string;
  /** e.g. "Bab 12" — parent formats label + number. */
  chapterLabel?: string;
  chapterTitle?: string;
  wordCount?: number;
  updatedAt?: string | null;
  coverUrl?: string | null;
  /** 0-100 progress toward this chapter's word target, if any. */
  progressPercent?: number;
}

export interface StudioDashboardStats {
  wordsToday: number;
  /** 0 / undefined = no daily target; ring shows words today only. */
  dailyTarget?: number;
  streakDays: number;
  totalWords?: number;
  chaptersPublished?: number;
}

export type StudioDashboardDocumentKind =
  | "chapter"
  | "outline"
  | "structure"
  | "notes"
  | "character"
  | "term"
  | (string & {});

export interface StudioDashboardDocument {
  id: string;
  title: string;
  kind?: StudioDashboardDocumentKind;
  novelTitle?: string;
  wordCount?: number;
  updatedAt: string;
  status?: "draft" | "published" | (string & {});
}

export interface StudioDashboardQuickAction {
  id: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface StudioDashboardProps {
  authorName?: string;
  continueWriting?: StudioDashboardContinue | null;
  stats: StudioDashboardStats;
  recentDocuments: StudioDashboardDocument[];
  /** Explicit actions; when omitted, defaults are built from the
   *  onCreateNovel / onImportManuscript / onOpenComments callbacks. */
  quickActions?: StudioDashboardQuickAction[];
  onContinue?: (item: StudioDashboardContinue) => void;
  onOpenDocument?: (doc: StudioDashboardDocument) => void;
  onQuickAction?: (action: StudioDashboardQuickAction) => void;
  onCreateNovel?: () => void;
  onImportManuscript?: () => void;
  onOpenComments?: () => void;
  /** Unread comment count, shown as a badge on the default action. */
  unreadComments?: number;
}

function TargetRing({
  percent,
  centerLabel,
  ariaLabel,
}: {
  percent: number;
  centerLabel: string;
  ariaLabel: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const filled = (clamped / 100) * circumference;
  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className="relative h-[88px] w-[88px] shrink-0"
    >
      <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          strokeWidth="9"
          className="stroke-ice-soft dark:stroke-white/10"
        />
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke="#38BDF8"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference - filled}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-base font-extrabold text-navy dark:text-white">
        {centerLabel}
      </span>
    </div>
  );
}

const KIND_FALLBACK: Record<string, [string, string]> = {
  chapter: ["Bab", "Chapter"],
  outline: ["Outline", "Outline"],
  structure: ["Struktur Konflik", "Conflict Structure"],
  notes: ["Catatan", "Notes"],
  character: ["Tokoh", "Character"],
  term: ["Kata", "Term"],
};

export function StudioDashboard({
  authorName,
  continueWriting,
  stats,
  recentDocuments,
  quickActions,
  onContinue,
  onOpenDocument,
  onQuickAction,
  onCreateNovel,
  onImportManuscript,
  onOpenComments,
  unreadComments = 0,
}: StudioDashboardProps) {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const isEmpty = !continueWriting && recentDocuments.length === 0;
  const target = stats.dailyTarget ?? 0;
  const targetPercent =
    target > 0 ? Math.round((stats.wordsToday / target) * 100) : 0;

  const defaultActions: StudioDashboardQuickAction[] = [];
  if (onCreateNovel)
    defaultActions.push({
      id: "new-novel",
      label: s2("quickNewNovel", "Novel Baru", "New Novel"),
      hint: s2(
        "quickNewNovelHint",
        "Mulai cerita baru dari nol",
        "Start a new story from scratch",
      ),
    });
  if (onImportManuscript)
    defaultActions.push({
      id: "import-manuscript",
      label: s2("quickImport", "Impor Naskah", "Import Manuscript"),
      hint: s2(
        "quickImportHint",
        "Dari file .txt atau .md",
        "From a .txt or .md file",
      ),
    });
  if (onOpenComments)
    defaultActions.push({
      id: "comments",
      label: s2("quickComments", "Komentar Pembaca", "Reader Comments"),
      hint:
        unreadComments > 0
          ? s2(
              "quickCommentsUnread",
              "{count} belum dibaca",
              "{count} unread",
              { count: unreadComments },
            )
          : s2(
              "quickCommentsHint",
              "Balas komentar terbaru",
              "Reply to the latest comments",
            ),
    });
  const actions = quickActions ?? defaultActions;

  function handleQuickAction(action: StudioDashboardQuickAction) {
    setPendingAction(action.id);
    if (onQuickAction) {
      onQuickAction(action);
      return;
    }
    if (action.id === "new-novel") onCreateNovel?.();
    else if (action.id === "import-manuscript") onImportManuscript?.();
    else if (action.id === "comments") onOpenComments?.();
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="aks-kicker">{t.studioTitle}</p>
        <h1 className="mt-1.5 font-display text-[30px] font-extrabold leading-tight tracking-tight text-navy dark:text-white sm:text-[36px]">
          {authorName
            ? s2("dashboardGreeting", "Halo, {name}", "Hello, {name}", {
                name: authorName,
              })
            : s2("dashboardTitle", "Dashboard Penulis", "Author Dashboard")}
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink/70 dark:text-white/70">
          {s2(
            "dashboardSubtitle",
            "Lanjutkan bab terakhirmu, pantau target harian, dan lompat ke dokumen terbaru.",
            "Pick up your last chapter, track your daily target, and jump to recent documents.",
          )}
        </p>
      </header>

      {isEmpty ? (
        <StudioEmptyState
          variant="waving"
          title={s2(
            "dashboardEmptyTitle",
            "Belum ada cerita di sini",
            "No stories here yet",
          )}
          hint={s2(
            "dashboardEmptyHint",
            "Velo sudah siap di rak. Buat novel pertamamu, atau impor naskah yang sudah kamu tulis.",
            "Velo is waiting by the shelf. Create your first novel, or import a manuscript you have already written.",
          )}
          ctaLabel={
            onCreateNovel
              ? s2("dashboardEmptyCta", "Buat Novel Pertama", "Create Your First Novel")
              : undefined
          }
          onCta={onCreateNovel}
          secondaryLabel={
            onImportManuscript
              ? s2("quickImport", "Impor Naskah", "Import Manuscript")
              : undefined
          }
          onSecondary={onImportManuscript}
        />
      ) : (
        continueWriting && (
          <section className="aks-card p-5 sm:p-6" aria-label={s2("continueWriting", "Lanjut Menulis", "Continue Writing")}>
            <p className="aks-kicker">
              {s2("continueWriting", "Lanjut Menulis", "Continue Writing")}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {continueWriting.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={continueWriting.coverUrl}
                  alt=""
                  className="h-24 w-[72px] shrink-0 rounded-xl object-cover shadow-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-24 w-[72px] shrink-0 items-center justify-center rounded-xl bg-ice font-display text-3xl font-extrabold text-navy-deeper"
                >
                  {continueWriting.novelTitle.charAt(0).toUpperCase() || "N"}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <h2 className="break-words font-display text-xl font-extrabold leading-tight text-navy dark:text-white sm:text-2xl">
                  {continueWriting.novelTitle}
                </h2>
                {(continueWriting.chapterLabel || continueWriting.chapterTitle) && (
                  <p className="mt-0.5 break-words text-[15px] font-semibold leading-snug text-ink/75 dark:text-white/75">
                    {[continueWriting.chapterLabel, continueWriting.chapterTitle]
                      .filter(Boolean)
                      .join(" — ")}
                  </p>
                )}
                <p className="mt-1 text-sm font-semibold text-ink/55 dark:text-white/55">
                  {[
                    continueWriting.wordCount != null
                      ? wordReadMeta(continueWriting.wordCount, lang)
                      : null,
                    continueWriting.updatedAt
                      ? relativeTime(continueWriting.updatedAt, lang)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {continueWriting.progressPercent != null && (
                  <div
                    className="mt-3 h-2 w-full max-w-xl overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                    role="progressbar"
                    aria-valuenow={Math.round(
                      Math.max(0, Math.min(100, continueWriting.progressPercent)),
                    )}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={s2("chapterProgress", "Progres bab", "Chapter progress")}
                  >
                    <div
                      className="h-full rounded-full bg-ice"
                      style={{
                        width: `${Math.max(0, Math.min(100, continueWriting.progressPercent))}%`,
                      }}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={pendingAction !== null}
                aria-busy={pendingAction === "continue"}
                onClick={() => {
                  setPendingAction("continue");
                  onContinue?.(continueWriting);
                }}
                className="aks-btn-primary"
              >
                {pendingAction === "continue" && (
                  <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                )}
                {s2("continueWritingCta", "Lanjut Menulis", "Continue Writing")}
              </button>
            </div>
          </section>
        )
      )}

      <div
        className={`grid min-w-0 gap-6 ${
          actions.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_360px]" : ""
        }`}
      >
        <section className="aks-card min-w-0 p-5 sm:p-6">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
            {s2("statsTitle", "Statistik Hari Ini", "Today's Stats")}
          </h2>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <TargetRing
              percent={targetPercent}
              centerLabel={target > 0 ? `${targetPercent}%` : formatCount(stats.wordsToday, lang)}
              ariaLabel={
                target > 0
                  ? s2(
                      "targetRingLabel",
                      "{words} dari {target} kata hari ini ({percent}%)",
                      "{words} of {target} words today ({percent}%)",
                      {
                        words: stats.wordsToday,
                        target,
                        percent: targetPercent,
                      },
                    )
                  : s2(
                      "wordsTodayLabel",
                      "{words} kata hari ini",
                      "{words} words today",
                      { words: stats.wordsToday },
                    )
              }
            />
            <dl
              className={`grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-4 ${
                stats.totalWords != null && stats.chaptersPublished != null
                  ? "sm:grid-cols-4"
                  : stats.totalWords != null || stats.chaptersPublished != null
                    ? "sm:grid-cols-3"
                    : ""
              }`}
            >
              <div>
                <dt className="text-xs font-bold uppercase tracking-wide text-ink/55 dark:text-white/55">
                  {s2("wordsToday", "Kata Hari Ini", "Words Today")}
                </dt>
                <dd className="mt-0.5 font-display text-2xl font-extrabold text-navy dark:text-white">
                  {formatCount(stats.wordsToday, lang)}
                  {target > 0 && (
                    <span className="text-sm font-bold text-ink/50 dark:text-white/50">
                      {" "}
                      / {formatCount(target, lang)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wide text-ink/55 dark:text-white/55">
                  {s2("writingStreak", "Runtutan Menulis", "Writing Streak")}
                </dt>
                <dd className="mt-0.5 font-display text-2xl font-extrabold text-navy dark:text-white">
                  {formatCount(stats.streakDays, lang)}{" "}
                  <span className="text-sm font-bold text-ink/50 dark:text-white/50">
                    {s2("streakDaysUnit", "hari", "days")}
                  </span>
                </dd>
              </div>
              {stats.totalWords != null && (
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-ink/55 dark:text-white/55">
                    {s2("totalWords", "Total Kata", "Total Words")}
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-navy dark:text-white">
                    {formatCount(stats.totalWords, lang)}
                  </dd>
                </div>
              )}
              {stats.chaptersPublished != null && (
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-ink/55 dark:text-white/55">
                    {s2("chaptersPublished", "Bab Terbit", "Chapters Published")}
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-navy dark:text-white">
                    {formatCount(stats.chaptersPublished, lang)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          {target > 0 && targetPercent >= 100 && (
            <p className="mt-4 rounded-xl bg-ice-soft px-4 py-2.5 text-sm font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
              {s2(
                "targetReached",
                "Target harian tercapai. Velo bangga.",
                "Daily target reached. Velo is proud.",
              )}
            </p>
          )}
        </section>

        {actions.length > 0 && (
          <section className="aks-card min-w-0 p-5 sm:p-6">
            <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
              {t.studioQuickTitle}
            </h2>
            <div className="mt-4 grid gap-2">
              {actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  disabled={action.disabled || pendingAction !== null}
                  aria-busy={pendingAction === action.id}
                  onClick={() => handleQuickAction(action)}
                  className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-ice-deep/15 px-4 py-2.5 text-left transition hover:border-ice hover:bg-ice-soft/60 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  {action.icon && (
                    <span aria-hidden="true" className="shrink-0 text-ice-deep dark:text-ice-bright">
                      {action.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-extrabold leading-snug text-navy dark:text-white">
                      {action.label}
                    </span>
                    {action.hint && (
                      <span className="block break-words text-sm font-semibold leading-snug text-ink/55 dark:text-white/55">
                        {action.hint}
                      </span>
                    )}
                  </span>
                  {action.id === "comments" && unreadComments > 0 && (
                    <span className="shrink-0 rounded-full bg-ice px-2 py-0.5 text-xs font-extrabold text-navy-deeper">
                      {unreadComments}
                    </span>
                  )}
                  {pendingAction === action.id ? (
                    <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ice-deep border-t-transparent dark:border-ice-bright dark:border-t-transparent" />
                  ) : (
                    <span aria-hidden="true" className="shrink-0 font-bold text-ice-deep dark:text-ice-bright">
                      →
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {!isEmpty && (
        <section className="aks-card p-5 sm:p-6">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
            {s2("recentDocuments", "Dokumen Terbaru", "Recent Documents")}
          </h2>
          {recentDocuments.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-ice-soft/70 px-4 py-5 text-center text-sm font-semibold text-ink/60 ring-1 ring-ice-deep/10 dark:bg-white/5 dark:text-white/60 dark:ring-white/10">
              {s2(
                "recentDocumentsEmpty",
                "Belum ada dokumen yang baru diubah.",
                "No recently edited documents yet.",
              )}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-ice-deep/10 dark:divide-white/10">
              {recentDocuments.map((doc) => {
                const kindFallback = doc.kind ? KIND_FALLBACK[doc.kind] : undefined;
                return (
                  <li key={doc.id}>
                    <button
                      type="button"
                      disabled={pendingAction !== null}
                      aria-busy={pendingAction === doc.id}
                      onClick={() => {
                        setPendingAction(doc.id);
                        onOpenDocument?.(doc);
                      }}
                      className="flex min-h-[52px] w-full items-center gap-3 py-2.5 text-left transition hover:bg-ice-soft/50 dark:hover:bg-white/5"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[15px] font-bold leading-snug text-navy dark:text-white">
                          {doc.title || t.wrUntitled}
                        </span>
                        <span className="block break-words text-sm font-semibold leading-snug text-ink/55 dark:text-white/55">
                          {[
                            doc.novelTitle,
                            doc.wordCount != null
                              ? wordReadMeta(doc.wordCount, lang)
                              : null,
                            relativeTime(doc.updatedAt, lang),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      {doc.status && (
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${
                            doc.status === "published"
                              ? "bg-ice text-navy-deeper"
                              : "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-white/70"
                          }`}
                        >
                          {doc.status === "published" ? t.studioPublished : t.studioDraft}
                        </span>
                      )}
                      {kindFallback && (
                        <span className="hidden shrink-0 rounded-full border border-ice-deep/20 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-ice-deep dark:border-white/20 dark:text-ice-bright sm:inline-block">
                          {lang === "id" ? kindFallback[0] : kindFallback[1]}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
