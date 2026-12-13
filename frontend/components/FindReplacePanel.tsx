"use client";

// Find & replace across chapters (props-driven, no API calls):
// find/replace inputs, case-sensitive + whole-word options, per-chapter
// match preview, and a two-step replace-all confirm.
//
// Preview counts: pass chapter bodies and counts are computed locally,
// or pass matchCount per chapter (parent computed for the current query,
// refreshed via onSearch). Replace itself is always the parent's job.

import { useEffect, useMemo, useRef, useState } from "react";
import { formatCount, useI18n } from "@/lib/i18n";
import { useStudio2Text } from "./StudioEmptyState";

export interface FindReplaceOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface FindReplaceChapter {
  id: string;
  /** e.g. "Bab 12" — parent formats label + number. */
  label?: string;
  title: string;
  /** When present, match count is computed locally from the body. */
  body?: string;
  /** Parent-computed count for the current query (used without body). */
  matchCount?: number;
}

export interface FindReplacePanelProps {
  chapters: FindReplaceChapter[];
  /** Notified (debounced) when query/options change, for parent counts. */
  onSearch?: (query: string, options: FindReplaceOptions) => void;
  onReplaceAll: (
    query: string,
    replacement: string,
    options: FindReplaceOptions,
  ) => void | Promise<void>;
  onClose?: () => void;
  initialQuery?: string;
  initialReplacement?: string;
  busy?: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function countFindMatches(
  body: string,
  query: string,
  options: FindReplaceOptions,
): number {
  if (!query) return 0;
  const pattern = options.wholeWord
    ? `(?<![\\p{L}\\p{N}_])${escapeRegExp(query)}(?![\\p{L}\\p{N}_])`
    : escapeRegExp(query);
  const regex = new RegExp(pattern, options.caseSensitive ? "gu" : "giu");
  return body.match(regex)?.length ?? 0;
}

export function FindReplacePanel({
  chapters,
  onSearch,
  onReplaceAll,
  onClose,
  initialQuery = "",
  initialReplacement = "",
  busy = false,
}: FindReplacePanelProps) {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const [query, setQuery] = useState(initialQuery);
  const [replacement, setReplacement] = useState(initialReplacement);
  const [options, setOptions] = useState<FindReplaceOptions>({
    caseSensitive: false,
    wholeWord: false,
  });
  const [confirming, setConfirming] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstSearch = useRef(true);

  // Debounced parent notification; skip the mount call so a parent that
  // already seeded counts for initialQuery is not asked to redo them.
  useEffect(() => {
    if (firstSearch.current) {
      firstSearch.current = false;
      return;
    }
    setConfirming(false);
    setNotice(null);
    if (!onSearch) return;
    const timer = window.setTimeout(() => onSearch(query, options), 300);
    return () => window.clearTimeout(timer);
  }, [query, options, onSearch]);

  const preview = useMemo(
    () =>
      chapters.map((chapter) => ({
        chapter,
        count:
          chapter.body != null
            ? countFindMatches(chapter.body, query, options)
            : (chapter.matchCount ?? 0),
      })),
    [chapters, query, options],
  );
  const totalMatches = preview.reduce((sum, row) => sum + row.count, 0);
  const affectedChapters = preview.filter((row) => row.count > 0).length;
  const canReplace =
    query.length > 0 && totalMatches > 0 && !busy && !replacing;

  async function handleReplaceAll() {
    setReplacing(true);
    setError(null);
    try {
      await onReplaceAll(query, replacement, options);
      setConfirming(false);
      setNotice(
        s2(
          "findReplaceDone",
          "{count} kemunculan di {chapters} bab sudah diganti.",
          "Replaced {count} occurrences in {chapters} chapters.",
          { count: totalMatches, chapters: affectedChapters },
        ),
      );
    } catch {
      setError(
        s2(
          "findReplaceError",
          "Gagal mengganti. Tidak ada yang berubah — coba lagi.",
          "Replace failed. Nothing was changed — try again.",
        ),
      );
    } finally {
      setReplacing(false);
    }
  }

  const toggleRow =
    "flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 py-2 dark:border-white/10";

  return (
    <section
      className="aks-card p-5 sm:p-6"
      aria-label={s2("findReplaceTitle", "Cari & Ganti", "Find & Replace")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
            {s2("findReplaceTitle", "Cari & Ganti", "Find & Replace")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {s2(
              "findReplaceHint",
              "Berlaku untuk semua bab novel ini. Pratinjau jumlah kemunculan per bab tampil sebelum kamu mengganti.",
              "Applies to every chapter of this novel. Per-chapter match counts are previewed before you replace.",
            )}
          </p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="aks-btn-secondary !min-h-[40px] !px-4">
            {t.close}
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="aks-label" htmlFor="find-replace-query">
            {s2("findLabel", "Cari", "Find")}
          </label>
          <input
            id="find-replace-query"
            className="aks-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={s2(
              "findPlaceholder",
              "Kata atau frasa yang dicari…",
              "Word or phrase to find…",
            )}
            autoComplete="off"
          />
        </div>
        <div>
          <label className="aks-label" htmlFor="find-replace-replacement">
            {s2("replaceLabel", "Ganti dengan", "Replace with")}
          </label>
          <input
            id="find-replace-replacement"
            className="aks-input"
            value={replacement}
            onChange={(e) => {
              setReplacement(e.target.value);
              setConfirming(false);
            }}
            placeholder={s2(
              "replacePlaceholder",
              "Teks pengganti (kosong = hapus)",
              "Replacement text (empty = delete)",
            )}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className={toggleRow}>
          <span className="text-sm font-bold text-navy dark:text-white">
            {s2("findCaseSensitive", "Bedakan huruf besar/kecil", "Match case")}
          </span>
          <input
            type="checkbox"
            checked={options.caseSensitive}
            onChange={(e) =>
              setOptions((o) => ({ ...o, caseSensitive: e.target.checked }))
            }
            className="h-6 w-6 shrink-0 accent-ice-deep"
          />
        </label>
        <label className={toggleRow}>
          <span className="text-sm font-bold text-navy dark:text-white">
            {s2("findWholeWord", "Kata utuh saja", "Whole word only")}
          </span>
          <input
            type="checkbox"
            checked={options.wholeWord}
            onChange={(e) =>
              setOptions((o) => ({ ...o, wholeWord: e.target.checked }))
            }
            className="h-6 w-6 shrink-0 accent-ice-deep"
          />
        </label>
      </div>

      <div className="mt-5" aria-live="polite">
        {query.length === 0 ? (
          <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
            {s2(
              "findEmptyQuery",
              "Ketik kata yang dicari untuk melihat pratinjau per bab.",
              "Type a search term to preview matches per chapter.",
            )}
          </p>
        ) : totalMatches === 0 ? (
          <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
            {s2(
              "findNoMatches",
              "“{query}” tidak ditemukan di bab mana pun.",
              "“{query}” was not found in any chapter.",
              { query },
            )}
          </p>
        ) : (
          <>
            <p className="text-sm font-extrabold text-navy dark:text-white">
              {s2(
                "findMatchSummary",
                "{count} kemunculan di {chapters} bab",
                "{count} occurrences in {chapters} chapters",
                {
                  count: formatCount(totalMatches, lang),
                  chapters: affectedChapters,
                },
              )}
            </p>
            <ul className="mt-2 max-h-64 divide-y divide-ice-deep/10 overflow-y-auto dark:divide-white/10">
              {preview
                .filter((row) => row.count > 0)
                .map(({ chapter, count }) => (
                  <li
                    key={chapter.id}
                    className="flex min-h-[44px] items-center gap-3 py-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink/85 dark:text-white/85">
                      {[chapter.label, chapter.title].filter(Boolean).join(" — ")}
                    </span>
                    <span className="shrink-0 rounded-full bg-ice-soft px-2.5 py-1 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      {formatCount(count, lang)}×
                    </span>
                  </li>
                ))}
            </ul>
          </>
        )}
      </div>

      {notice && (
        <p className="mt-4 rounded-2xl bg-ice-soft px-4 py-3 text-sm font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200"
        >
          {error}
        </p>
      )}

      {confirming ? (
        <div className="mt-5 rounded-2xl border border-ice bg-ice-soft/70 px-4 py-3 dark:bg-ice/10">
          <p className="text-sm font-semibold leading-relaxed text-navy dark:text-white">
            {replacement.length === 0
              ? s2(
                  "findReplaceConfirmDelete",
                  "Hapus semua {count} kemunculan “{query}” di {chapters} bab? Tindakan ini mengubah isi bab.",
                  "Delete all {count} occurrences of “{query}” in {chapters} chapters? This edits chapter content.",
                  { count: totalMatches, query, chapters: affectedChapters },
                )
              : s2(
                  "findReplaceConfirm",
                  "Ganti semua {count} kemunculan “{query}” menjadi “{replacement}” di {chapters} bab?",
                  "Replace all {count} occurrences of “{query}” with “{replacement}” in {chapters} chapters?",
                  {
                    count: totalMatches,
                    query,
                    replacement,
                    chapters: affectedChapters,
                  },
                )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canReplace}
              onClick={() => void handleReplaceAll()}
              className="aks-btn-primary !min-h-[40px] !px-4 !py-1.5 text-sm"
            >
              {replacing
                ? s2("findReplacing", "Mengganti…", "Replacing…")
                : s2("findReplaceYes", "Ya, Ganti Semua", "Yes, Replace All")}
            </button>
            <button
              type="button"
              disabled={replacing}
              onClick={() => setConfirming(false)}
              className="aks-btn-secondary !min-h-[40px] !px-4 !py-1.5 text-sm"
            >
              {t.studioCancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canReplace}
            onClick={() => setConfirming(true)}
            className="aks-btn-primary"
          >
            {s2("findReplaceAll", "Ganti Semua", "Replace All")}
            {totalMatches > 0 && ` (${formatCount(totalMatches, lang)})`}
          </button>
        </div>
      )}
    </section>
  );
}
