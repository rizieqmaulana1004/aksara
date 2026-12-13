"use client";

// Chapter version history panel (props-driven, no API calls):
// date / source / word-count diff vs the current text, preview and
// restore (restore is two-step inline confirm, never one-click).

import { useState } from "react";
import { formatCount, relativeTime, useI18n } from "@/lib/i18n";
import { formatDate } from "./StudioUi";
import { StudioEmptyState, useStudio2Text } from "./StudioEmptyState";

export type ChapterVersionSource =
  | "autosave"
  | "manual"
  | "publish"
  | "restore"
  | "import"
  | "editor"
  | (string & {});

export interface ChapterVersion {
  id: string;
  createdAt: string;
  source: ChapterVersionSource;
  wordCount: number;
  /** Chapter title at that version, if it differed / is known. */
  title?: string;
  /** Free-form label from the parent, shown instead of the source. */
  label?: string;
  isCurrent?: boolean;
}

export interface VersionHistoryPanelProps {
  versions: ChapterVersion[];
  /** Word count of the live text; diffs are version - current. */
  currentWordCount: number;
  currentVersionId?: string;
  onRestore: (version: ChapterVersion) => void | Promise<void>;
  onPreview?: (version: ChapterVersion) => void;
  onClose?: () => void;
  /** Id currently being restored (disables its buttons). */
  restoringId?: string | null;
}

const SOURCE_FALLBACK: Record<string, [string, string]> = {
  autosave: ["Simpan otomatis", "Autosave"],
  manual: ["Simpan manual", "Manual save"],
  publish: ["Saat diterbitkan", "On publish"],
  restore: ["Hasil pemulihan", "Restored"],
  import: ["Impor naskah", "Manuscript import"],
  editor: ["Edit editor", "Editor edit"],
};

export function VersionHistoryPanel({
  versions,
  currentWordCount,
  currentVersionId,
  onRestore,
  onPreview,
  onClose,
  restoringId,
}: VersionHistoryPanelProps) {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const sorted = [...versions].sort(
    (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt),
  );

  async function handleRestore(version: ChapterVersion) {
    setBusyId(version.id);
    setError(null);
    try {
      await onRestore(version);
      setConfirmId(null);
    } catch {
      setError(
        s2(
          "versionRestoreError",
          "Gagal memulihkan versi ini. Coba lagi.",
          "Could not restore this version. Try again.",
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      className="aks-card p-5 sm:p-6"
      aria-label={s2("versionHistoryTitle", "Riwayat Versi", "Version History")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
            {s2("versionHistoryTitle", "Riwayat Versi", "Version History")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {s2(
              "versionHistoryHint",
              "Selisih kata dihitung terhadap teks saat ini ({count} kata). Memulihkan versi tidak menghapus versi lain.",
              "Word differences are measured against the current text ({count} words). Restoring never deletes other versions.",
              { count: formatCount(currentWordCount, lang) },
            )}
          </p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="aks-btn-secondary !min-h-[44px] !px-4">
            {t.close}
          </button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200"
        >
          {error}
        </p>
      )}

      {sorted.length === 0 ? (
        <div className="mt-4">
          <StudioEmptyState
            compact
            variant="bookshelf"
            title={s2(
              "versionHistoryEmpty",
              "Belum ada versi tersimpan",
              "No saved versions yet",
            )}
            hint={s2(
              "versionHistoryEmptyHint",
              "Versi akan muncul di sini setiap bab disimpan atau diterbitkan.",
              "Versions will appear here whenever the chapter is saved or published.",
            )}
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-ice-deep/10 dark:divide-white/10">
          {sorted.map((version) => {
            const isCurrent =
              version.isCurrent || version.id === currentVersionId;
            const diff = version.wordCount - currentWordCount;
            const sourceFallback = SOURCE_FALLBACK[version.source];
            const sourceLabel =
              version.label ??
              (sourceFallback
                ? lang === "id"
                  ? sourceFallback[0]
                  : sourceFallback[1]
                : version.source);
            const busy = busyId === version.id || restoringId === version.id;
            const confirming = confirmId === version.id;
            return (
              <li
                key={version.id}
                className={`py-3.5 ${
                  previewId === version.id
                    ? "-mx-3 rounded-2xl bg-ice-soft/70 px-3 dark:bg-ice/10"
                    : ""
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      isCurrent ? "bg-ice" : "bg-ice-deep/30 dark:bg-white/25"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-navy dark:text-white">
                      {formatDate(version.createdAt, lang)}
                      <span className="font-semibold text-ink/55 dark:text-white/55">
                        {" "}
                        · {relativeTime(version.createdAt, lang)}
                      </span>
                      {isCurrent && (
                        <span className="ml-2 rounded-full bg-ice px-2 py-0.5 align-middle text-[11px] font-extrabold uppercase tracking-wide text-navy-deeper">
                          {s2("versionCurrent", "Saat ini", "Current")}
                        </span>
                      )}
                    </p>
                    <p className="truncate text-sm font-semibold text-ink/60 dark:text-white/60">
                      {[
                        sourceLabel,
                        version.title,
                        `${formatCount(version.wordCount, lang)} ${t.words}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                      diff > 0
                        ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                        : diff < 0
                          ? "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300"
                          : "bg-ice-soft/60 text-ink/55 dark:bg-white/10 dark:text-white/55"
                    }`}
                    aria-label={s2(
                      "versionDiffLabel",
                      "Selisih {diff} kata dari teks saat ini",
                      "{diff} words versus the current text",
                      { diff: diff > 0 ? `+${diff}` : String(diff) },
                    )}
                  >
                    {diff > 0 ? `+${formatCount(diff, lang)}` : formatCount(diff, lang)}{" "}
                    {t.words}
                  </span>
                  <div className="flex shrink-0 gap-2">
                    {onPreview && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setPreviewId(version.id);
                          onPreview(version);
                        }}
                        className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                      >
                        {t.wrPreview}
                      </button>
                    )}
                    {!isCurrent && !confirming && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmId(version.id)}
                        className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                      >
                        {s2("versionRestore", "Pulihkan", "Restore")}
                      </button>
                    )}
                  </div>
                </div>
                {confirming && (
                  <div className="mt-3 rounded-2xl border border-ice bg-ice-soft/70 px-4 py-3 dark:bg-ice/10">
                    <p className="text-sm font-semibold leading-relaxed text-navy dark:text-white">
                      {s2(
                        "versionRestoreConfirm",
                        "Pulihkan versi {date}? Teks saat ini akan diganti — versi yang sekarang tetap tersimpan di riwayat.",
                        "Restore the {date} version? The current text will be replaced — it stays saved in history.",
                        { date: formatDate(version.createdAt, lang) },
                      )}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestore(version)}
                        className="aks-btn-primary !min-h-[44px] !px-4 !py-1.5 text-sm"
                      >
                        {busy
                          ? s2("versionRestoring", "Memulihkan…", "Restoring…")
                          : s2("versionRestoreYes", "Ya, Pulihkan", "Yes, Restore")}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmId(null)}
                        className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                      >
                        {t.studioCancel}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
