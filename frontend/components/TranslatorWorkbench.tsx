"use client";

// Studio translator: editor draf target sekelas studio penulis
// (autosave server + backup lokal, versi draf, cari/ganti, checker
// QA, termbase, generator nama, Tokoh & Kata + dokumen baca-saja,
// hitung kata/progres) PLUS lapisan terjemahan: sumber vs target
// berdampingan (mobile bertumpuk), antrean bab + deadline, alasan
// revisi terstruktur, kirim milestone. Draf tidak pernah bisa
// diterbitkan translator — hanya deliver -> accept penulis yang
// menjadikannya bab (karantina/escrow tetap di server). Sumber hanya
// untuk party kontrak aktif (ditegakkan server).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatCount, useI18n } from "@/lib/i18n";
import { findReplaceLiteral, type QueueMilestone } from "@/lib/editorQueue";
import {
  countWords,
  fetchDraftVersionBody,
  fetchDraftVersions,
  qaTranslation,
  translatorChapterQueue,
  translatorProgress,
  type DraftVersionMeta,
} from "@/lib/translatorWork";
import {
  deleteTermbaseEntry,
  deliverChapter,
  fetchContract,
  fetchTermbase,
  fetchTranslationDraft,
  fetchTranslationSource,
  saveTermbaseEntry,
  saveTranslationDraft,
  type TermbaseEntry,
  type TranslationSource,
} from "@/lib/marketplace";
import {
  fetchBible,
  fetchDocument,
  fetchDocuments,
  type BibleEntry,
  type NovelDocument,
} from "@/lib/studio";
import { generateNames, type GeneratedName } from "@/lib/nameGenerator";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./MarketplaceUi";
import { formatDate } from "./StudioUi";

export interface TranslatorWorkbenchProps {
  contractId: string;
  /** Source novel slug (termbase / bible / documents live there). */
  novelSlug: string;
  onDelivered: () => void;
  chaptersCount?: number;
  milestones?: QueueMilestone[];
  deadlineAt?: string | null;
  revisionsIncluded?: number;
  revisionsUsed?: number;
}

export function TranslatorWorkbench({
  contractId,
  novelSlug,
  onDelivered,
  chaptersCount: chaptersCountProp,
  milestones: milestonesProp,
  deadlineAt: deadlineProp,
  revisionsIncluded: revisionsIncludedProp,
  revisionsUsed: revisionsUsedProp,
}: TranslatorWorkbenchProps) {
  const { t, lang } = useI18n();
  const [chaptersCount, setChaptersCount] = useState(chaptersCountProp ?? 0);
  const [milestones, setMilestones] = useState<QueueMilestone[]>(milestonesProp ?? []);
  const [deadlineAt, setDeadlineAt] = useState<string | null>(deadlineProp ?? null);
  const [revisionsIncluded, setRevisionsIncluded] = useState(revisionsIncludedProp ?? 2);
  const [revisionsUsed, setRevisionsUsed] = useState(revisionsUsedProp ?? 0);
  const [chapterNumber, setChapterNumber] = useState("");
  const [loadedNumber, setLoadedNumber] = useState<number | null>(null);
  const [source, setSource] = useState<TranslationSource | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [terms, setTerms] = useState<TermbaseEntry[]>([]);
  const [newSource, setNewSource] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [notes, setNotes] = useState("");
  const [names, setNames] = useState<GeneratedName[]>([]);
  const [bible, setBible] = useState<BibleEntry[]>([]);
  const [documents, setDocuments] = useState<NovelDocument[]>([]);
  const [openDocument, setOpenDocument] = useState<NovelDocument | null>(null);
  const [versions, setVersions] = useState<DraftVersionMeta[]>([]);
  const saveTimer = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  // Contract queue terms: props from the studio dashboard when
  // embedded there, else fetched (contract detail page).
  useEffect(() => {
    if (milestonesProp !== undefined && chaptersCountProp !== undefined) {
      setMilestones(milestonesProp);
      setChaptersCount(chaptersCountProp);
      setDeadlineAt(deadlineProp ?? null);
      setRevisionsIncluded(revisionsIncludedProp ?? 2);
      setRevisionsUsed(revisionsUsedProp ?? 0);
      return;
    }
    let cancelled = false;
    fetchContract(contractId)
      .then((contract) => {
        if (cancelled) return;
        const extra = contract as typeof contract & {
          deadlineAt?: string | null;
          revisionsIncluded?: number;
          revisionsUsed?: number;
        };
        setChaptersCount(contract.chaptersCount);
        setMilestones(
          contract.milestones.map((m) => ({
            ...m,
            deliveredAt: m.deliveredAt,
            acceptedAt: m.acceptedAt,
            rejectedAt: null,
          })),
        );
        setDeadlineAt(extra.deadlineAt ?? null);
        setRevisionsIncluded(extra.revisionsIncluded ?? 2);
        setRevisionsUsed(
          extra.revisionsUsed ??
            contract.milestones.filter((m) => m.status === "rejected").length,
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contractId, milestonesProp, chaptersCountProp, deadlineProp, revisionsIncludedProp, revisionsUsedProp]);

  const loadTerms = useCallback(async () => {
    try {
      setTerms(await fetchTermbase(novelSlug));
    } catch {
      // Termbase is optional tooling; workbench works without it.
    }
  }, [novelSlug]);

  useEffect(() => {
    void loadTerms();
    fetchBible(novelSlug).then(setBible).catch(() => setBible([]));
    fetchDocuments(novelSlug).then(setDocuments).catch(() => setDocuments([]));
  }, [loadTerms, novelSlug]);

  const loadChapter = useCallback(
    async (number: number) => {
      if (!Number.isInteger(number) || number < 1) return;
      setError(null);
      try {
        const [src, draft] = await Promise.all([
          fetchTranslationSource(contractId, number),
          fetchTranslationDraft(contractId, number),
        ]);
        // Local backup wins only when it is newer unsaved work for
        // this exact chapter (crash/refresh guard, writer-style).
        let nextTitle = draft.title;
        let nextBody = draft.body;
        try {
          const raw = localStorage.getItem(
            `novelovia:translatorDraft:${contractId}:${number}`,
          );
          if (raw) {
            const backup = JSON.parse(raw) as { title: string; body: string };
            if (backup.body && backup.body !== draft.body) {
              nextTitle = backup.title;
              nextBody = backup.body;
            }
          }
          setNotes(
            localStorage.getItem(`novelovia:translatorNotes:${contractId}:${number}`) ?? "",
          );
        } catch {
          // Storage unavailable — server draft is the truth.
        }
        setSource(src);
        setTitle(nextTitle);
        setBody(nextBody);
        setLoadedNumber(number);
        setChapterNumber(String(number));
        setSaveState("idle");
        dirtyRef.current = nextBody !== draft.body;
        fetchDraftVersions(contractId, number).then(setVersions).catch(() => setVersions([]));
      } catch {
        setSource(null);
        setLoadedNumber(null);
        setError(t["tstudio.sourceMissing"]);
      }
    },
    [contractId, t],
  );

  // Debounced server autosave + local backup once a chapter is loaded.
  useEffect(() => {
    if (loadedNumber === null || !dirtyRef.current) return;
    try {
      localStorage.setItem(
        `novelovia:translatorDraft:${contractId}:${loadedNumber}`,
        JSON.stringify({ title, body }),
      );
    } catch {
      // ignore
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setSaveState("saving");
    saveTimer.current = window.setTimeout(() => {
      saveTranslationDraft(contractId, loadedNumber, title, body)
        .then(() => {
          setSaveState("saved");
          dirtyRef.current = false;
          fetchDraftVersions(contractId, loadedNumber)
            .then(setVersions)
            .catch(() => undefined);
        })
        .catch(() => setSaveState("error"));
    }, 1200);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [title, body, loadedNumber, contractId]);

  const queue = useMemo(
    () => translatorChapterQueue(chaptersCount, milestones),
    [chaptersCount, milestones],
  );
  const progress = useMemo(
    () => translatorProgress(chaptersCount, milestones),
    [chaptersCount, milestones],
  );
  const currentMilestone =
    loadedNumber !== null
      ? (milestones.find((m) => m.chapterNumber === loadedNumber) ?? null)
      : null;
  const qa = useMemo(
    () => (source ? qaTranslation(source.body, body, terms) : null),
    [source, body, terms],
  );
  const replacePreview = useMemo(
    () => findReplaceLiteral(body, find, replace),
    [body, find, replace],
  );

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
      try {
        localStorage.removeItem(
          `novelovia:translatorDraft:${contractId}:${loadedNumber}`,
        );
      } catch {
        // ignore
      }
      onDelivered();
    } catch {
      setError(t["tstudio.deliverError"]);
    } finally {
      setDelivering(false);
    }
  }

  function insertAtCursor(text: string) {
    const el = bodyRef.current;
    dirtyRef.current = true;
    if (!el) {
      setBody((prev) => prev + text);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + text + body.slice(end));
  }

  const stateLabel = (state: string): string =>
    state === "revision"
      ? t["tstudio.stateRevision"]
      : state === "delivered"
        ? t["tstudio.stateDelivered"]
        : state === "accepted"
          ? t["tstudio.stateAccepted"]
          : t["tstudio.stateNotStarted"];

  return (
    <section className="mt-6 aks-card p-6 sm:p-7">
      <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
        {t["tstudio.title"]}
      </h2>
      <p className="mt-1 text-sm text-ink/60 dark:text-white/60">{t["tstudio.hint"]}</p>

      {/* Queue + progress + deadline */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-ink/70 dark:text-white/70">
        <span>
          {t["tstudio.progress"]} {progress.accepted}/{progress.total} · {progress.percent}%
        </span>
        {progress.revision > 0 && (
          <span className="font-extrabold text-red-700 dark:text-red-300">
            {progress.revision} {t["tstudio.stateRevision"]}
          </span>
        )}
        <span>
          {t["tstudio.revisions"]} {revisionsUsed}/{revisionsIncluded}
        </span>
        {deadlineAt && (
          <span>
            {t["tstudio.deadline"]} {formatDate(deadlineAt, lang)}
          </span>
        )}
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
        role="progressbar"
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t["tstudio.progress"]}
      >
        <div className="h-full rounded-full bg-ice transition-all" style={{ width: `${progress.percent}%` }} />
      </div>
      {queue.length === 0 ? (
        <p className="mt-3 text-sm text-ink/65 dark:text-white/65">{t["tstudio.queueEmpty"]}</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={t["tstudio.queue"]}>
          {queue.map((row) => (
            <li key={row.number}>
              <button
                type="button"
                onClick={() => void loadChapter(row.number)}
                aria-pressed={loadedNumber === row.number}
                className={`min-h-[44px] rounded-full border px-3.5 text-sm font-bold transition ${
                  loadedNumber === row.number
                    ? "border-ice bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                    : "border-ice-deep/20 text-ink/75 hover:border-ice dark:border-white/15 dark:text-white/75"
                }`}
              >
                {row.number} · {stateLabel(row.state)}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="wb-number" className={labelClass}>
            {t["tstudio.chapterNumber"]}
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
          onClick={() => void loadChapter(Number(chapterNumber))}
          className="inline-flex min-h-[48px] items-center rounded-full bg-ice-soft px-5 font-bold text-ice-deep transition hover:bg-ice-soft/70 dark:bg-white/10 dark:text-ice-bright"
        >
          {t["tstudio.loadChapter"]}
        </button>
        {loadedNumber !== null && (
          <p className="text-sm font-semibold text-ink/55 dark:text-white/55" role="status">
            {saveState === "saving"
              ? t["tstudio.autosaving"]
              : saveState === "saved"
                ? t["tstudio.autosaved"]
                : saveState === "error"
                  ? t["tstudio.autosaveError"]
                  : ""}
          </p>
        )}
      </div>
      {error && (
        <p className="mt-3 text-sm font-bold text-red-700 dark:text-red-300" role="alert">
          {error}
        </p>
      )}
      {currentMilestone?.status === "rejected" && (
        <p role="note" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800 dark:bg-red-500/10 dark:text-red-200">
          <strong>{t["tstudio.rejectReason"]}:</strong>{" "}
          {currentMilestone.rejectCategory ? `[${currentMilestone.rejectCategory}] ` : ""}
          {currentMilestone.rejectReason || t["tstudio.rejectNoReason"]}
        </p>
      )}

      {source && loadedNumber !== null && qa && (
        <>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {`${t["tstudio.sourceTitle"]} · ${formatCount(source.wordCount, lang)} ${t["tstudio.words"]}`}
              </h3>
              <p className="mt-2 font-display text-lg font-bold text-navy dark:text-white">{source.title}</p>
              <div className="mt-2 max-h-[560px] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ice-soft/60 p-4 font-serif text-[15px] leading-relaxed text-ink/85 dark:bg-white/5 dark:text-white/85">
                {source.body}
              </div>
            </div>
            <div>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {`${t["tstudio.targetTitle"]} · ${formatCount(countWords(body), lang)} ${t["tstudio.words"]}`}
                {qa.ratio !== null ? ` · ${Math.round(qa.ratio * 100)}%` : ""}
              </h3>
              <label htmlFor="wb-title" className={`${labelClass} mt-2`}>
                {t["tstudio.chapterTitle"]}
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
                {t["tstudio.chapterBody"]}
              </label>
              <textarea
                id="wb-body"
                ref={bodyRef}
                value={body}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setBody(e.target.value);
                }}
                rows={18}
                className={`${inputClass} font-serif leading-relaxed`}
              />
              {/* Find/replace on the target draft */}
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={t["tstudio.find"]} aria-label={t["tstudio.find"]} className={inputClass} />
                <input value={replace} onChange={(e) => setReplace(e.target.value)} placeholder={t["tstudio.replace"]} aria-label={t["tstudio.replace"]} className={inputClass} />
                <button
                  type="button"
                  className={`${secondaryButtonClass} min-h-[44px]`}
                  disabled={!find || replacePreview.count === 0}
                  onClick={() => {
                    dirtyRef.current = true;
                    setBody(replacePreview.result);
                  }}
                >
                  {t["tstudio.replaceAll"]} ({replacePreview.count})
                </button>
              </div>
            </div>
          </div>

          {/* QA */}
          <div className="mt-5 rounded-2xl border border-ice-deep/12 p-4 dark:border-white/10" role="status">
            <h3 className="font-display text-base font-extrabold text-navy dark:text-white">{t["tstudio.qaTitle"]}</h3>
            {qa.missingTerms.length === 0 &&
            qa.missingNumbers.length === 0 &&
            qa.extraNumbers.length === 0 &&
            qa.untranslatedParagraphs.length === 0 &&
            !qa.ratioWarning ? (
              <p className="mt-1 text-sm font-semibold text-ink/65 dark:text-white/65">{t["tstudio.qaClean"]}</p>
            ) : (
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm font-medium text-ink/80 dark:text-white/80">
                {qa.missingTerms.map((term) => (
                  <li key={`${term.sourceTerm}-${term.targetTerm}`}>
                    {t["tstudio.qaMissingTerm"]}: {term.sourceTerm} → {term.targetTerm}
                  </li>
                ))}
                {qa.missingNumbers.length > 0 && (
                  <li>{t["tstudio.qaMissingNumbers"]}: {qa.missingNumbers.join(", ")}</li>
                )}
                {qa.extraNumbers.length > 0 && (
                  <li>{t["tstudio.qaExtraNumbers"]}: {qa.extraNumbers.join(", ")}</li>
                )}
                {qa.untranslatedParagraphs.length > 0 && (
                  <li>
                    {t["tstudio.qaUntranslated"]}: ¶{qa.untranslatedParagraphs.map((i) => i + 1).join(", ¶")}
                  </li>
                )}
                {qa.ratioWarning && <li>{t["tstudio.qaRatio"]}</li>}
              </ul>
            )}
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            {/* Work notes (local, labelled) */}
            <div>
              <label htmlFor="wb-notes" className={labelClass}>
                {t["tstudio.notes"]}
              </label>
              <textarea
                id="wb-notes"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  try {
                    localStorage.setItem(
                      `novelovia:translatorNotes:${contractId}:${loadedNumber}`,
                      e.target.value,
                    );
                  } catch {
                    // ignore
                  }
                }}
                rows={4}
                className={inputClass}
              />
              <p className="mt-1 text-xs font-semibold text-ink/55 dark:text-white/55">{t["tstudio.notesLocal"]}</p>
            </div>
            {/* Draft versions */}
            <div>
              <h3 className="font-display text-base font-extrabold text-navy dark:text-white">{t["tstudio.versions"]}</h3>
              {versions.length === 0 ? (
                <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t["tstudio.versionsEmpty"]}</p>
              ) : (
                <ul className="mt-1 divide-y divide-ice-deep/10 dark:divide-white/10">
                  {versions.slice(0, 10).map((version) => (
                    <li key={version.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 font-medium text-ink/80 dark:text-white/80">
                        {formatDate(version.createdAt, lang)} · {formatCount(version.wordCount, lang)} {t["tstudio.words"]}
                      </span>
                      <button
                        type="button"
                        className={`${secondaryButtonClass} min-h-[44px]`}
                        onClick={async () => {
                          try {
                            const full = await fetchDraftVersionBody(contractId, loadedNumber, version.id);
                            dirtyRef.current = true;
                            setTitle(full.title);
                            setBody(full.body);
                          } catch {
                            setError(t["tstudio.versionError"]);
                          }
                        }}
                      >
                        {t["tstudio.versionRestore"]}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={delivering || !title.trim() || !body.trim()}
            onClick={() => void onDeliver()}
            className={`${primaryButtonClass} mt-5 min-h-[48px]`}
          >
            {delivering ? t["tstudio.delivering"] : t["tstudio.deliver"]}
          </button>
          <p className="mt-2 text-xs font-semibold text-ink/55 dark:text-white/55">{t["tstudio.deliverHint"]}</p>
        </>
      )}

      {/* Termbase */}
      <div className="mt-6 border-t border-ice-deep/10 pt-5 dark:border-white/10">
        <h3 className="font-display text-lg font-bold text-navy dark:text-white">{t["tstudio.termbaseTitle"]}</h3>
        {terms.length === 0 ? (
          <p className="mt-2 text-sm text-ink/60 dark:text-white/60">{t["tstudio.termbaseEmpty"]}</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {terms.map((term) => (
              <li key={term.id} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ice-soft px-3 py-1.5 text-sm font-semibold text-ice-deep dark:bg-white/5 dark:text-ice-bright">
                {`${term.sourceTerm} → ${term.targetTerm}`}
                <button
                  type="button"
                  aria-label={`${t["tstudio.termbaseDelete"]}: ${term.sourceTerm}`}
                  onClick={async () => {
                    await deleteTermbaseEntry(novelSlug, term.id);
                    await loadTerms();
                  }}
                  className="min-h-[44px] px-1 font-extrabold"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder={t["tstudio.termbaseSource"]} aria-label={t["tstudio.termbaseSource"]} className={inputClass} />
          <input value={newTarget} onChange={(e) => setNewTarget(e.target.value)} placeholder={t["tstudio.termbaseTarget"]} aria-label={t["tstudio.termbaseTarget"]} className={inputClass} />
          <button
            type="button"
            disabled={!newSource.trim() || !newTarget.trim()}
            onClick={async () => {
              await saveTermbaseEntry(novelSlug, newSource.trim(), newTarget.trim());
              setNewSource("");
              setNewTarget("");
              await loadTerms();
            }}
            className={`${primaryButtonClass} min-h-[44px]`}
          >
            {t["tstudio.termbaseAdd"]}
          </button>
        </div>
      </div>

      {/* Writer tools: name generator + bible/documents (read-only) */}
      <div className="mt-6 grid gap-5 border-t border-ice-deep/10 pt-5 dark:border-white/10 lg:grid-cols-2">
        <div>
          <h3 className="font-display text-lg font-bold text-navy dark:text-white">{t["tstudio.nameGenerator"]}</h3>
          <button
            type="button"
            className={`${secondaryButtonClass} mt-2 min-h-[44px]`}
            onClick={() =>
              setNames(
                generateNames({
                  count: 8,
                  exclude: bible.map((entry) => entry.name),
                }),
              )
            }
          >
            {t["tstudio.nameGenerate"]}
          </button>
          {names.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {names.map((name) => (
                <li key={name.full}>
                  <button
                    type="button"
                    className="min-h-[44px] rounded-full bg-ice-soft px-3 text-sm font-bold text-ice-deep dark:bg-white/5 dark:text-ice-bright"
                    onClick={() => insertAtCursor(name.full)}
                    title={t["tstudio.nameInsert"]}
                  >
                    {name.full}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3 className="font-display text-lg font-bold text-navy dark:text-white">{t["tstudio.bibleDocs"]}</h3>
          <p className="mt-1 text-xs font-semibold text-ink/55 dark:text-white/55">{t["tstudio.bibleDocsReadOnly"]}</p>
          {bible.length === 0 && documents.length === 0 ? (
            <p className="mt-2 text-sm text-ink/60 dark:text-white/60">{t["tstudio.bibleDocsEmpty"]}</p>
          ) : (
            <>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">
                {bible.map((entry) => (
                  <li key={entry.id} className="rounded-xl bg-ice-soft/60 px-3 py-2 dark:bg-white/5">
                    <strong className="text-navy dark:text-white">{entry.name}</strong>
                    {entry.summary ? <span className="text-ink/75 dark:text-white/75"> — {entry.summary}</span> : null}
                  </li>
                ))}
              </ul>
              <ul className="mt-2 space-y-1 text-sm">
                {documents.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      className="min-h-[44px] font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
                      onClick={async () => {
                        try {
                          setOpenDocument(await fetchDocument(novelSlug, doc.id));
                        } catch {
                          setError(t["tstudio.docError"]);
                        }
                      }}
                    >
                      {doc.title} ({doc.kind})
                    </button>
                  </li>
                ))}
              </ul>
              {openDocument && (
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ice-soft/60 p-4 text-sm leading-relaxed text-ink/85 dark:bg-white/5 dark:text-white/85">
                  {openDocument.body}
                </pre>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
