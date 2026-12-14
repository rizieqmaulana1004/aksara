"use client";

// Translator workbench: source chapter beside the target draft,
// server autosave, live word counts, deliver from the same draft.
// Rejected chapters reopen with their text (draft endpoint falls
// back to the quarantined delivered chapter).

import { useCallback, useEffect, useRef, useState } from "react";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  deleteTermbaseEntry,
  deliverChapter,
  fetchTermbase,
  fetchTranslationDraft,
  fetchTranslationSource,
  saveTermbaseEntry,
  saveTranslationDraft,
  type TermbaseEntry,
  type TranslationSource,
} from "@/lib/marketplace";
import { inputClass, labelClass, primaryButtonClass } from "./MarketplaceUi";

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function TranslatorWorkbench({
  contractId,
  novelSlug,
  onDelivered,
}: {
  contractId: string;
  novelSlug: string;
  onDelivered: () => void;
}) {
  const { t, lang } = useI18n();
  const [chapterNumber, setChapterNumber] = useState("");
  const [loadedNumber, setLoadedNumber] = useState<number | null>(null);
  const [source, setSource] = useState<TranslationSource | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [terms, setTerms] = useState<TermbaseEntry[]>([]);
  const [newSource, setNewSource] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const saveTimer = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  const loadTerms = useCallback(async () => {
    try {
      setTerms(await fetchTermbase(novelSlug));
    } catch {
      // Termbase is optional tooling; workbench works without it.
    }
  }, [novelSlug]);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  const load = useCallback(async () => {
    const number = Number(chapterNumber);
    if (!Number.isInteger(number) || number < 1) return;
    setError(null);
    try {
      const [src, draft] = await Promise.all([
        fetchTranslationSource(contractId, number),
        fetchTranslationDraft(contractId, number),
      ]);
      setSource(src);
      setTitle(draft.title);
      setBody(draft.body);
      setLoadedNumber(number);
      setSaveState("idle");
      dirtyRef.current = false;
    } catch {
      setSource(null);
      setLoadedNumber(null);
      setError(t.wbSourceMissing);
    }
  }, [chapterNumber, contractId, t.wbSourceMissing]);

  // Debounced server autosave once a chapter is loaded.
  useEffect(() => {
    if (loadedNumber === null || !dirtyRef.current) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setSaveState("saving");
    saveTimer.current = window.setTimeout(() => {
      saveTranslationDraft(contractId, loadedNumber, title, body)
        .then(() => setSaveState("saved"))
        .catch(() => setSaveState("idle"));
    }, 1200);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [title, body, loadedNumber, contractId]);

  async function onDeliver() {
    if (loadedNumber === null || !title.trim() || !body.trim()) return;
    setDelivering(true);
    setError(null);
    try {
      await saveTranslationDraft(contractId, loadedNumber, title, body);
      await deliverChapter(contractId, {
        chapterNumber: loadedNumber,
        title,
        body,
      });
      onDelivered();
    } catch {
      setError(t.ctErrDeliver);
    } finally {
      setDelivering(false);
    }
  }

  return (
    <section className="mt-6 aks-card p-6 sm:p-7">
      <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
        {t.ctDeliverTitle}
      </h2>
      <p className="mt-1 text-sm text-ink/60 dark:text-white/60">{t.wbHint}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="wb-number" className={labelClass}>
            {t.ctChapterNumber}
          </label>
          <input
            id="wb-number"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={chapterNumber}
            onChange={(e) => setChapterNumber(e.target.value)}
            className={`${inputClass} w-32`}
          />
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-[48px] items-center rounded-full bg-ice-soft px-5 font-bold text-ice-deep transition hover:bg-ice-soft/70 dark:bg-white/10 dark:text-ice-bright"
        >
          {t.wbLoadChapter}
        </button>
        {loadedNumber !== null && (
          <p className="text-sm font-semibold text-ink/55 dark:text-white/55" role="status">
            {saveState === "saving"
              ? t.wbAutosaving
              : saveState === "saved"
                ? t.wbAutosaved
                : ""}
          </p>
        )}
      </div>
      {error && (
        <p className="mt-3 text-sm font-bold text-red-700 dark:text-red-300" role="alert">
          {error}
        </p>
      )}

      {source && loadedNumber !== null && (
        <>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {`${t.wbSourceTitle} · ${formatCount(source.wordCount, lang)} ${t.wbWords}`}
              </h3>
              <p className="mt-2 font-display text-lg font-bold text-navy dark:text-white">
                {source.title}
              </p>
              <div className="mt-2 max-h-[520px] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ice-soft/60 p-4 font-serif text-[15px] leading-relaxed text-ink/85 dark:bg-white/5 dark:text-white/85">
                {source.body}
              </div>
            </div>
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {`${t.wbTargetTitle} · ${formatCount(countWords(body), lang)} ${t.wbWords}`}
              </h3>
              <label htmlFor="wb-title" className={`${labelClass} mt-2`}>
                {t.ctChapterTitle}
              </label>
              <input
                id="wb-title"
                value={title}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setTitle(e.target.value);
                }}
                className={inputClass}
              />
              <label htmlFor="wb-body" className={`${labelClass} mt-3`}>
                {t.ctChapterBody}
              </label>
              <textarea
                id="wb-body"
                value={body}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setBody(e.target.value);
                }}
                rows={18}
                className={`${inputClass} font-serif leading-relaxed`}
              />
            </div>
          </div>
          <button
            type="button"
            disabled={delivering || !title.trim() || !body.trim()}
            onClick={() => void onDeliver()}
            className={`${primaryButtonClass} mt-5`}
          >
            {delivering ? t.submitting : t.ctDeliver}
          </button>
        </>
      )}

      <div className="mt-6 border-t border-ice-deep/10 pt-5 dark:border-white/10">
        <h3 className="font-display text-lg font-bold text-navy dark:text-white">
          {t.tbTitle}
        </h3>
        {source &&
          (() => {
            const sourceLower = source.body.toLowerCase();
            const bodyLower = body.toLowerCase();
            const missing = terms.filter(
              (term) =>
                sourceLower.includes(term.sourceTerm.toLowerCase()) &&
                !bodyLower.includes(term.targetTerm.toLowerCase()),
            );
            return missing.length > 0 ? (
              <p
                className="mt-2 rounded-xl bg-ice-soft px-3 py-2 text-sm font-bold text-ice-deep dark:bg-white/5 dark:text-ice-bright"
                role="status"
              >
                {`${t.tbQaWarning}: ${missing
                  .map((term) => `${term.sourceTerm} → ${term.targetTerm}`)
                  .join(", ")}`}
              </p>
            ) : null;
          })()}
        {terms.length === 0 ? (
          <p className="mt-2 text-sm text-ink/60 dark:text-white/60">{t.tbEmpty}</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {terms.map((term) => (
              <li
                key={term.id}
                className="inline-flex items-center gap-2 rounded-full bg-ice-soft px-3 py-1.5 text-sm font-semibold text-ice-deep dark:bg-white/5 dark:text-ice-bright"
              >
                {`${term.sourceTerm} → ${term.targetTerm}`}
                <button
                  type="button"
                  aria-label={`${t.tbTitle}: ${term.sourceTerm}`}
                  onClick={async () => {
                    await deleteTermbaseEntry(novelSlug, term.id);
                    await loadTerms();
                  }}
                  className="font-extrabold"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input
            value={newSource}
            onChange={(e) => setNewSource(e.target.value)}
            placeholder={t.tbSource}
            aria-label={t.tbSource}
            className={inputClass}
          />
          <input
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value)}
            placeholder={t.tbTarget}
            aria-label={t.tbTarget}
            className={inputClass}
          />
          <button
            type="button"
            disabled={!newSource.trim() || !newTarget.trim()}
            onClick={async () => {
              await saveTermbaseEntry(
                novelSlug,
                newSource.trim(),
                newTarget.trim(),
              );
              setNewSource("");
              setNewTarget("");
              await loadTerms();
            }}
            className={primaryButtonClass}
          >
            {t.tbAdd}
          </button>
        </div>
      </div>
    </section>
  );
}
