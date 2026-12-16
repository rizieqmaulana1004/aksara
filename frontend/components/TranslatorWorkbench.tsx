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
import { humanizeKey } from "@/lib/apiShape";
import { formatCount, useI18n } from "@/lib/i18n";
import { findReplaceLiteral, type QueueMilestone } from "@/lib/editorQueue";
import {
  countWords,
  fetchDraftVersionBody,
  fetchDraftVersions,
  qaIssueCount,
  qaTranslation,
  summarizeQaList,
  translatorChapterQueue,
  translatorProgress,
  type DraftVersionMeta,
} from "@/lib/translatorWork";
import { MIN_CHAPTER_WORDS, missingChapterWords } from "@/lib/chapterPublish";
import { useConfirm } from "./ConfirmDialog";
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
import {
  ghostButtonClass,
  rejectCategoryLabel,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./MarketplaceUi";
import { formatDate } from "./StudioUi";
import { StudioSubTabs, StudioTabPanel } from "./StudioRolePanels";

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
  /** Chapter to open immediately (queue/workspace deep link). */
  initialChapter?: number;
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
  initialChapter,
}: TranslatorWorkbenchProps) {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  // Phone: source and target are one pane at a time (stacked they
  // made a ~4,500px page); desktop keeps them side by side.
  const [pane, setPane] = useState<"source" | "target">("target");
  // Audit #7: one workbench section at a time — writing (source/
  // target + QA + deliver), notes & versions, termbase, or tools —
  // instead of all of them stacked under the editor.
  const [toolTab, setToolTab] = useState<
    "write" | "notes" | "termbase" | "tools"
  >("write");
  const [chaptersCount, setChaptersCount] = useState(chaptersCountProp ?? 0);
  const [chapterNumbers, setChapterNumbers] = useState<number[]>([]);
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
      // Embedded in the studio dashboard the props carry no
      // contracted chapter numbers; fetch them so a novel
      // numbered 5,6,7 queues 5,6,7 instead of 1,2,3.
      fetchContract(contractId)
        .then((contract) => setChapterNumbers(contract.chapterNumbers))
        .catch(() => undefined);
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
        setChapterNumbers(contract.chapterNumbers);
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

  // Deep-linked chapter from the queue/workspace opens itself.
  const initialLoadedRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      initialChapter &&
      initialChapter >= 1 &&
      initialLoadedRef.current !== initialChapter
    ) {
      initialLoadedRef.current = initialChapter;
      void loadChapter(initialChapter);
    }
  }, [initialChapter, loadChapter]);

  const queue = useMemo(
    () => translatorChapterQueue(chaptersCount, milestones, chapterNumbers),
    [chaptersCount, milestones, chapterNumbers],
  );
  const progress = useMemo(
    () => translatorProgress(chaptersCount, milestones, chapterNumbers),
    [chaptersCount, milestones, chapterNumbers],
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

  const targetWords = countWords(body);
  const belowFloor = targetWords > 0 && targetWords < MIN_CHAPTER_WORDS;

  async function onDeliver() {
    if (loadedNumber === null || !title.trim() || !body.trim()) return;
    // Delivering under the 700-word floor is allowed (201), but the
    // writer cannot accept/publish it — say so before sending
    // instead of letting acceptance fail later. The accept gate
    // itself stays server-side, unchanged.
    if (belowFloor) {
      const ok = await confirm(
        L(
          `Terjemahan ini baru ${formatCount(targetWords, lang)} kata, di bawah batas terbit ${MIN_CHAPTER_WORDS} kata (kurang ${formatCount(missingChapterWords(targetWords), lang)} kata). Tetap boleh dikirim, tapi penulis belum bisa menerimanya sampai dilengkapi. Kirim sekarang?`,
          `This translation is only ${formatCount(targetWords, lang)} words, under the ${MIN_CHAPTER_WORDS}-word publish floor (${formatCount(missingChapterWords(targetWords), lang)} short). You may still deliver it, but the writer cannot accept it until it is completed. Deliver now?`,
        ),
        { confirmLabel: L("Tetap Kirim", "Deliver Anyway") },
      );
      if (!ok) return;
    }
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
    <section className="mt-6 border-t aks-divider pt-6">
      <h2 className="aks-section-title">
        {t["tstudio.title"]}
      </h2>
      <p className="aks-meta mt-1 max-w-2xl">{t["tstudio.hint"]}</p>

      {/* Queue + progress + deadline */}
      <div className="aks-meta mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold tabular-nums">
        <span>
          {`${t["tstudio.progress"]} ${progress.accepted}/${progress.total} · ${progress.percent}%`}
        </span>
        {progress.revision > 0 && (
          <span className="font-semibold text-red-700 dark:text-red-300">
            {`${progress.revision} ${t["tstudio.stateRevision"]}`}
          </span>
        )}
        <span>
          {`${t["tstudio.revisions"]} ${revisionsUsed}/${revisionsIncluded}`}
        </span>
        {deadlineAt && (
          <span>
            {`${t["tstudio.deadline"]} ${formatDate(deadlineAt, lang)}`}
          </span>
        )}
      </div>
      <div
        className="mt-2 h-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10"
        role="progressbar"
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t["tstudio.progress"]}
      >
        <div className="h-full rounded-full bg-ice-calm transition-all dark:bg-ice" style={{ width: `${progress.percent}%` }} />
      </div>
      {queue.length === 0 ? (
        <div className="aks-empty mt-4"><p className="aks-empty-sub !mt-0">{t["tstudio.queueEmpty"]}</p></div>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={t["tstudio.queue"]}>
          {queue.map((row) => (
            <li key={row.number}>
              <button
                type="button"
                onClick={() => { setToolTab("write"); void loadChapter(row.number); }}
                aria-pressed={loadedNumber === row.number}
                className={`min-h-[40px] rounded-md border px-3.5 text-sm font-semibold transition ${
                  loadedNumber === row.number
                    ? "border-ice-calm bg-ice-soft text-ice-deep dark:border-ice dark:bg-ice/15 dark:text-ice-bright"
                    : "border-ink/15 text-ink/75 hover:border-ink/35 hover:text-ink dark:border-white/15 dark:text-white/75 dark:hover:text-white"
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
          onClick={() => { setToolTab("write"); void loadChapter(Number(chapterNumber)); }}
          className="aks-btn-secondary"
        >
          {t["tstudio.loadChapter"]}
        </button>
        {loadedNumber !== null && (
          <p className="aks-meta font-semibold" role="status">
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
        <p className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300" role="alert">
          {error}
        </p>
      )}
      {currentMilestone?.status === "rejected" && (
        <p role="note" className="mt-3 border-l-[3px] border-danger bg-danger-soft px-4 py-3 text-sm leading-relaxed text-danger dark:border-danger-bright dark:bg-danger/10 dark:text-danger-bright">
          <strong>{`${t["tstudio.rejectReason"]}: `}</strong>
          {currentMilestone.rejectCategory ? `[${rejectCategoryLabel(t, currentMilestone.rejectCategory)}] ` : ""}
          {currentMilestone.rejectReason || t["tstudio.rejectNoReason"]}
        </p>
      )}

      <StudioSubTabs
        idPrefix="translator-workbench"
        label={t["tstudio.title"]}
        tabs={[
          { key: "write", label: lang === "id" ? "Tulis" : "Write" },
          {
            key: "notes",
            label: lang === "id" ? "Catatan & Versi" : "Notes & Versions",
          },
          { key: "termbase", label: t["tstudio.termbaseTitle"] },
          { key: "tools", label: lang === "id" ? "Alat" : "Tools" },
        ]}
        active={toolTab}
        onChange={setToolTab}
      />

      <StudioTabPanel idPrefix="translator-workbench" tabKey="write" active={toolTab}>
      {source && loadedNumber !== null && qa && (
        <>
          <div
            className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-ink/[0.04] p-1 dark:bg-white/[0.06] lg:hidden"
            role="tablist"
            aria-label={L("Sumber atau terjemahan", "Source or translation")}
          >
            {(
              [
                ["source", `${t["tstudio.sourceTitle"]} · ${formatCount(source.wordCount, lang)}`],
                ["target", `${t["tstudio.targetTitle"]} · ${formatCount(targetWords, lang)}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={pane === key}
                onClick={() => setPane(key)}
                className={`min-h-[44px] rounded-md px-2 text-sm font-semibold transition ${
                  pane === key
                    ? "bg-white text-ice-deep shadow-card dark:bg-graphite-surface dark:text-ice-bright"
                    : "text-ink/65 dark:text-white/65"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3 grid gap-5 lg:mt-1 lg:grid-cols-2">
            <div className={pane === "source" ? "" : "hidden lg:block"}>
              <h3 className="aks-stat-label">
                {`${t["tstudio.sourceTitle"]} · ${formatCount(source.wordCount, lang)} ${t["tstudio.words"]}`}
              </h3>
              <p className="mt-2 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">{source.title}</p>
              <div className="mt-2 max-h-[52dvh] overflow-y-auto whitespace-pre-wrap border-l-[3px] border-ink/15 bg-ink/[0.02] px-4 py-3 font-reader text-[16px] leading-relaxed text-ink/85 dark:border-white/15 dark:bg-white/[0.03] dark:text-white/85 lg:max-h-[560px]">
                {source.body}
              </div>
            </div>
            <div className={pane === "target" ? "" : "hidden lg:block"}>
              <h3 className="aks-stat-label">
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
                className={`${inputClass} h-[46dvh] font-reader leading-relaxed lg:h-auto`}
              />
              {/* Find/replace on the target draft */}
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={t["tstudio.find"]} aria-label={t["tstudio.find"]} className={inputClass} />
                <input value={replace} onChange={(e) => setReplace(e.target.value)} placeholder={t["tstudio.replace"]} aria-label={t["tstudio.replace"]} className={inputClass} />
                <button
                  type="button"
                  className={secondaryButtonClass}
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
          <div className="mt-5 border-y aks-divider py-4" role="status">
            <h3 className="aks-h3">{t["tstudio.qaTitle"]}</h3>
            {qa.missingTerms.length === 0 &&
            qa.missingNumbers.length === 0 &&
            qa.extraNumbers.length === 0 &&
            qa.untranslatedParagraphs.length === 0 &&
            !qa.ratioWarning ? (
              <p className="aks-meta mt-1 font-semibold">{t["tstudio.qaClean"]}</p>
            ) : (
              <>
              {/* Summary first, capped details below: a chapter can
                  miss hundreds of numbers and must not flood a phone. */}
              <p className="aks-meta mt-1 font-semibold">
                {[
                  qa.missingTerms.length > 0 &&
                    L(`${qa.missingTerms.length} istilah`, `${qa.missingTerms.length} terms`),
                  qa.missingNumbers.length > 0 &&
                    L(`${qa.missingNumbers.length} angka hilang`, `${qa.missingNumbers.length} missing numbers`),
                  qa.extraNumbers.length > 0 &&
                    L(`${qa.extraNumbers.length} angka tambahan`, `${qa.extraNumbers.length} extra numbers`),
                  qa.untranslatedParagraphs.length > 0 &&
                    L(`${qa.untranslatedParagraphs.length} paragraf belum diterjemahkan`, `${qa.untranslatedParagraphs.length} untranslated paragraphs`),
                ]
                  .filter(Boolean)
                  .join(" · ") ||
                  L(`${qaIssueCount(qa)} temuan`, `${qaIssueCount(qa)} findings`)}
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm font-medium text-ink/80 dark:text-white/80">
                {summarizeQaList(qa.missingTerms, 5).shown.map((term) => (
                  <li key={`${term.sourceTerm}-${term.targetTerm}`}>
                    {t["tstudio.qaMissingTerm"]}: {term.sourceTerm} → {term.targetTerm}
                  </li>
                ))}
                {summarizeQaList(qa.missingTerms, 5).hidden > 0 && (
                  <li>{L(`…dan ${summarizeQaList(qa.missingTerms, 5).hidden} istilah lainnya`, `…and ${summarizeQaList(qa.missingTerms, 5).hidden} more terms`)}</li>
                )}
                {qa.missingNumbers.length > 0 && (
                  <li>
                    {t["tstudio.qaMissingNumbers"]}: {summarizeQaList(qa.missingNumbers).shown.join(", ")}
                    {summarizeQaList(qa.missingNumbers).hidden > 0 &&
                      L(` …dan ${summarizeQaList(qa.missingNumbers).hidden} lainnya`, ` …and ${summarizeQaList(qa.missingNumbers).hidden} more`)}
                  </li>
                )}
                {qa.extraNumbers.length > 0 && (
                  <li>
                    {t["tstudio.qaExtraNumbers"]}: {summarizeQaList(qa.extraNumbers).shown.join(", ")}
                    {summarizeQaList(qa.extraNumbers).hidden > 0 &&
                      L(` …dan ${summarizeQaList(qa.extraNumbers).hidden} lainnya`, ` …and ${summarizeQaList(qa.extraNumbers).hidden} more`)}
                  </li>
                )}
                {qa.untranslatedParagraphs.length > 0 && (
                  <li>
                    {t["tstudio.qaUntranslated"]}: ¶{summarizeQaList(qa.untranslatedParagraphs).shown.map((i) => i + 1).join(", ¶")}
                    {summarizeQaList(qa.untranslatedParagraphs).hidden > 0 &&
                      L(` …dan ${summarizeQaList(qa.untranslatedParagraphs).hidden} paragraf lainnya`, ` …and ${summarizeQaList(qa.untranslatedParagraphs).hidden} more paragraphs`)}
                  </li>
                )}
                {qa.ratioWarning && <li>{t["tstudio.qaRatio"]}</li>}
              </ul>
              </>
            )}
          </div>

          {belowFloor && (
            <p role="note" className="mt-5 border-l-[3px] border-coin bg-coin-soft/60 px-4 py-3 text-sm font-semibold text-ink dark:border-coin-bright dark:bg-coin/10 dark:text-coin-bright">
              {L(
                `Baru ${formatCount(targetWords, lang)}/${MIN_CHAPTER_WORDS} kata — kurang ${formatCount(missingChapterWords(targetWords), lang)} kata dari batas terbit. Boleh dikirim, tapi penulis belum bisa menerimanya sampai dilengkapi.`,
                `Only ${formatCount(targetWords, lang)}/${MIN_CHAPTER_WORDS} words — ${formatCount(missingChapterWords(targetWords), lang)} short of the publish floor. You may deliver it, but the writer cannot accept it until it is completed.`,
              )}
            </p>
          )}
          {/* Deliver is the one primary action of the write tab. */}
          <button
            type="button"
            disabled={delivering || !title.trim() || !body.trim()}
            onClick={() => void onDeliver()}
            className={`${primaryButtonClass} mt-5`}
          >
            {delivering ? t["tstudio.delivering"] : t["tstudio.deliver"]}
          </button>
          <p className="aks-meta mt-2">{t["tstudio.deliverHint"]}</p>
        </>
      )}
      </StudioTabPanel>

      <StudioTabPanel idPrefix="translator-workbench" tabKey="notes" active={toolTab}>
      {source && loadedNumber !== null && qa ? (
          <div className="grid gap-5 lg:grid-cols-2">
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
              <p className="aks-meta mt-1">{t["tstudio.notesLocal"]}</p>
            </div>
            {/* Draft versions */}
            <div>
              <h3 className="aks-h3">{t["tstudio.versions"]}</h3>
              {versions.length === 0 ? (
                <p className="aks-meta mt-1">{t["tstudio.versionsEmpty"]}</p>
              ) : (
                <ul className="mt-1 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                  {versions.slice(0, 10).map((version) => (
                    <li key={version.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 font-medium text-ink/80 dark:text-white/80">
                        {`${formatDate(version.createdAt, lang)} · ${formatCount(version.wordCount, lang)} ${t["tstudio.words"]}`}
                      </span>
                      <button
                        type="button"
                        className={`${ghostButtonClass} aks-btn-sm`}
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
      ) : (
        <p className="aks-meta font-semibold">
          {lang === "id"
            ? "Muat bab dulu di tab Tulis — catatan dan versi drafnya muncul di sini."
            : "Load a chapter in the Write tab first — its notes and draft versions appear here."}
        </p>
      )}
      </StudioTabPanel>

      {/* Termbase */}
      <StudioTabPanel idPrefix="translator-workbench" tabKey="termbase" active={toolTab}>
      <div>
        <h3 className="sr-only">{t["tstudio.termbaseTitle"]}</h3>
        {terms.length === 0 ? (
          <p className="aks-meta mt-2">{t["tstudio.termbaseEmpty"]}</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {terms.map((term) => (
              <li key={term.id} className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-ice-soft px-3 py-1.5 text-sm font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright">
                {`${term.sourceTerm} → ${term.targetTerm}`}
                <button
                  type="button"
                  aria-label={`${t["tstudio.termbaseDelete"]}: ${term.sourceTerm}`}
                  onClick={async () => {
                    await deleteTermbaseEntry(novelSlug, term.id);
                    await loadTerms();
                  }}
                  className="min-h-[40px] px-1 font-semibold"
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
            className={primaryButtonClass}
          >
            {t["tstudio.termbaseAdd"]}
          </button>
        </div>
      </div>
      </StudioTabPanel>

      {/* Writer tools: name generator + bible/documents (read-only) */}
      <StudioTabPanel idPrefix="translator-workbench" tabKey="tools" active={toolTab}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="aks-h2">{t["tstudio.nameGenerator"]}</h3>
          <button
            type="button"
            className={`${secondaryButtonClass} mt-2`}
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
                    className="min-h-[40px] rounded-md bg-ice-soft px-3 text-sm font-semibold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/10 dark:text-ice-bright"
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
          <h3 className="aks-h2">{t["tstudio.bibleDocs"]}</h3>
          <p className="aks-meta mt-1">{t["tstudio.bibleDocsReadOnly"]}</p>
          {bible.length === 0 && documents.length === 0 ? (
            <p className="aks-meta mt-2">{t["tstudio.bibleDocsEmpty"]}</p>
          ) : (
            <>
              <ul className="mt-2 max-h-48 divide-y divide-ink/10 overflow-y-auto border-y aks-divider text-sm dark:divide-white/10">
                {bible.map((entry) => (
                  <li key={entry.id} className="px-1 py-2.5">
                    <strong className="font-reader text-[16px] font-semibold text-ink dark:text-white">{entry.name}</strong>
                    {entry.summary ? <span className="text-ink/75 dark:text-white/75"> — {entry.summary}</span> : null}
                  </li>
                ))}
              </ul>
              <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                {documents.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      className="aks-link inline-flex min-h-[40px] items-center"
                      onClick={async () => {
                        try {
                          setOpenDocument(await fetchDocument(novelSlug, doc.id));
                        } catch {
                          setError(t["tstudio.docError"]);
                        }
                      }}
                    >
                      {`${doc.title} (${humanizeKey(doc.kind, lang)})`}
                    </button>
                  </li>
                ))}
              </ul>
              {openDocument && (
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap border-l-[3px] border-ink/15 bg-ink/[0.02] px-4 py-3 font-reader text-[16px] leading-relaxed text-ink/85 dark:border-white/15 dark:bg-white/[0.03] dark:text-white/85">
                  {openDocument.body}
                </pre>
              )}
            </>
          )}
        </div>
      </div>
      </StudioTabPanel>
    </section>
  );
}
