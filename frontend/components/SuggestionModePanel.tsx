"use client";

// Suggestion mode (Maulana, 2026-12-13): Google-Docs-style per-span
// suggestions over one chapter. Stabilo highlights are rendered over
// the chapter text (pending suggestion = yellow, comment = ice blue,
// accepted = faded green, rejected/orphaned = faded grey), selecting
// text opens a propose-replacement / comment popup, and the right
// list is anchored to the same spans (click highlight ⇄ scroll card).
// The novel author accepts/rejects/replies and can accept-all or
// batch-decide by type; editors/translators propose + reply. The same
// panel serves author, editor, and translator (translated chapters).
//
// Anchor contract (backend 000018): paragraphIndex counts non-empty
// lines (0-based); start/endOffset are RUNE offsets inside the
// trimmed paragraph. The text view therefore renders each trimmed
// paragraph verbatim so offsets stay exact.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  ApiError,
  acceptAllSuggestions,
  createSuggestion,
  decideSuggestion,
  fetchSuggestions,
  replyToSuggestion,
  type ChapterSuggestion,
  type SuggestionCounts,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { SkeletonLines } from "@/components/LogoLoader";
import { suggestBatchGroups } from "@/lib/editorChecks";
import { alignClass, parseAlignPrefix } from "@/lib/alignment";
import {
  isTextBoxLine,
  parseTextBoxLine,
  textBoxPlainText,
} from "@/lib/textBoxes";
import {
  findCommonFixes,
  reviewProgressFromStatuses,
  wordDiff,
  type CommonFixKind,
} from "@/lib/editorEase";

export interface SuggestionModePanelProps {
  slug: string;
  chapterId: string;
  chapterTitle?: string;
  initialBody: string;
  currentUserId: string | null;
  /** Decide/accept-all are novel-author-only server-side. */
  isNovelAuthor: boolean;
  onClose?: () => void;
  /** Called with the new body after an accept rewrites the chapter. */
  onBodyChanged?: (body: string) => void;
  /** Refetch the live body (after accept-all / batch accepts). */
  fetchBody?: () => Promise<string | null>;
  onPendingChange?: (pending: number) => void;
}

type FilterTab = "all" | "pending" | "comment" | "done";

interface SelectionDraft {
  paragraphIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
  x: number;
  y: number;
}

const runeLen = (s: string) => [...s].length;
const trimPara = (line: string) => line.replace(/^[ \t\r]+|[ \t\r]+$/g, "");

export interface SuggestionParagraph {
  /** Display text (alignment marker stripped). */
  text: string;
  /** Rune offset of `text` inside the stored trimmed paragraph. */
  offsetBase: number;
  alignClassName: string;
  /** Text-box paragraph: render as a tidy card, never raw markup. */
  box: { title: string; lines: string[] } | null;
}

const stripInlineMarkup = (value: string) =>
  value
    .replace(/\[\[bible:[^\]|]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .trim();

/** Human-readable box content; malformed payloads degrade to quoted text. */
function boxDisplay(line: string): { title: string; lines: string[] } | null {
  const box = parseTextBoxLine(line);
  if (box) {
    if (box.kind === "chat") {
      return {
        title: "",
        lines: box.bubbles.map((b) =>
          stripInlineMarkup([b.from, b.text].filter(Boolean).join(": ")),
        ),
      };
    }
    if (box.kind === "status") {
      return { title: "", lines: [stripInlineMarkup(textBoxPlainText(box))] };
    }
    return {
      title: stripInlineMarkup(box.title),
      lines: box.lines.map(stripInlineMarkup).filter(Boolean),
    };
  }
  if (!isTextBoxLine(line)) return null;
  // Malformed/legacy payload (e.g. ::sistem:: [*"Judul"*|"isi"]):
  // never show the raw markup — surface the quoted strings only.
  const quoted = [...line.matchAll(/"([^"]+)"/g)].map((m) =>
    stripInlineMarkup(m[1]),
  );
  const cleaned = quoted.filter(Boolean);
  if (cleaned.length === 0) return { title: "", lines: [] };
  return { title: cleaned[0], lines: cleaned.slice(1) };
}

export function suggestionParagraphs(body: string): SuggestionParagraph[] {
  return body
    .split("\n")
    .map(trimPara)
    .filter((p) => p.length > 0)
    .map((p) => {
      const { align, rest, markerLength } = parseAlignPrefix(p);
      const box = boxDisplay(rest);
      return {
        text: box
          ? [box.title, ...box.lines].filter(Boolean).join("\n")
          : rest,
        offsetBase: runeLen(p.slice(0, markerLength)),
        alignClassName: align ? alignClass(align) : "text-justify",
        box,
      };
    });
}

/** Locate needle (runes) in a paragraph, exact hint first, else nearest. */
function locateSpan(paragraph: string, needle: string, hintStart: number): number {
  if (!needle) return -1;
  const runes = [...paragraph];
  const needleRunes = [...needle];
  const matchesAt = (start: number) =>
    start >= 0 &&
    start + needleRunes.length <= runes.length &&
    needleRunes.every((ch, i) => runes[start + i] === ch);
  if (matchesAt(hintStart)) return hintStart;
  let best = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i + needleRunes.length <= runes.length; i++) {
    if (matchesAt(i)) {
      const dist = Math.abs(i - hintStart);
      if (dist < bestDist) {
        best = i;
        bestDist = dist;
      }
    }
  }
  return best;
}

interface Span {
  suggestion: ChapterSuggestion;
  start: number;
  end: number;
}

/** Highlight span for a suggestion on the current body, or null. */
function spanFor(
  paragraphs: SuggestionParagraph[],
  sg: ChapterSuggestion,
): Span | null {
  const entry = paragraphs[sg.paragraphIndex];
  if (entry === undefined) return null;
  const paragraph = entry.text;
  // Accepted text suggestions replaced the span: highlight the
  // replacement where it now sits; if it moved/vanished, no highlight.
  const needle =
    sg.status === "accepted" && sg.kind === "suggestion"
      ? sg.replacementText
      : sg.originalText || sg.quotedText;
  if (!needle) return null;
  const start = locateSpan(
    paragraph,
    needle,
    sg.startOffset - entry.offsetBase,
  );
  if (start < 0) return null;
  return { suggestion: sg, start, end: start + runeLen(needle) };
}

function spanPriority(sg: ChapterSuggestion): number {
  if (sg.status === "pending") return sg.kind === "suggestion" ? 0 : 1;
  if (sg.status === "accepted") return 2;
  return 3;
}

function highlightClass(sg: ChapterSuggestion, active: boolean): string {
  const ring = active ? " ring-2 ring-ice-deep dark:ring-ice-bright" : "";
  if (sg.status === "pending" && sg.kind === "suggestion")
    return `bg-[#fde047]/70 text-inherit dark:bg-[#facc15]/35${ring}`;
  if (sg.status === "pending")
    return `bg-ice/40 text-inherit underline decoration-ice-deep decoration-2 underline-offset-4 dark:bg-ice/30${ring}`;
  if (sg.status === "accepted")
    return `bg-emerald-300/40 text-inherit dark:bg-emerald-400/20${ring}`;
  return `bg-slate-300/40 text-inherit line-through decoration-slate-400/70 dark:bg-white/10${ring}`;
}

const FIX_KIND_LABEL: Record<CommonFixKind, { id: string; en: string }> = {
  "dialogue-punctuation": { id: "Tanda baca dialog", en: "Dialogue punctuation" },
  "double-space": { id: "Spasi ganda", en: "Double spaces" },
  "sentence-capitalization": {
    id: "Kapital awal kalimat",
    en: "Sentence capitalization",
  },
};

export function SuggestionModePanel({
  slug,
  chapterId,
  chapterTitle,
  initialBody,
  currentUserId,
  isNovelAuthor,
  onClose,
  onBodyChanged,
  fetchBody,
  onPendingChange,
}: SuggestionModePanelProps) {
  const { lang } = useI18n();
  const L = useCallback(
    (id: string, en: string) => (lang === "id" ? id : en),
    [lang],
  );

  const [body, setBody] = useState(initialBody);
  const [suggestions, setSuggestions] = useState<ChapterSuggestion[]>([]);
  const [counts, setCounts] = useState<SuggestionCounts>({
    pending: 0,
    accepted: 0,
    rejected: 0,
    orphaned: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>("pending");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmAcceptAll, setConfirmAcceptAll] = useState(false);
  const [draft, setDraft] = useState<SelectionDraft | null>(null);
  const [draftKind, setDraftKind] = useState<"suggestion" | "comment">("suggestion");
  const [draftText, setDraftText] = useState("");
  const [draftComment, setDraftComment] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [showFixes, setShowFixes] = useState(false);
  const [showLegend, setShowLegend] = useState(false);

  // Panel identity: suggestions/body belong to one chapter + user.
  // Async completions from a previous chapter/account are dropped.
  const identity = `${currentUserId ?? "anon"}:${slug}:${chapterId}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const resetIdentityRef = useRef(identity);
  useEffect(() => {
    if (resetIdentityRef.current === identity) return;
    resetIdentityRef.current = identity;
    setBody(initialBody);
    setSuggestions([]);
    setCounts({ pending: 0, accepted: 0, rejected: 0, orphaned: 0 });
    setSelectedId(null);
    setDraft(null);
    setConfirmAcceptAll(false);
    setNotice(null);
    setError(null);
    // initialBody is the new chapter's body at switch time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  const cardRefs = useRef(new Map<string, HTMLElement>());
  const highlightRefs = useRef(new Map<string, HTMLElement>());
  const panelRef = useRef<HTMLDivElement>(null);

  const paragraphs = useMemo(() => suggestionParagraphs(body), [body]);
  const spansByParagraph = useMemo(() => {
    const map = new Map<number, Span[]>();
    for (const sg of suggestions) {
      const span = spanFor(paragraphs, sg);
      if (!span) continue;
      const list = map.get(sg.paragraphIndex) ?? [];
      list.push(span);
      map.set(sg.paragraphIndex, list);
    }
    return map;
  }, [paragraphs, suggestions]);

  const pending = useMemo(
    () => suggestions.filter((s) => s.status === "pending"),
    [suggestions],
  );
  const visible = useMemo(() => {
    const rows = suggestions.filter((s) => {
      if (filter === "pending") return s.status === "pending";
      if (filter === "comment") return s.kind === "comment";
      if (filter === "done") return s.status !== "pending";
      return true;
    });
    return [...rows].sort(
      (a, b) =>
        a.paragraphIndex - b.paragraphIndex ||
        a.startOffset - b.startOffset ||
        a.createdAt.localeCompare(b.createdAt),
    );
  }, [suggestions, filter]);

  const progress = useMemo(
    () => reviewProgressFromStatuses(suggestions.map((s) => s.status)),
    [suggestions],
  );

  const participants = useMemo(() => {
    const names = new Set<string>();
    for (const sg of suggestions) {
      if (sg.authorName) names.add(sg.authorName);
      for (const r of sg.replies) if (r.authorName) names.add(r.authorName);
    }
    return [...names];
  }, [suggestions]);

  const commonFixes = useMemo(() => findCommonFixes(body), [body]);
  const freshFixes = useMemo(
    () =>
      commonFixes.filter(
        (fix) =>
          !pending.some(
            (sg) =>
              sg.paragraphIndex === fix.paragraphIndex &&
              sg.originalText === fix.original &&
              sg.replacementText === fix.replacement,
          ),
      ),
    [commonFixes, pending],
  );

  const load = useCallback(async () => {
    const forIdentity = identityRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSuggestions(slug, chapterId);
      if (identityRef.current !== forIdentity) return;
      setSuggestions(data.suggestions);
      setCounts(data.counts);
      onPendingChange?.(data.counts.pending);
    } catch (err) {
      if (identityRef.current !== forIdentity) return;
      setError(
        err instanceof ApiError && err.status === 403
          ? L(
              "Kamu tidak punya akses saran untuk bab ini (penulis novel, editor berkontrak aktif, atau translator novel terjemahan).",
              "You have no suggestion access to this chapter (novel author, actively contracted editor, or the translated novel's translator).",
            )
          : L("Gagal memuat saran. Coba lagi.", "Failed to load suggestions. Try again."),
      );
    } finally {
      if (identityRef.current === forIdentity) setLoading(false);
    }
  }, [slug, chapterId, L, onPendingChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshBody = useCallback(async () => {
    if (!fetchBody) return;
    const forIdentity = identityRef.current;
    const fresh = await fetchBody().catch(() => null);
    if (identityRef.current !== forIdentity) return;
    if (fresh !== null) {
      setBody(fresh);
      onBodyChanged?.(fresh);
    }
  }, [fetchBody, onBodyChanged]);

  const selectAndScrollCard = useCallback((id: string) => {
    setSelectedId(id);
    cardRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const selectAndScrollHighlight = useCallback((id: string) => {
    setSelectedId(id);
    highlightRefs.current
      .get(id)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  // --- Selection → propose popup -------------------------------------------
  const captureSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const startEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const paraEl = startEl?.closest<HTMLElement>("[data-para-index]");
    if (!paraEl || !paraEl.contains(range.endContainer)) return;
    if (paraEl.dataset.box === "true") return;
    const paragraphIndex = Number(paraEl.dataset.paraIndex);
    const offsetBase = Number(paraEl.dataset.offsetBase ?? 0);
    const pre = range.cloneRange();
    pre.selectNodeContents(paraEl);
    pre.setEnd(range.startContainer, range.startOffset);
    const before = pre.toString();
    const rawSelected = range.toString();
    const leadWs = rawSelected.length - rawSelected.trimStart().length;
    const selected = rawSelected.trim();
    if (!selected) return;
    const startOffset =
      offsetBase + runeLen(before) + runeLen(rawSelected.slice(0, leadWs));
    const rect = range.getBoundingClientRect();
    setDraft({
      paragraphIndex,
      startOffset,
      endOffset: startOffset + runeLen(selected),
      text: selected,
      x: Math.min(Math.max(rect.left, 12), window.innerWidth - 332),
      y: Math.min(rect.bottom + 8, window.innerHeight - 340),
    });
    setDraftKind("suggestion");
    setDraftText(selected);
    setDraftComment("");
  }, []);

  const submitDraft = async () => {
    if (!draft || draftBusy) return;
    if (draftKind === "suggestion" && draftText === draft.text) {
      setNotice(L("Pengganti sama dengan teks asli.", "Replacement equals the original."));
      return;
    }
    if (draftKind === "comment" && !draftComment.trim()) return;
    setDraftBusy(true);
    try {
      const created = await createSuggestion(slug, chapterId, {
        kind: draftKind,
        paragraphIndex: draft.paragraphIndex,
        startOffset: draft.startOffset,
        endOffset: draft.endOffset,
        quotedText: draft.text,
        originalText: draft.text,
        replacementText: draftKind === "suggestion" ? draftText : undefined,
        comment: draftComment.trim() || undefined,
      });
      setSuggestions((prev) => [...prev, created]);
      setCounts((prev) => ({ ...prev, pending: prev.pending + 1 }));
      onPendingChange?.(counts.pending + 1);
      setFilter("pending");
      setSelectedId(created.id);
      setDraft(null);
      window.getSelection()?.removeAllRanges();
      setNotice(
        draftKind === "comment"
          ? L("Komentar terkirim.", "Comment posted.")
          : L("Saran terkirim, menunggu keputusan penulis.", "Suggestion sent, awaiting the author."),
      );
    } catch (err) {
      setNotice(
        err instanceof ApiError && err.data.error === "anchor_not_found"
          ? L(
              "Teks yang dipilih tidak ditemukan lagi di bab (mungkin baru berubah). Muat ulang lalu coba lagi.",
              "The selected text no longer exists in the chapter (it may have just changed). Reload and retry.",
            )
          : L("Gagal mengirim. Coba lagi.", "Failed to send. Try again."),
      );
    } finally {
      setDraftBusy(false);
    }
  };

  // --- Decide / reply --------------------------------------------------------
  const decide = useCallback(
    async (sg: ChapterSuggestion, action: "accept" | "reject") => {
      if (busyId) return;
      setBusyId(sg.id);
      try {
        const result = await decideSuggestion(sg.id, action);
        setSuggestions((prev) =>
          prev.map((row) =>
            row.id === sg.id
              ? { ...result.suggestion, replies: row.replies }
              : row,
          ),
        );
        setCounts((prev) => ({
          ...prev,
          pending: Math.max(0, prev.pending - 1),
          [result.suggestion.status]:
            prev[result.suggestion.status] + 1,
        }));
        onPendingChange?.(Math.max(0, counts.pending - 1));
        if (result.chapterBody !== null) {
          setBody(result.chapterBody);
          onBodyChanged?.(result.chapterBody);
        }
        setNotice(
          sg.kind === "comment"
            ? action === "accept"
              ? L("Komentar ditandai selesai.", "Comment resolved.")
              : L("Komentar ditolak.", "Comment rejected.")
            : action === "accept"
              ? L("Saran diterima dan diterapkan ke bab.", "Suggestion accepted and applied.")
              : L("Saran ditolak.", "Suggestion rejected."),
        );
      } catch (err) {
        if (err instanceof ApiError && err.data.error === "suggestion_orphaned") {
          setNotice(
            L(
              "Span teksnya sudah tidak ada — saran ditandai orphaned.",
              "The anchored span is gone — the suggestion is marked orphaned.",
            ),
          );
          void load();
        } else {
          setNotice(L("Gagal memutuskan saran.", "Failed to decide the suggestion."));
        }
      } finally {
        setBusyId(null);
      }
    },
    [busyId, counts.pending, L, load, onBodyChanged, onPendingChange],
  );

  const decideBatch = async (
    rows: ChapterSuggestion[],
    action: "accept" | "reject",
  ) => {
    if (batchBusy || rows.length === 0) return;
    setBatchBusy(true);
    let done = 0;
    let orphaned = 0;
    let failed = 0;
    for (const sg of rows) {
      try {
        await decideSuggestion(sg.id, action);
        done += 1;
      } catch (err) {
        if (err instanceof ApiError && err.data.error === "suggestion_orphaned")
          orphaned += 1;
        else failed += 1;
      }
    }
    setBatchBusy(false);
    setNotice(
      L(
        `${done} saran di bab ini ${action === "accept" ? "diterima" : "ditolak"}${orphaned ? `, ${orphaned} orphaned` : ""}${failed ? `, ${failed} gagal (masih pending, belum berubah)` : ""}.`,
        `${done} suggestion(s) in this chapter ${action === "accept" ? "accepted" : "rejected"}${orphaned ? `, ${orphaned} orphaned` : ""}${failed ? `, ${failed} failed (still pending, unchanged)` : ""}.`,
      ),
    );
    await load();
    if (action === "accept") await refreshBody();
  };

  const pendingTextCount = pending.filter((s) => s.kind === "suggestion").length;
  const runAcceptAll = async () => {
    if (batchBusy) return;
    setBatchBusy(true);
    try {
      // Per-chapter scope: this panel shows one chapter, so
      // "Terima Semua" applies only this chapter's pending text
      // suggestions — never unseen suggestions in other chapters.
      const result = await acceptAllSuggestions(slug, chapterId);
      setNotice(
        L(
          `Terima semua di bab ini: ${result.applied} diterapkan, ${result.orphaned} orphaned, ${result.skippedComments} komentar dilewati (tetap pending)${result.failed ? `, ${result.failed} gagal (masih pending)` : ""}. Bab lain tidak berubah.`,
          `Accept all in this chapter: ${result.applied} applied, ${result.orphaned} orphaned, ${result.skippedComments} comment(s) skipped (still pending)${result.failed ? `, ${result.failed} failed (still pending)` : ""}. Other chapters are unchanged.`,
        ),
      );
      setConfirmAcceptAll(false);
      await load();
      await refreshBody();
    } catch {
      setNotice(
        L(
          "Terima semua di bab ini gagal sebelum selesai. Periksa daftar saran — yang sudah diterima tidak akan diterapkan dua kali.",
          "Accept all in this chapter failed before finishing. Check the suggestion list — accepted ones will not be applied twice.",
        ),
      );
      await load();
    } finally {
      setBatchBusy(false);
    }
  };

  const submitReply = async (sg: ChapterSuggestion) => {
    const text = (replyDrafts[sg.id] ?? "").trim();
    if (!text || busyId) return;
    setBusyId(sg.id);
    try {
      const reply = await replyToSuggestion(sg.id, text);
      setSuggestions((prev) =>
        prev.map((row) =>
          row.id === sg.id ? { ...row, replies: [...row.replies, reply] } : row,
        ),
      );
      setReplyDrafts((prev) => ({ ...prev, [sg.id]: "" }));
    } catch {
      setNotice(L("Balasan gagal terkirim.", "Reply failed to send."));
    } finally {
      setBusyId(null);
    }
  };

  // --- Common fixes → batch suggestions --------------------------------------
  const createFixSuggestions = async (kind?: CommonFixKind) => {
    const rows = freshFixes.filter((f) => !kind || f.kind === kind);
    if (rows.length === 0 || batchBusy) return;
    setBatchBusy(true);
    let created = 0;
    const rawLines = body.split("\n");
    const nonEmpty = rawLines
      .map((line) => ({ line, trimmed: trimPara(line) }))
      .filter((r) => r.trimmed.length > 0);
    for (const fix of rows) {
      const para = nonEmpty[fix.paragraphIndex];
      if (!para) continue;
      const lead = para.line.length - para.line.replace(/^[ \t\r]+/, "").length;
      const localStart = fix.paragraphOffset - lead;
      if (localStart < 0) continue;
      const startOffset = runeLen(para.trimmed.slice(0, localStart));
      try {
        await createSuggestion(slug, chapterId, {
          kind: "suggestion",
          paragraphIndex: fix.paragraphIndex,
          startOffset,
          endOffset: startOffset + runeLen(fix.original),
          quotedText: fix.original,
          originalText: fix.original,
          replacementText: fix.replacement,
          comment: fix.message[lang],
        });
        created += 1;
      } catch {
        // Anchor moved (concurrent edit) — skip, the rest still land.
      }
    }
    setBatchBusy(false);
    setNotice(
      L(
        `${created} saran perbaikan umum dibuat.`,
        `${created} common-fix suggestion(s) created.`,
      ),
    );
    await load();
  };

  // --- Keyboard review ---------------------------------------------------------
  const onPanelKeyDown = (e: ReactKeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target.isContentEditable
    )
      return;
    const list = visible;
    if (list.length === 0) return;
    const index = list.findIndex((s) => s.id === selectedId);
    if (e.key === "j" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = list[Math.min(list.length - 1, index + 1)] ?? list[0];
      selectAndScrollCard(next.id);
      selectAndScrollHighlight(next.id);
    } else if (e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      const prev = list[Math.max(0, index - 1)] ?? list[list.length - 1];
      selectAndScrollCard(prev.id);
      selectAndScrollHighlight(prev.id);
    } else if ((e.key === "a" || e.key === "r" || e.key === "x") && isNovelAuthor) {
      const current = list[index];
      if (current && current.status === "pending") {
        e.preventDefault();
        void decide(current, e.key === "a" ? "accept" : "reject");
      }
    }
  };

  const batchGroups = useMemo(
    () =>
      suggestBatchGroups(
        pending.map((sg) => ({ id: sg.id, type: sg.kind, status: sg.status })),
        { minGroupSize: 2 },
      ).byType,
    [pending],
  );
  const proposerGroups = useMemo(() => {
    const map = new Map<string, ChapterSuggestion[]>();
    for (const sg of pending) {
      const key = sg.authorName || sg.authorId;
      map.set(key, [...(map.get(key) ?? []), sg]);
    }
    return [...map.entries()].filter(([, rows]) => rows.length >= 2);
  }, [pending]);

  const renderParagraph = (paragraph: string, paragraphIndex: number) => {
    const runes = [...paragraph];
    const spans = (spansByParagraph.get(paragraphIndex) ?? [])
      .map((s) => ({
        ...s,
        start: Math.max(0, Math.min(s.start, runes.length)),
        end: Math.max(0, Math.min(s.end, runes.length)),
      }))
      .filter((s) => s.end > s.start)
      .sort((a, b) => spanPriority(a.suggestion) - spanPriority(b.suggestion));
    const boundaries = new Set<number>([0, runes.length]);
    for (const s of spans) {
      boundaries.add(s.start);
      boundaries.add(s.end);
    }
    const points = [...boundaries].sort((a, b) => a - b);
    const nodes: ReactNode[] = [];
    for (let i = 0; i + 1 < points.length; i++) {
      const from = points[i];
      const to = points[i + 1];
      if (to <= from) continue;
      const text = runes.slice(from, to).join("");
      const covering = spans.filter((s) => s.start <= from && s.end >= to);
      const top = covering[0];
      if (!top) {
        nodes.push(<span key={i}>{text}</span>);
      } else {
        const sg = top.suggestion;
        nodes.push(
          <mark
            key={i}
            ref={(el) => {
              if (el && !highlightRefs.current.has(sg.id))
                highlightRefs.current.set(sg.id, el);
            }}
            data-suggestion-id={sg.id}
            title={`${sg.authorName} · ${sg.kind === "comment" ? L("Komentar", "Comment") : L("Saran", "Suggestion")} · ${sg.status}`}
            onClick={() => selectAndScrollCard(sg.id)}
            className={`cursor-pointer rounded-[3px] px-px ${highlightClass(sg, selectedId === sg.id)}`}
          >
            {text}
          </mark>,
        );
      }
    }
    return nodes;
  };

  const renderMentionText = (text: string) =>
    text.split(/(@[\p{L}\p{N}_][\p{L}\p{N}_ ]*)/gu).map((part, i) =>
      part.startsWith("@") && part.length > 1 ? (
        <span key={i} className="font-extrabold text-ice-deep dark:text-ice-bright">
          {part}
        </span>
      ) : (
        <span key={i}>{part}</span>
      ),
    );

  const statusLabel = (sg: ChapterSuggestion) =>
    sg.status === "pending"
      ? sg.kind === "comment"
        ? L("Komentar terbuka", "Open comment")
        : L("Menunggu", "Pending")
      : sg.status === "accepted"
        ? sg.kind === "comment"
          ? L("Selesai", "Resolved")
          : L("Diterima", "Accepted")
        : sg.status === "rejected"
          ? L("Ditolak", "Rejected")
          : L("Orphaned", "Orphaned");

  return (
    <div
      ref={panelRef}
      tabIndex={0}
      onKeyDown={onPanelKeyDown}
      aria-label={L("Mode saran editor", "Editor suggestion mode")}
      className="flex min-h-0 flex-1 flex-col bg-white outline-none dark:bg-graphite"
    >
      {/* Slim header: title · pending count · quiet actions.
          Legend + keyboard hint live in the (i) popover. */}
      <div className="relative flex items-center gap-1 border-b border-ice-deep/10 px-4 py-1.5 dark:border-white/10">
        <h2 className="min-w-0 truncate text-[15px] font-bold text-navy dark:text-white">
          {L("Mode Saran", "Suggestion Mode")}
          {chapterTitle && (
            <span className="font-medium text-ink/50 dark:text-white/50">
              {" · "}{chapterTitle}
            </span>
          )}
        </h2>
        <span className="ml-2 shrink-0 text-[13px] font-medium text-ink/55 dark:text-white/55">
          {counts.pending} {L("pending", "pending")}
          <span className="hidden sm:inline">
            {" · "}{L("Review", "Review")} {progress.percent}%
          </span>
        </span>

        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          {isNovelAuthor && pending.some((s) => s.kind === "suggestion") &&
            (confirmAcceptAll ? (
              <>
                <span className="max-w-[220px] text-[12px] font-semibold leading-tight text-ink/65 dark:text-white/65">
                  {L(
                    `Terima ${pendingTextCount} saran teks di bab ini saja? Bab lain tidak berubah.`,
                    `Accept ${pendingTextCount} text suggestion(s) in this chapter only? Other chapters won't change.`,
                  )}
                </span>
                <button
                  type="button"
                  disabled={batchBusy}
                  onClick={() => void runAcceptAll()}
                  className="min-h-[40px] rounded-lg bg-ice px-3 text-[13px] font-bold text-navy-deeper disabled:opacity-50"
                >
                  {L("Ya, terima semua di bab ini", "Yes, accept all in this chapter")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAcceptAll(false)}
                  className="min-h-[40px] rounded-lg px-2.5 text-[13px] font-semibold text-ink/60 hover:bg-ice-soft dark:text-white/60 dark:hover:bg-white/10"
                >
                  {L("Batal", "Cancel")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAcceptAll(true)}
                className="min-h-[40px] rounded-lg px-2.5 text-[13px] font-semibold text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
              >
                {L("Terima Semua di Bab Ini", "Accept All in This Chapter")}
              </button>
            ))}
          <button
            type="button"
            onClick={() => void load()}
            aria-label={L("Muat ulang", "Reload")}
            title={L("Muat ulang", "Reload")}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-base text-ink/55 hover:bg-ice-soft hover:text-ink dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <span aria-hidden="true">↻</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            aria-expanded={showLegend}
            aria-label={L("Keterangan warna & pintasan", "Highlight legend & shortcuts")}
            title={L("Keterangan warna & pintasan", "Highlight legend & shortcuts")}
            className={`flex h-10 w-10 items-center justify-center rounded-lg text-[15px] hover:bg-ice-soft dark:hover:bg-white/10 ${
              showLegend
                ? "text-ice-deep dark:text-ice-bright"
                : "text-ink/55 hover:text-ink dark:text-white/55 dark:hover:text-white"
            }`}
          >
            <span aria-hidden="true">ⓘ</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg px-2.5 text-[13px] font-semibold text-ink/70 hover:bg-ice-soft dark:text-white/70 dark:hover:bg-white/10"
            >
              {L("Tutup", "Close")} <span aria-hidden="true">✕</span>
            </button>
          )}
        </span>

        {showLegend && (
          <>
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              onClick={() => setShowLegend(false)}
              className="fixed inset-0 z-40 cursor-default"
            />
            <div className="aks-fade-in absolute right-4 top-full z-50 mt-1 w-64 rounded-xl border border-ice-deep/15 bg-white p-3.5 shadow-lift dark:border-white/15 dark:bg-graphite">
              <p className="text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-white/50">
                {L("Keterangan", "Legend")}
              </p>
              <ul className="mt-2 space-y-1.5 text-[13px] font-medium text-ink/75 dark:text-white/75">
                <li><mark className="mr-1.5 rounded-[3px] bg-[#fde047]/70 px-1 dark:bg-[#facc15]/35">Aa</mark>{L("Saran pending", "Pending suggestion")}</li>
                <li><mark className="mr-1.5 rounded-[3px] bg-ice/40 px-1">Aa</mark>{L("Komentar", "Comment")}</li>
                <li><mark className="mr-1.5 rounded-[3px] bg-emerald-300/40 px-1">Aa</mark>{L("Diterima", "Accepted")}</li>
                <li><mark className="mr-1.5 rounded-[3px] bg-slate-300/40 px-1 line-through dark:bg-white/10">Aa</mark>{L("Ditolak/orphaned", "Rejected/orphaned")}</li>
              </ul>
              <p className="mt-3 border-t border-ice-deep/10 pt-2.5 text-xs leading-relaxed text-ink/55 dark:border-white/10 dark:text-white/55">
                {L("Pilih teks untuk mengusulkan · j/k atau ↑/↓ pindah", "Select text to propose · j/k or ↑/↓ move")}
                {isNovelAuthor ? L(" · a terima · r tolak", " · a accept · r reject") : ""}
              </p>
            </div>
          </>
        )}
      </div>

      {notice && (
        <p role="status" className="mx-4 mt-3 rounded-xl bg-ice-soft px-3 py-2 text-sm font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,55%)_minmax(0,45%)] lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-none">
        {/* Chapter text with stabilo highlights */}
        <div
          className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8"
          onMouseUp={captureSelection}
          onTouchEnd={captureSelection}
        >
          {paragraphs.length === 0 ? (
            <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
              {L("Bab ini masih kosong.", "This chapter is empty.")}
            </p>
          ) : (
            <div className="mx-auto max-w-[68ch] font-reader text-[17px] leading-[1.85] text-ink/95 dark:text-white/95">
              {paragraphs.map((paragraph, i) =>
                paragraph.box ? (
                  <div
                    key={i}
                    data-para-index={i}
                    data-box="true"
                    className="mb-4 rounded-xl border border-ice-deep/20 bg-ice-soft/60 px-4 py-3 dark:border-ice-bright/25 dark:bg-ice/10"
                  >
                    {paragraph.box.title && (
                      <p className="font-display text-[15px] font-extrabold text-ice-deep dark:text-ice-bright">
                        {paragraph.box.title}
                      </p>
                    )}
                    {paragraph.box.lines.map((line, j) => (
                      <p
                        key={j}
                        className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed [overflow-wrap:anywhere]"
                      >
                        {line}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p
                    key={i}
                    data-para-index={i}
                    data-offset-base={paragraph.offsetBase}
                    className={`mb-4 whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${paragraph.alignClassName}`}
                  >
                    {renderParagraph(paragraph.text, i)}
                  </p>
                ),
              )}
            </div>
          )}
        </div>

        {/* Right anchored list */}
        <aside className="flex min-h-0 flex-col border-t border-ice-deep/15 dark:border-white/10 lg:border-l lg:border-t-0">
          <div className="flex gap-1 border-b border-ice-deep/10 px-3 dark:border-white/10" role="tablist" aria-label={L("Filter saran", "Suggestion filter")}>
            {(
              [
                ["pending", `${L("Pending", "Pending")} (${counts.pending})`],
                ["all", L("Semua", "All")],
                ["comment", L("Komentar", "Comments")],
                ["done", L("Selesai", "Done")],
              ] as [FilterTab, string][]
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={filter === tab}
                onClick={() => setFilter(tab)}
                className={`-mb-px min-h-[42px] border-b-2 px-2.5 text-[13px] transition ${
                  filter === tab
                    ? "border-ice font-bold text-ice-deep dark:text-ice-bright"
                    : "border-transparent font-medium text-ink/55 hover:text-ink dark:text-white/55 dark:hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Batch by type / proposer (author) + common fixes */}
          <div className="px-4">
            {isNovelAuthor && (batchGroups.length > 0 || proposerGroups.length > 0) && (
              <div className="border-b border-ice-deep/10 py-2.5 dark:border-white/10">
                <p className="text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-white/50">
                  {L("Batch per tipe", "Batch by type")}
                </p>
                <div className="mt-2 space-y-1.5">
                  {batchGroups.map((group) => {
                    const rows = pending.filter((sg) => sg.kind === group.type);
                    return (
                      <div key={group.key} className="flex items-center gap-1.5 text-sm">
                        <span className="min-w-0 flex-1 text-[13px] font-medium text-navy dark:text-white">
                          {group.type === "comment" ? L("Komentar", "Comments") : L("Saran teks", "Text suggestions")} · {group.count}
                        </span>
                        <button type="button" disabled={batchBusy} onClick={() => void decideBatch(rows, "accept")} className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold text-emerald-600 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-400/10">
                          {group.type === "comment" ? L("Selesaikan", "Resolve") : L("Terima", "Accept")}
                        </button>
                        <button type="button" disabled={batchBusy} onClick={() => void decideBatch(rows, "reject")} className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-400/10">
                          {L("Tolak", "Reject")}
                        </button>
                      </div>
                    );
                  })}
                  {proposerGroups.map(([name, rows]) => (
                    <div key={name} className="flex items-center gap-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-navy dark:text-white">
                        {name} · {rows.length}
                      </span>
                      <button type="button" disabled={batchBusy} onClick={() => void decideBatch(rows, "accept")} className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold text-emerald-600 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-400/10">
                        {L("Terima", "Accept")}
                      </button>
                      <button type="button" disabled={batchBusy} onClick={() => void decideBatch(rows, "reject")} className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-400/10">
                        {L("Tolak", "Reject")}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-b border-ice-deep/10 dark:border-white/10">
              <button
                type="button"
                aria-expanded={showFixes}
                onClick={() => setShowFixes((v) => !v)}
                className="flex min-h-[42px] w-full items-center gap-1.5 text-left"
              >
                <span className="text-[13px] font-semibold text-navy dark:text-white">
                  {L("Perbaikan umum", "Common fixes")}
                </span>
                <span className="text-[13px] font-medium text-ink/45 dark:text-white/45">
                  · {freshFixes.length}
                </span>
                <span aria-hidden="true" className="ml-auto text-xs text-ink/45 dark:text-white/45">{showFixes ? "▾" : "▸"}</span>
              </button>
              {showFixes && (
                <div className="space-y-1 pb-3">
                  <p className="pb-1 text-xs leading-relaxed text-ink/55 dark:text-white/55">
                    {L(
                      "Satu klik membuat saran batch (dialog, spasi ganda, kapital) untuk diputuskan penulis — teks tidak diubah langsung.",
                      "One click creates batch suggestions (dialogue, double spaces, capitalization) for the author to decide — text is never changed directly.",
                    )}
                  </p>
                  {(Object.keys(FIX_KIND_LABEL) as CommonFixKind[]).map((kind) => {
                    const rows = freshFixes.filter((f) => f.kind === kind);
                    if (rows.length === 0) return null;
                    return (
                      <div key={kind} className="flex items-center gap-1.5 text-sm">
                        <span className="min-w-0 flex-1 text-[13px] font-medium text-navy dark:text-white">
                          {FIX_KIND_LABEL[kind][lang]} · {rows.length}
                        </span>
                        <button type="button" disabled={batchBusy} onClick={() => void createFixSuggestions(kind)} className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold text-ice-deep hover:bg-ice-soft disabled:opacity-50 dark:text-ice-bright dark:hover:bg-white/10">
                          {L("Buat saran", "Create")}
                        </button>
                      </div>
                    );
                  })}
                  {freshFixes.length > 0 && (
                    <button type="button" disabled={batchBusy} onClick={() => void createFixSuggestions()} className="min-h-[38px] w-full rounded-lg bg-ice text-[13px] font-bold text-navy-deeper disabled:opacity-50">
                      {L(`Buat semua (${freshFixes.length})`, `Create all (${freshFixes.length})`)}
                    </button>
                  )}
                  {freshFixes.length === 0 && (
                    <p className="text-[13px] font-medium text-ink/55 dark:text-white/55">
                      {L("Tidak ada perbaikan umum baru.", "No new common fixes.")}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {loading ? (
              <SkeletonLines
                label={L("Memuat saran…", "Loading suggestions…")}
                lines={4}
              />
            ) : visible.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-ink/60 dark:text-white/60">
                  {filter === "pending"
                    ? L("Tidak ada yang pending.", "Nothing pending.")
                    : L("Belum ada saran di filter ini.", "No suggestions in this filter.")}
                </p>
                <p className="mx-auto mt-1.5 max-w-[36ch] text-xs leading-relaxed text-ink/45 dark:text-white/45">
                  {L("Pilih teks di kiri untuk mengusulkan saran atau komentar · j/k atau ↑/↓ pindah", "Select text on the left to propose a suggestion or comment · j/k or ↑/↓ move")}
                  {isNovelAuthor ? L(" · a terima · r tolak", " · a accept · r reject") : ""}
                </p>
              </div>
            ) : (
              visible.map((sg) => {
                const diff =
                  sg.kind === "suggestion"
                    ? wordDiff(sg.originalText || sg.quotedText, sg.replacementText)
                    : null;
                const canReply =
                  isNovelAuthor || (currentUserId !== null && sg.authorId === currentUserId);
                const replyText = replyDrafts[sg.id] ?? "";
                const mentionQuery = /@([\p{L}\p{N}_ ]*)$/u.exec(replyText)?.[1] ?? null;
                return (
                  <article
                    key={sg.id}
                    ref={(el) => {
                      if (el) cardRefs.current.set(sg.id, el);
                    }}
                    onClick={() => selectAndScrollHighlight(sg.id)}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                      selectedId === sg.id
                        ? "border-ice bg-ice-soft/60 ring-1 ring-ice dark:bg-ice/10"
                        : "border-ice-deep/15 hover:border-ice/60 dark:border-white/10"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={`rounded-full px-2 py-0.5 font-extrabold ${
                        sg.kind === "comment"
                          ? "bg-ice/30 text-ice-deep dark:text-ice-bright"
                          : "bg-[#fde047]/80 text-navy-deeper"
                      }`}>
                        {sg.kind === "comment" ? L("Komentar", "Comment") : L("Saran", "Suggestion")}
                      </span>
                      <span className="font-bold text-ink/60 dark:text-white/60">{statusLabel(sg)}</span>
                      <span className="ml-auto font-semibold text-ink/50 dark:text-white/50">
                        ¶{sg.paragraphIndex + 1}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-bold text-navy dark:text-white">
                      {sg.authorName || L("Tanpa nama", "Unnamed")}
                    </p>
                    <blockquote className="mt-1 border-l-[3px] border-ice pl-2.5 text-sm italic leading-relaxed text-ink/75 dark:text-white/75">
                      “{sg.quotedText}”
                    </blockquote>

                    {diff && (
                      <div className="mt-2 rounded-xl bg-white/70 px-2.5 py-2 text-sm leading-relaxed dark:bg-white/5">
                        <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-ink/50 dark:text-white/50">
                          Diff · +{diff.stats.addedWords} / −{diff.stats.removedWords} {L("kata", "words")}
                        </p>
                        <p className="whitespace-pre-wrap break-words">
                          {diff.segments.map((seg, i) =>
                            seg.kind === "equal" ? (
                              <span key={i}>{seg.text}</span>
                            ) : seg.kind === "removed" ? (
                              <del key={i} className="rounded-[3px] bg-red-200/70 px-px text-red-800 line-through dark:bg-red-500/25 dark:text-red-200">{seg.text}</del>
                            ) : (
                              <ins key={i} className="rounded-[3px] bg-emerald-200/80 px-px font-semibold text-emerald-900 no-underline dark:bg-emerald-400/25 dark:text-emerald-100">{seg.text}</ins>
                            ),
                          )}
                          {sg.replacementText === "" && (
                            <span className="font-bold text-red-600 dark:text-red-300"> {L("(hapus span ini)", "(delete this span)")}</span>
                          )}
                        </p>
                      </div>
                    )}
                    {sg.comment && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink/85 dark:text-white/85">
                        {renderMentionText(sg.comment)}
                      </p>
                    )}

                    {sg.replies.length > 0 && (
                      <ul className="mt-2.5 space-y-2 border-t border-ice-deep/10 pt-2.5 dark:border-white/10">
                        {sg.replies.map((reply) => (
                          <li key={reply.id} className="text-sm leading-relaxed">
                            <span className="font-extrabold text-navy dark:text-white">{reply.authorName}: </span>
                            <span className="whitespace-pre-wrap break-words text-ink/85 dark:text-white/85">
                              {renderMentionText(reply.body)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {sg.status === "pending" && isNovelAuthor && (
                      <div className="mt-3 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button type="button" disabled={busyId === sg.id} onClick={() => void decide(sg, "accept")} className="min-h-[44px] flex-1 rounded-full bg-emerald-500 px-3 text-sm font-extrabold text-white disabled:opacity-50">
                          {sg.kind === "comment" ? L("✓ Selesaikan", "✓ Resolve") : L("✓ Terima", "✓ Accept")}
                        </button>
                        <button type="button" disabled={busyId === sg.id} onClick={() => void decide(sg, "reject")} className="min-h-[44px] flex-1 rounded-full border border-red-300 px-3 text-sm font-extrabold text-red-600 disabled:opacity-50 dark:border-red-400/40 dark:text-red-300">
                          {L("Tolak", "Reject")}
                        </button>
                      </div>
                    )}
                    {sg.status === "pending" && !isNovelAuthor && (
                      <p className="mt-2 text-xs font-semibold text-ink/55 dark:text-white/55">
                        {L("Keputusan akhir di penulis novel.", "The novel author decides.")}
                      </p>
                    )}

                    {canReply && (
                      <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                        {mentionQuery !== null && participants.length > 0 && (
                          <div className="mb-1.5 flex flex-wrap gap-1">
                            {participants
                              .filter((name) =>
                                name.toLowerCase().includes(mentionQuery.trim().toLowerCase()),
                              )
                              .slice(0, 5)
                              .map((name) => (
                                <button
                                  key={name}
                                  type="button"
                                  onClick={() =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [sg.id]: replyText.replace(/@[\p{L}\p{N}_ ]*$/u, `@${name} `),
                                    }))
                                  }
                                  className="min-h-[44px] rounded-full bg-ice-soft px-2.5 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                                >
                                  @{name}
                                </button>
                              ))}
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            value={replyText}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [sg.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void submitReply(sg);
                              }
                            }}
                            placeholder={L("Balas… (@ untuk mention)", "Reply… (@ to mention)")}
                            aria-label={L("Balasan", "Reply")}
                            className="min-h-[44px] min-w-0 flex-1 rounded-full border border-ice-deep/25 bg-white px-3 text-sm font-medium text-ink outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
                          />
                          <button type="button" disabled={!replyText.trim() || busyId === sg.id} onClick={() => void submitReply(sg)} className="min-h-[44px] shrink-0 rounded-full bg-ice px-3.5 text-sm font-extrabold text-navy-deeper disabled:opacity-50">
                            {L("Kirim", "Send")}
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Selection popup: propose replacement or comment */}
      {draft && (
        <div
          role="dialog"
          aria-label={L("Usulkan saran", "Propose a suggestion")}
          className="aks-fade-in fixed z-[90] w-[320px] max-w-[calc(100vw-24px)] rounded-3xl border border-ice-deep/20 bg-white p-4 shadow-lift dark:border-white/15 dark:bg-graphite"
          style={{ left: draft.x, top: Math.max(12, draft.y) }}
        >
          <p className="max-h-16 overflow-y-auto border-l-[3px] border-[#facc15] pl-2.5 text-sm italic leading-relaxed text-ink/75 dark:text-white/75">
            “{draft.text}”
          </p>
          <div className="mt-3 flex gap-1.5">
            {(
              [
                ["suggestion", L("Pengganti", "Replacement")],
                ["comment", L("Komentar", "Comment")],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                aria-pressed={draftKind === kind}
                onClick={() => setDraftKind(kind)}
                className={`min-h-[44px] flex-1 rounded-full text-sm font-extrabold ${
                  draftKind === kind
                    ? kind === "comment"
                      ? "bg-ice text-navy-deeper"
                      : "bg-[#fde047] text-navy-deeper"
                    : "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-white/80"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {draftKind === "suggestion" ? (
            <>
              <label className="mt-3 block text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                {L("Teks pengganti (kosong = hapus)", "Replacement text (empty = delete)")}
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  rows={3}
                  autoFocus
                  className="mt-1 w-full rounded-xl border border-ice-deep/25 bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
                />
              </label>
              <label className="mt-2 block text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                {L("Catatan (opsional)", "Note (optional)")}
                <input
                  value={draftComment}
                  onChange={(e) => setDraftComment(e.target.value)}
                  placeholder={L("Kenapa diubah?", "Why this change?")}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-ice-deep/25 bg-white px-3 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
                />
              </label>
            </>
          ) : (
            <label className="mt-3 block text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
              {L("Komentar", "Comment")}
              <textarea
                value={draftComment}
                onChange={(e) => setDraftComment(e.target.value)}
                rows={3}
                autoFocus
                placeholder={L("Tulis komentar untuk span ini…", "Comment on this span…")}
                className="mt-1 w-full rounded-xl border border-ice-deep/25 bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
              />
            </label>
          )}
          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              disabled={
                draftBusy ||
                (draftKind === "suggestion" && draftText === draft.text) ||
                (draftKind === "comment" && !draftComment.trim())
              }
              onClick={() => void submitDraft()}
              className="min-h-[42px] flex-1 rounded-full bg-ice text-sm font-extrabold text-navy-deeper disabled:opacity-50"
            >
              {draftKind === "comment" ? L("Kirim komentar", "Post comment") : L("Usulkan", "Propose")}
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="min-h-[42px] rounded-full px-4 text-sm font-bold text-ink/70 hover:bg-ice-soft dark:text-white/70 dark:hover:bg-white/10"
            >
              {L("Batal", "Cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
