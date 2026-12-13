"use client";

// Studio (Maulana, 2026-12-13): the all-in-one workspace — full-screen
// writing editor page; the sidebar also carries novel switching, novel
// settings, earnings, marketplace/contracts and the other role studios.
// outside the app shell — slim top bar, left icon rail, centered
// book-like writing column, overlay chapter sidebar, right slide-over
// panels for chapter settings and Tokoh & Kata (characters/terms).
// "+ Tambah" opens a blank page + type-picker popup: Bab (publishable)
// or private Outline/Struktur/Catatan documents, or a Tokoh entry.
// Kata/Istilah is NOT a page type — it lives in the Tokoh & Kata
// panel (and @ create-new), separate from the + Tambah popup.
//
// Commands are symbol-first (Maulana: phone writers have no Ctrl):
// / = every action, @ = story bible, ` = inline format,
// ~ = dialogue/expression, ," = dialogue tags. Everything is also
// tappable (desktop rail, mobile bottom bar). Ctrl combos remain
// only as an optional desktop bonus. See lib/symbolCommands.ts.
//
// Chapter naming: [label][number] - [title], label free (default
// "Bab", suggestions Ch/Chapter/Episode/Part/Prolog/Epilog), number
// auto-filled and editable (renumber via PATCH, 409 on conflict),
// title part required to publish. Only the title part is stored.
//
// Body storage format: see lib/formatChapter.tsx (one paragraph per
// line, markdown-ish inline, [[bible:ID|Name]] tokens). The editor DOM
// is uncontrolled contentEditable; lib/writeEditor.ts converts DOM ⇄
// stored text. Autosave debounces ~1.5s; a localStorage backup guards
// unsaved work and offers restore when it differs from the server.

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Logo, LogoMark } from "@/components/Logo";
import { LoginPrompt } from "@/components/MarketplaceUi";
import { PublishDialog } from "@/components/PublishDialog";
import { StructuredDocEditor } from "@/components/StructuredDocEditor";
import { OutlineWizard, type WizardAnswers } from "@/components/OutlineWizard";
import { autofillOutline, type OutlineSources } from "@/lib/outlineAutofill";
import {
  autoLayoutGraph,
  emptyGraphNode,
  graphId,
  type ConflictGraph,
} from "@/lib/conflictGraph";
import { starterGraph } from "@/lib/conflictGraph";
import {
  parseStructuredDoc,
  serializeStructuredDoc,
  structuredWordCount,
  templateForKind,
  type StructuredDoc,
} from "@/lib/documentFormats";
import { autoPairDecision } from "@/lib/autoPair";
import { createEditorHistory } from "@/lib/editorHistory";
import { isMenuNavKey, nextMenuIndex } from "@/lib/menuNav";
import {
  isManualScrollUp,
  isWritingPosition,
  nextTypewriterPaused,
  type TypewriterPauseEvent,
} from "@/lib/typewriterPause";
import {
  detectDialogueContext,
  dialogueTags,
  filterDialogueTags,
  planDialogueTagInsert,
  quoteCommaInsertText,
  tagInsertText,
  type DialogueStage,
} from "@/lib/dialogueTags";
import {
  FORMAT_COMMANDS,
  SLASH_COMMANDS,
  TRIGGER_CHAR,
  detectSymbolTrigger,
  filterCommands,
  tildeCommands,
  tildeInsertText,
  wordBefore,
  type SymbolCommand,
  type SymbolTriggerKind,
} from "@/lib/symbolCommands";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  DEFAULT_CHAPTER_LABEL,
  FormattedBlock,
  shouldIndentParagraph,
  MAX_PARAGRAPH_CHARS,
  countWords,
  formatChapterTitle,
  longestLineLength,
  splitLongParagraphs,
  stripChapterTitlePrefix,
  stripMarkup,
  type BlockKind,
} from "@/lib/formatChapter";
import { useI18n, type Dict } from "@/lib/i18n";
import {
  BIBLE_KINDS,
  DOCUMENT_KINDS,
  createBibleEntry,
  createChapter,
  createDocument,
  deleteBibleEntry,
  deleteDocument,
  fetchBible,
  fetchDocument,
  fetchDocuments,
  fetchMyNovels,
  fetchStudioChapter,
  fetchStudioChapters,
  patchBibleEntry,
  patchChapter,
  patchDocument,
  type BibleEntry,
  type BibleKind,
  type DocumentKind,
  type NovelDocument,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import {
  EMPTY_BLOCK_HTML,
  TEXT_BOX_LABELS,
  blockToHtml,
  bodyToHtml,
  boxLineHtml,
  chatBubbleHtml,
  inlineToHtml,
  serializeEditor,
} from "@/lib/writeEditor";
import {
  serializeTextBox,
  textBoxTemplate,
  type TextBoxKind,
} from "@/lib/textBoxes";

interface WriteEditorClientProps {
  slug: string;
  /**
   * Chapter number as string, "new" (blank page + type-picker popup),
   * or "doc-<uuid>" (private outline/structure/notes document).
   */
  chapterParam: string;
}

/** What the open page is. "blank" = new page awaiting the picker. */
type PageKind = "blank" | "chapter" | "document";

interface ChapterSettings {
  isLocked: boolean;
  unlockCostCoins: number;
  isPublished: boolean;
  scheduledAt: string | null;
  authorNote: string;
  wordTarget: number;
}

const DEFAULT_SETTINGS: ChapterSettings = {
  isLocked: false,
  unlockCostCoins: 10,
  isPublished: false,
  scheduledAt: null,
  authorNote: "",
  wordTarget: 0,
};

interface LocalBackup {
  label: string;
  number: number;
  title: string;
  body: string;
  settings: ChapterSettings;
  savedAt: string;
}

interface MenuState {
  kind: SymbolTriggerKind;
  query: string;
  x: number;
  y: number;
  index: number;
  node: Text;
  start: number;
  end: number;
}

interface BibleFormState {
  id: string | null;
  kind: BibleKind;
  name: string;
  summary: string;
  details: string;
}

type LoadState = "loading" | "ready" | "error" | "notfound" | "login";
type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";
type RightPanel = "settings" | "bible" | null;

const PLACEHOLDER_TITLES = ["Tanpa Judul", "Untitled"];
const PREFS_KEY = "novelovia-write-prefs";

function bibleKindLabel(t: Dict, kind: BibleKind): string {
  return kind === "character" ? t.wrBibleKindCharacter : t.wrBibleKindTerm;
}

function documentKindLabel(t: Dict, kind: DocumentKind): string {
  switch (kind) {
    case "outline":
      return t.wrDocOutline;
    case "structure":
      return t.wrDocStructure;
    case "notes":
      return t.wrDocNotes;
  }
}

/** Fallback display title before the real one loads: proper case,
 *  never the raw slug ("pedang-langit" -> "Pedang Langit"). */
function prettifySlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function RailIcon({ path }: { path: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      {path}
    </svg>
  );
}

const ICON = {
  quote: <path d="M10 8c-3 1-5 3.5-5 7v1h5v-6H7.5C8 9 9 8.5 10 8.2zM21 8c-3 1-5 3.5-5 7v1h5v-6h-2.5c.5-1 1.5-1.5 2.5-1.8z" />,
  undo: <path d="M9 14 4 9l5-5M4 9h9a7 7 0 0 1 0 14h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9h-9a7 7 0 0 0 0 14h3" />,
  bible: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />,
  focus: <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  plus: <path d="M12 5v14M5 12h14" />,
  box: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M7 10h7M7 14h10" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
} as const;

/** Plain-text rendering of a structured doc for the preview pane. */
function structuredPreviewText(doc: StructuredDoc): string {
  const lines: string[] = [];
  const push = (label: string, value: string) => {
    if (value.trim()) lines.push(`## ${label}`, value.trim());
  };
  if (doc.format === "structure-v1") {
    const titleOf = new Map(
      doc.graph.nodes.map((n) => [n.id, n.title.trim() || n.type]),
    );
    for (const n of doc.graph.nodes) {
      push(`${n.type}: ${n.title.trim() || "-"}`, n.note);
    }
    for (const e of doc.graph.edges) {
      lines.push(
        `${titleOf.get(e.from) ?? "?"} —${e.label}→ ${titleOf.get(e.to) ?? "?"}`,
      );
    }
    return lines.join("\n");
  }
  push("Logline", doc.logline);
  push("Premise", doc.premise);
  push("Theme", doc.theme);
  push("Genre Promise", doc.genrePromise);
  push("Ending", doc.ending);
  for (const c of doc.characters) {
    push(
      c.name || "Character",
      [c.want, c.need, c.wound, c.arc].filter((v) => v.trim()).join("\n"),
    );
  }
  for (const v of doc.volumes) {
    push(
      v.title || "Volume",
      [v.act1Inciting, v.turningPoint1, v.act2RaisingStakes, v.lowestPoint, v.climax, v.resolution]
        .filter((x) => x.trim())
        .join("\n"),
    );
  }
  for (const b of doc.chapterBeats) {
    push(
      `Chapter ${b.chapter}`,
      [b.goal, b.conflict, b.change, b.closingHook]
        .filter((x) => x.trim())
        .join("\n"),
    );
  }
  return lines.join("\n");
}

export function WriteEditorClient({ slug, chapterParam }: WriteEditorClientProps) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [novelTitle, setNovelTitle] = useState(() => prettifySlug(slug));
  const [myNovels, setMyNovels] = useState<StudioNovel[]>([]);
  const [chapters, setChapters] = useState<StudioChapterMeta[]>([]);
  const [chapterNumber, setChapterNumber] = useState<number | null>(null);
  const [label, setLabel] = useState(DEFAULT_CHAPTER_LABEL);
  const [numberInput, setNumberInput] = useState("1");
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [settings, setSettings] = useState<ChapterSettings>(DEFAULT_SETTINGS);
  const [showPublish, setShowPublish] = useState(false);
  // Document pages: blank (picker) / chapter / private document.
  const [pageKind, setPageKind] = useState<PageKind>(
    chapterParam === "new"
      ? "blank"
      : chapterParam.startsWith("doc-")
        ? "document"
        : "chapter",
  );
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [documentKind, setDocumentKind] = useState<DocumentKind>("notes");
  const [documents, setDocuments] = useState<NovelDocument[]>([]);
  // Outline/structure pages edit a structured form, not free text.
  const [structuredDoc, setStructuredDoc] = useState<StructuredDoc | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [wordCount, setWordCount] = useState(0);
  const [isEmpty, setIsEmpty] = useState(true);
  const [longParagraph, setLongParagraph] = useState(false);
  const [restoreBackup, setRestoreBackup] = useState<LocalBackup | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [smartQuotes, setSmartQuotes] = useState(false);
  const [preview, setPreview] = useState<{
    body: string;
    heading: string;
    authorNote: string;
  } | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dialogueMenu, setDialogueMenu] = useState<{
    stage: DialogueStage;
    query: string;
    index: number;
    node: Text;
    replaceStart: number;
    hadSpace: boolean;
    x: number;
    y: number;
  } | null>(null);
  const dialogueDismissedRef = useRef<string | null>(null);
  const [tokenPopover, setTokenPopover] = useState<{
    entry: BibleEntry | null;
    name: string;
    x: number;
    y: number;
  } | null>(null);
  const [marks, setMarks] = useState<{
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    kind: BlockKind;
  }>({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    kind: "paragraph",
  });

  const [bibleEntries, setBibleEntries] = useState<BibleEntry[]>([]);
  const [bibleError, setBibleError] = useState(false);
  const [bibleSearch, setBibleSearch] = useState("");
  const [bibleForm, setBibleForm] = useState<BibleFormState | null>(null);
  const [bibleSaving, setBibleSaving] = useState(false);
  const [bibleFormError, setBibleFormError] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  // Always-on typewriter centering, smart-paused during manual
  // review (lib/typewriterPause.ts). No toggle UI.
  const typewriterPausedRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  const programmaticScrollAtRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const menuListRef = useRef<HTMLDivElement>(null);
  const dialogueListRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const wordTargetRef = useRef<HTMLInputElement>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const chapterNumberRef = useRef<number | null>(null);
  const pageKindRef = useRef<PageKind>("chapter");
  const documentIdRef = useRef<string | null>(null);
  const documentKindRef = useRef<DocumentKind>("notes");
  const structuredDocRef = useRef<StructuredDoc | null>(null);
  // Picker chose Tokoh: after the entry saves, leave the blank
  // page for the latest chapter (or reopen the picker if none).
  const pickerBibleReturnRef = useRef(false);
  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const backupTimerRef = useRef<number | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingMentionRef = useRef<MenuState | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const historyRef = useRef(createEditorHistory());
  const historyTimerRef = useRef<number | null>(null);
  const restoringHistoryRef = useRef(false);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [boxMenuOpen, setBoxMenuOpen] = useState(false);

  const parsedNumber = Number.parseInt(numberInput, 10);
  const displayNumber = Number.isFinite(parsedNumber) && parsedNumber > 0
    ? parsedNumber
    : (chapterNumber ?? 1);
  const cleanTitle = stripChapterTitlePrefix(title);
  const isPlaceholderTitle = PLACEHOLDER_TITLES.includes(cleanTitle);
  const headingPreview =
    pageKind === "document"
      ? title.trim() || documentKindLabel(t, documentKind)
      : pageKind === "blank"
        ? t.wrNewPageTitle
        : formatChapterTitle(
            label,
            displayNumber,
            cleanTitle && !isPlaceholderTitle ? cleanTitle : t.wrUntitled,
          );
  const readMinutes = Math.max(1, Math.round(wordCount / 200));

  const backupKeyFor = useCallback(
    (num: number | null) => `novelovia-write:${slug}:${num ?? "new"}`,
    [slug],
  );

  const serializeBody = useCallback((): string => {
    return editorRef.current ? serializeEditor(editorRef.current) : "";
  }, []);

  const updateStats = useCallback(() => {
    if (structuredDocRef.current) {
      setWordCount(structuredWordCount(structuredDocRef.current));
      setIsEmpty(false);
      setLongParagraph(false);
      return;
    }
    const body = serializeBody();
    setWordCount(
      structuredDocRef.current
        ? structuredWordCount(structuredDocRef.current)
        : countWords(body),
    );
    setIsEmpty(body.trim().length === 0);
    setLongParagraph(longestLineLength(body) > MAX_PARAGRAPH_CHARS);
  }, [serializeBody]);

  // Latest-state snapshot for timers/async saves (avoids stale closures).
  const snapshotRef = useRef({
    label,
    numberInput,
    title,
    settings,
    chapterNumber,
    pageKind,
    documentId,
    documentKind,
    structuredDoc,
  });
  snapshotRef.current = {
    label,
    numberInput,
    title,
    settings,
    chapterNumber,
    pageKind,
    documentId,
    documentKind,
    structuredDoc,
  };
  structuredDocRef.current = structuredDoc;
  pageKindRef.current = pageKind;
  documentIdRef.current = documentId;
  documentKindRef.current = documentKind;

  const writeBackup = useCallback(() => {
    if (pageKindRef.current !== "chapter") return;
    try {
      const snap = snapshotRef.current;
      const backup: LocalBackup = {
        label: snap.label,
        number: Number.parseInt(snap.numberInput, 10) || 1,
        title: snap.title,
        body: serializeBody(),
        settings: snap.settings,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(backupKeyFor(chapterNumberRef.current), JSON.stringify(backup));
    } catch {
      // Storage unavailable/full: server autosave still protects work.
    }
  }, [backupKeyFor, serializeBody]);

  const saveNowRef = useRef<
    (opts?: { publish?: boolean; unpublish?: boolean; manual?: boolean }) => Promise<boolean>
  >(async () => false);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setSaveStatus((prev) => (prev === "saving" ? prev : "dirty"));
    if (backupTimerRef.current) window.clearTimeout(backupTimerRef.current);
    backupTimerRef.current = window.setTimeout(writeBackup, 400);
    if (statsTimerRef.current) window.clearTimeout(statsTimerRef.current);
    statsTimerRef.current = window.setTimeout(updateStats, 250);
    if (!restoringHistoryRef.current) {
      if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = window.setTimeout(() => {
        historyRef.current.push(serializeBody());
        setHistoryState({
          canUndo: historyRef.current.canUndo(),
          canRedo: historyRef.current.canRedo(),
        });
      }, 700);
    }
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void saveNowRef.current();
    }, 1500);
  }, [serializeBody, updateStats, writeBackup]);

  // -------------------------------------------------------------------------
  // Load
  // -------------------------------------------------------------------------

  const load = useCallback(async () => {
    setLoadState("loading");
    setMenu(null);
    setTokenPopover(null);
    setRestoreBackup(null);
    setSaveError(null);
    setTitleError(false);
    const isNew = chapterParam === "new";
    const docId = chapterParam.startsWith("doc-")
      ? chapterParam.slice(4)
      : null;
    const num =
      isNew || docId !== null ? null : Number.parseInt(chapterParam, 10);
    if (!isNew && docId === null && (!num || num < 1)) {
      setLoadState("error");
      return;
    }
    const [novelsRes, chaptersRes, bibleRes, chapterRes, documentsRes, documentRes] =
      await Promise.allSettled([
        fetchMyNovels(),
        fetchStudioChapters(slug),
        fetchBible(slug),
        num !== null ? fetchStudioChapter(slug, num) : Promise.resolve(null),
        fetchDocuments(slug),
        docId !== null ? fetchDocument(slug, docId) : Promise.resolve(null),
      ]);
    if (
      chaptersRes.status === "rejected" &&
      chaptersRes.reason instanceof ApiError &&
      chaptersRes.reason.status === 401
    ) {
      setLoadState("login");
      return;
    }
    const chapterList = chaptersRes.status === "fulfilled" ? chaptersRes.value : [];
    setChapters(chapterList);
    if (novelsRes.status === "fulfilled") {
      setMyNovels(novelsRes.value);
      const novel = novelsRes.value.find((n) => n.slug === slug);
      setNovelTitle(novel ? novel.title : prettifySlug(slug));
    }
    // Studio landing reopens the last edited novel/chapter.
    try {
      localStorage.setItem(
        "novelovia:lastWrite",
        JSON.stringify({ slug, chapter: chapterParam }),
      );
    } catch {
      // Private mode etc.: landing falls back to most recent novel.
    }
    if (bibleRes.status === "fulfilled") {
      setBibleEntries(bibleRes.value);
      setBibleError(false);
    } else {
      setBibleEntries([]);
      setBibleError(true);
    }
    setDocuments(
      documentsRes.status === "fulfilled" ? documentsRes.value : [],
    );

    let body = "";
    let loadedLabel = DEFAULT_CHAPTER_LABEL;
    let loadedTitle = "";
    let loadedSettings = DEFAULT_SETTINGS;
    let loadedNumber: number;
    let loadedPageKind: PageKind = isNew
      ? "blank"
      : docId !== null
        ? "document"
        : "chapter";
    let loadedDocumentKind: DocumentKind = "notes";
    if (docId !== null) {
      if (documentRes.status !== "fulfilled" || !documentRes.value) {
        const reason =
          documentRes.status === "rejected" ? documentRes.reason : null;
        setLoadState(
          reason instanceof ApiError && reason.status === 404
            ? "notfound"
            : "error",
        );
        return;
      }
      const doc = documentRes.value;
      loadedTitle = doc.title;
      loadedDocumentKind = doc.kind;
      if (doc.kind === "outline" || doc.kind === "structure") {
        const parsed = parseStructuredDoc(doc.kind, doc.body);
        setStructuredDoc(parsed);
        structuredDocRef.current = parsed;
        body = "";
      } else {
        setStructuredDoc(null);
        structuredDocRef.current = null;
        body = doc.body;
      }
      loadedNumber =
        chapterList.length > 0
          ? Math.max(...chapterList.map((c) => c.number)) + 1
          : 1;
    } else if (num !== null) {
      if (chapterRes.status !== "fulfilled" || !chapterRes.value) {
        const reason = chapterRes.status === "rejected" ? chapterRes.reason : null;
        setLoadState(
          reason instanceof ApiError && reason.status === 404 ? "notfound" : "error",
        );
        return;
      }
      const chapter = chapterRes.value;
      body = chapter.body;
      loadedLabel = chapter.chapterLabel || DEFAULT_CHAPTER_LABEL;
      const stripped = stripChapterTitlePrefix(chapter.title);
      loadedTitle = PLACEHOLDER_TITLES.includes(stripped) ? "" : stripped;
      loadedSettings = {
        isLocked: chapter.isLocked,
        unlockCostCoins: chapter.unlockCostCoins,
        isPublished: chapter.isPublished,
        scheduledAt: chapter.scheduledAt,
        authorNote: chapter.authorNote,
        wordTarget: chapter.wordTarget,
      };
      loadedNumber = chapter.number;
    } else {
      loadedNumber =
        chapterList.length > 0
          ? Math.max(...chapterList.map((c) => c.number)) + 1
          : 1;
    }
    if (loadedPageKind !== "document") {
      setStructuredDoc(null);
      structuredDocRef.current = null;
    }
    chapterNumberRef.current = num;
    setChapterNumber(num);
    setPageKind(loadedPageKind);
    pageKindRef.current = loadedPageKind;
    setDocumentId(docId);
    documentIdRef.current = docId;
    setDocumentKind(loadedDocumentKind);
    documentKindRef.current = loadedDocumentKind;
    // Blank page: the type-picker popup appears immediately.
    setPickerOpen(loadedPageKind === "blank");
    setPickerError(null);
    setLabel(loadedLabel);
    setNumberInput(String(loadedNumber));
    setTitle(loadedTitle);
    setSettings(loadedSettings);
    snapshotRef.current = {
      label: loadedLabel,
      numberInput: String(loadedNumber),
      title: loadedTitle,
      settings: loadedSettings,
      chapterNumber: num,
      pageKind: loadedPageKind,
      documentId: docId,
      documentKind: loadedDocumentKind,
      structuredDoc: structuredDocRef.current,
    };
    if (editorRef.current) {
      editorRef.current.innerHTML = bodyToHtml(body, lang);
    }
    historyRef.current.reset(body);
    setHistoryState({ canUndo: false, canRedo: false });
    dirtyRef.current = false;
    setSaveStatus("idle");
    setLastSavedAt(null);
    setWordCount(countWords(body));
    setIsEmpty(body.trim().length === 0);
    setLongParagraph(longestLineLength(body) > MAX_PARAGRAPH_CHARS);

    // Local backup differing from the server copy = unsaved work.
    // (Chapters only; documents autosave straight to the server.)
    if (loadedPageKind !== "chapter") {
      setLoadState("ready");
      return;
    }
    try {
      const raw = localStorage.getItem(backupKeyFor(num));
      if (raw) {
        const backup = JSON.parse(raw) as LocalBackup;
        const differs =
          backup.body !== body ||
          stripChapterTitlePrefix(backup.title ?? "") !== loadedTitle ||
          (backup.label ?? DEFAULT_CHAPTER_LABEL) !== loadedLabel ||
          backup.number !== loadedNumber;
        if (differs && (backup.body.trim() || backup.title.trim())) {
          setRestoreBackup(backup);
        } else {
          localStorage.removeItem(backupKeyFor(num));
        }
      }
    } catch {
      // Corrupt backup: ignore it.
    }
    setLoadState("ready");
  }, [backupKeyFor, chapterParam, slug]);

  useEffect(() => {
    if (!user) return;
    const key = `${slug}/${chapterParam}`;
    if (loadedKeyRef.current === key) return;
    loadedKeyRef.current = key;
    void load();
  }, [user, slug, chapterParam, load]);

  // Editor preferences (smart quotes). Typewriter centering is
  // always on (Maulana) — no toggle anywhere.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const prefs = JSON.parse(raw) as { smartQuotes?: boolean };
        setSmartQuotes(Boolean(prefs.smartQuotes));
      }
    } catch {
      // Defaults stay off.
    }
    // Tags (<strong>/<em>/<u>) instead of styled spans; <p> blocks.
    try {
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // Older engines: serializer handles span styles too.
    }
  }, []);

  const savePrefs = useCallback((next: { smartQuotes: boolean }) => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore.
    }
  }, []);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (dirtyRef.current) e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // -------------------------------------------------------------------------
  // Save / publish
  // -------------------------------------------------------------------------

  const blockPublishForTitle = useCallback(() => {
    setRightPanel(null);
    setTitleError(true);
    setShakeKey((k) => k + 1);
    setSaveError(t.wrTitleRequired);
    setSaveStatus("error");
    titleInputRef.current?.focus();
  }, [t]);

  const doSave = useCallback(
    async (opts?: {
      publish?: boolean;
      unpublish?: boolean;
      manual?: boolean;
    }): Promise<boolean> => {
      if (loadState !== "ready") return false;
      const snap = snapshotRef.current;
      if (snap.pageKind === "blank") return false;
      if (snap.pageKind === "document") {
        // Private document: same autosave rhythm, never publishable.
        if (!snap.documentId) return false;
        const rawDocBody = snap.structuredDoc
          ? serializeStructuredDoc(snap.structuredDoc)
          : serializeBody();
        const docBody = snap.structuredDoc
          ? rawDocBody
          : splitLongParagraphs(rawDocBody);
        const docTitle = snap.title.trim();
        setSaveStatus("saving");
        setSaveError(null);
        try {
          const savedDoc = await patchDocument(slug, snap.documentId, {
            kind: snap.documentKind,
            title: docTitle,
            body: docBody,
          });
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === savedDoc.id ? { ...savedDoc, body: "" } : d,
            ),
          );
          setLastSavedAt(new Date());
          const nowSnap = snapshotRef.current;
          const currentBody = nowSnap.structuredDoc
            ? serializeStructuredDoc(nowSnap.structuredDoc)
            : serializeBody();
          if (currentBody === rawDocBody && nowSnap.title === snap.title) {
            dirtyRef.current = false;
            setSaveStatus("saved");
          } else {
            setSaveStatus("dirty");
            if (autosaveTimerRef.current)
              window.clearTimeout(autosaveTimerRef.current);
            autosaveTimerRef.current = window.setTimeout(() => {
              void saveNowRef.current();
            }, 1500);
          }
          return true;
        } catch {
          setSaveStatus("error");
          setSaveError(t.wrSaveError);
          return false;
        }
      }
      const number = Number.parseInt(snap.numberInput, 10);
      if (!Number.isInteger(number) || number < 1) {
        setSaveError(t.wrNumberInvalid);
        setSaveStatus("error");
        return false;
      }
      const cleanSnapTitle = stripChapterTitlePrefix(snap.title);
      const hasRealTitle =
        cleanSnapTitle.length > 0 && !PLACEHOLDER_TITLES.includes(cleanSnapTitle);
      const wantPublish = opts?.publish
        ? true
        : opts?.unpublish
          ? false
          : snap.settings.isPublished;
      if (wantPublish && !hasRealTitle) {
        blockPublishForTitle();
        return false;
      }
      const rawBody = serializeBody();
      const bodyToSave = splitLongParagraphs(rawBody);
      const currentNumber = chapterNumberRef.current;
      if (currentNumber === null && stripMarkup(rawBody.split("\n")[0] ?? "") === "" && countWords(rawBody) === 0) {
        // No draft row yet and nothing written: wait for real content.
        if (opts?.manual || opts?.publish) {
          setSaveError(t.wrNeedBody);
          setSaveStatus("error");
        }
        return false;
      }
      const titleToSave = hasRealTitle ? cleanSnapTitle : t.wrUntitled;
      const cleanLabel = snap.label.trim() || DEFAULT_CHAPTER_LABEL;
      setSaveStatus("saving");
      setSaveError(null);
      try {
        let saved: StudioChapterMeta;
        if (currentNumber === null) {
          const created = await createChapter(slug, {
            number,
            chapterLabel: cleanLabel,
            title: titleToSave,
            body: bodyToSave,
            isLocked: snap.settings.isLocked,
            isPublished: false,
            unlockCostCoins: snap.settings.unlockCostCoins,
          });
          chapterNumberRef.current = created.number;
          setChapterNumber(created.number);
          loadedKeyRef.current = `${slug}/${created.number}`;
          try {
            localStorage.removeItem(backupKeyFor(null));
          } catch {
            // Ignore.
          }
          router.replace(`/studio/write/${slug}/${created.number}`);
          // Persist settings the create contract may not carry.
          saved = await patchChapter(slug, created.number, {
            chapterLabel: cleanLabel,
            title: titleToSave,
            body: bodyToSave,
            isLocked: snap.settings.isLocked,
            unlockCostCoins: snap.settings.unlockCostCoins,
            isPublished: wantPublish,
            authorNote: snap.settings.authorNote,
            wordTarget: snap.settings.wordTarget,
            scheduledAt: snap.settings.scheduledAt,
          });
        } else {
          saved = await patchChapter(slug, currentNumber, {
            ...(number !== currentNumber ? { number } : {}),
            chapterLabel: cleanLabel,
            title: titleToSave,
            body: bodyToSave,
            isLocked: snap.settings.isLocked,
            unlockCostCoins: snap.settings.unlockCostCoins,
            isPublished: wantPublish,
            authorNote: snap.settings.authorNote,
            wordTarget: snap.settings.wordTarget,
            scheduledAt: snap.settings.scheduledAt,
          });
          if (saved.number !== currentNumber) {
            chapterNumberRef.current = saved.number;
            setChapterNumber(saved.number);
            loadedKeyRef.current = `${slug}/${saved.number}`;
            router.replace(`/studio/write/${slug}/${saved.number}`);
          }
        }
        setChapters((prev) => {
          const rest = prev.filter(
            (c) => c.number !== currentNumber && c.number !== saved.number,
          );
          return [...rest, saved].sort((a, b) => a.number - b.number);
        });
        if (wantPublish !== snap.settings.isPublished) {
          setSettings((prev) => ({ ...prev, isPublished: wantPublish }));
        }
        setLastSavedAt(new Date());
        // Changed again while saving? Stay dirty and reschedule.
        const nowSnap = snapshotRef.current;
        const unchanged =
          serializeBody() === rawBody &&
          nowSnap.title === snap.title &&
          nowSnap.label === snap.label &&
          nowSnap.numberInput === snap.numberInput &&
          JSON.stringify(nowSnap.settings) ===
            JSON.stringify({ ...snap.settings, isPublished: wantPublish });
        if (unchanged) {
          dirtyRef.current = false;
          setSaveStatus("saved");
          try {
            localStorage.removeItem(backupKeyFor(chapterNumberRef.current));
          } catch {
            // Ignore.
          }
        } else {
          setSaveStatus("dirty");
          if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = window.setTimeout(() => {
            void saveNowRef.current();
          }, 1500);
        }
        return true;
      } catch (err) {
        setSaveStatus("error");
        setSaveError(
          err instanceof ApiError && err.status === 409
            ? t.wrNumberConflict
            : t.wrSaveError,
        );
        writeBackup();
        return false;
      }
    },
    [backupKeyFor, blockPublishForTitle, loadState, router, serializeBody, slug, t, writeBackup],
  );

  const saveNow = useCallback(
    async (opts?: {
      publish?: boolean;
      unpublish?: boolean;
      manual?: boolean;
    }): Promise<boolean> => {
      if (saveInFlightRef.current) {
        const ok = await saveInFlightRef.current;
        if (!ok) return false;
        if (!dirtyRef.current && !opts?.publish && !opts?.unpublish) return true;
      }
      const promise = doSave(opts);
      saveInFlightRef.current = promise;
      try {
        return await promise;
      } finally {
        if (saveInFlightRef.current === promise) saveInFlightRef.current = null;
      }
    },
    [doSave],
  );
  saveNowRef.current = saveNow;

  const publishToggle = useCallback(async () => {
    if (pageKindRef.current !== "chapter") return;
    if (settings.isPublished) {
      await saveNow({ unpublish: true, manual: true });
    } else {
      // Explicit free/locked + author-set price dialog first.
      setShowPublish(true);
    }
  }, [saveNow, settings.isPublished]);

  const confirmPublish = useCallback(
    (locked: boolean, price: number) => {
      setShowPublish(false);
      setSettings((prev) => ({ ...prev, isLocked: locked, unlockCostCoins: price }));
      snapshotRef.current = {
        ...snapshotRef.current,
        settings: {
          ...snapshotRef.current.settings,
          isLocked: locked,
          unlockCostCoins: price,
        },
      };
      void saveNow({ publish: true, manual: true });
    },
    [saveNow],
  );

  const openBibleForm = useCallback(
    (preset?: { kind?: BibleKind; name?: string; entry?: BibleEntry }) => {
      setBibleFormError(null);
      if (preset?.entry) {
        setBibleForm({
          id: preset.entry.id,
          kind: preset.entry.kind,
          name: preset.entry.name,
          summary: preset.entry.summary,
          details: preset.entry.details,
        });
      } else {
        setBibleForm({
          id: null,
          kind: preset?.kind ?? "character",
          name: preset?.name ?? "",
          summary: "",
          details: "",
        });
      }
      setRightPanel("bible");
    },
    [],
  );

  const goToPage = useCallback(
    async (target: number | "new" | string) => {
      const current = chapterNumberRef.current;
      if (typeof target === "number" && target === current && pageKindRef.current === "chapter") {
        setSidebarOpen(false);
        return;
      }
      if (
        typeof target === "string" &&
        target === `doc-${documentIdRef.current}` &&
        pageKindRef.current === "document"
      ) {
        setSidebarOpen(false);
        return;
      }
      if (target === "new" && pageKindRef.current === "blank") {
        setSidebarOpen(false);
        setPickerOpen(true);
        return;
      }
      if (dirtyRef.current) {
        const ok = await saveNow({ manual: true });
        if (!ok) return; // Stay; error banner explains why.
      }
      setSidebarOpen(false);
      router.push(`/studio/write/${slug}/${target}`);
    },
    [router, saveNow, slug],
  );

  const goToChapter = useCallback(
    (target: number | "new") => goToPage(target),
    [goToPage],
  );

  // "+ Tambah": immediately a new blank page; the popup asks what it
  // becomes (Bab / Outline / Struktur Konflik / Catatan / Tokoh).
  // Kata/Istilah deliberately absent — managed in Tokoh & Kata panel.
  const chooseNewPage = useCallback(
    async (choice: "chapter" | DocumentKind | "character") => {
      if (pickerBusy) return;
      if (choice === "chapter") {
        setStructuredDoc(null);
        structuredDocRef.current = null;
        setPickerOpen(false);
        setPageKind("chapter");
        pageKindRef.current = "chapter";
        window.setTimeout(() => titleInputRef.current?.focus(), 50);
        return;
      }
      if (choice === "outline") {
        // Guided setup first; blank outline stays one tap away
        // inside the wizard (Maulana: fill needs, outline auto-fills).
        setPickerOpen(false);
        setWizardOpen(true);
        return;
      }
      if (choice === "character") {
        pickerBibleReturnRef.current = true;
        setPickerOpen(false);
        openBibleForm({ kind: choice });
        return;
      }
      setPickerBusy(true);
      setPickerError(null);
      try {
        // Outline goes through the guided wizard above; here only
        // Struktur Konflik (starter graph) and Catatan (free text).
        const template =
          choice === "structure"
            ? {
                format: "structure-v1" as const,
                graph: starterGraph({
                  conflict: t.wrGraphStarterConflict,
                  clue: t.wrGraphStarterClue,
                  revelation: t.wrGraphStarterRevelation,
                }),
              }
            : null;
        const doc = await createDocument(slug, {
          kind: choice,
          title: documentKindLabel(t, choice),
          body: template ? serializeStructuredDoc(template) : "",
        });
        setStructuredDoc(template);
        structuredDocRef.current = template;
        setDocuments((prev) => [{ ...doc, body: "" }, ...prev]);
        setPageKind("document");
        pageKindRef.current = "document";
        setDocumentId(doc.id);
        documentIdRef.current = doc.id;
        setDocumentKind(doc.kind);
        documentKindRef.current = doc.kind;
        setTitle(doc.title);
        setPickerOpen(false);
        loadedKeyRef.current = `${slug}/doc-${doc.id}`;
        router.replace(`/studio/write/${slug}/doc-${doc.id}`);
        window.setTimeout(() => titleInputRef.current?.focus(), 50);
      } catch {
        setPickerError(t.wrDocCreateError);
      } finally {
        setPickerBusy(false);
      }
    },
    [openBibleForm, pickerBusy, router, slug, t],
  );

  // Sources for outline auto-fill: novel metadata + Tokoh/Kata +
  // Struktur Konflik graph (fetched fresh so re-sync sees latest).
  const outlineSources = useCallback(
    async (wizard?: WizardAnswers): Promise<OutlineSources> => {
      const novel = myNovels.find((n) => n.slug === slug);
      let graph: ConflictGraph | null = null;
      const structureMeta = documents.find((d) => d.kind === "structure");
      if (structureMeta) {
        try {
          const structureDoc = await fetchDocument(slug, structureMeta.id);
          const parsed = parseStructuredDoc("structure", structureDoc.body);
          if (parsed.format === "structure-v1") graph = parsed.graph;
        } catch {
          graph = null;
        }
      }
      return {
        novel: novel
          ? { title: novel.title, genre: novel.genre, synopsis: novel.synopsis }
          : undefined,
        characters: bibleEntries
          .filter((e) => e.kind === "character")
          .map((e) => ({ name: e.name, summary: e.summary, details: e.details })),
        terms: bibleEntries
          .filter((e) => e.kind === "term")
          .map((e) => ({ name: e.name })),
        graph,
        wizard,
      };
    },
    [bibleEntries, documents, myNovels, slug],
  );

  const finishWizard = useCallback(
    async (answers: WizardAnswers) => {
      if (pickerBusy) return;
      setPickerBusy(true);
      setPickerError(null);
      try {
        // 1) Tokoh from the wizard become Tokoh entries (@-mentionable).
        const known = new Set(
          bibleEntries
            .filter((e) => e.kind === "character")
            .map((e) => e.name.trim().toLowerCase()),
        );
        for (const character of answers.characters) {
          if (known.has(character.name.trim().toLowerCase())) continue;
          const saved = await createBibleEntry(slug, {
            kind: "character",
            name: character.name,
            summary: character.want,
            details: character.arc,
          });
          setBibleEntries((prev) => [...prev, saved]);
        }
        // 2) Conflict nodes join (or create) the Struktur Konflik graph.
        let graph: ConflictGraph | null = null;
        if (answers.nodes.length > 0) {
          const structureMeta = documents.find((d) => d.kind === "structure");
          let existing: ConflictGraph = { nodes: [], edges: [] };
          if (structureMeta) {
            const structureDoc = await fetchDocument(slug, structureMeta.id);
            const parsed = parseStructuredDoc("structure", structureDoc.body);
            if (parsed.format === "structure-v1") existing = parsed.graph;
          }
          const fresh = answers.nodes.map((node, i) =>
            emptyGraphNode(node.type, 40 + i * 266, 320, node.title),
          );
          const chain = fresh.slice(1).map((node, i) => ({
            id: graphId("e"),
            from: fresh[i].id,
            to: node.id,
            label: "leads" as const,
          }));
          graph = {
            nodes: autoLayoutGraph({
              nodes: [...existing.nodes, ...fresh],
              edges: [...existing.edges, ...chain],
            }),
            edges: [...existing.edges, ...chain],
          };
          const body = serializeStructuredDoc({
            format: "structure-v1",
            graph,
          });
          if (structureMeta) {
            await patchDocument(slug, structureMeta.id, { body });
          } else {
            const created = await createDocument(slug, {
              kind: "structure",
              title: documentKindLabel(t, "structure"),
              body,
            });
            setDocuments((prev) => [{ ...created, body: "" }, ...prev]);
          }
        }
        // 3) Outline auto-fills from everything; merge if already open.
        const sources = await outlineSources(answers);
        if (graph) sources.graph = graph;
        const current = structuredDocRef.current;
        if (
          pageKindRef.current === "document" &&
          documentKindRef.current === "outline" &&
          current?.format === "outline-v1"
        ) {
          const merged = autofillOutline(current, sources);
          setStructuredDoc(merged);
          structuredDocRef.current = merged;
          setWizardOpen(false);
          markDirty();
          return;
        }
        const template = templateForKind("outline");
        if (template.format !== "outline-v1") return;
        const filled = autofillOutline(template, sources);
        const doc = await createDocument(slug, {
          kind: "outline",
          title: documentKindLabel(t, "outline"),
          body: serializeStructuredDoc(filled),
        });
        setStructuredDoc(filled);
        structuredDocRef.current = filled;
        setDocuments((prev) => [{ ...doc, body: "" }, ...prev]);
        setPageKind("document");
        pageKindRef.current = "document";
        setDocumentId(doc.id);
        documentIdRef.current = doc.id;
        setDocumentKind("outline");
        documentKindRef.current = "outline";
        setTitle(doc.title);
        setWizardOpen(false);
        loadedKeyRef.current = `${slug}/doc-${doc.id}`;
        router.replace(`/studio/write/${slug}/doc-${doc.id}`);
      } catch {
        setPickerError(t.wrDocCreateError);
      } finally {
        setPickerBusy(false);
      }
    },
    [bibleEntries, documents, markDirty, outlineSources, pickerBusy, router, slug, t],
  );

  const directOutline = useCallback(async () => {
    if (pickerBusy) return;
    setPickerBusy(true);
    setPickerError(null);
    try {
      const template = templateForKind("outline");
      const doc = await createDocument(slug, {
        kind: "outline",
        title: documentKindLabel(t, "outline"),
        body: serializeStructuredDoc(template),
      });
      setStructuredDoc(template);
      structuredDocRef.current = template;
      setDocuments((prev) => [{ ...doc, body: "" }, ...prev]);
      setPageKind("document");
      pageKindRef.current = "document";
      setDocumentId(doc.id);
      documentIdRef.current = doc.id;
      setDocumentKind("outline");
      documentKindRef.current = "outline";
      setTitle(doc.title);
      setWizardOpen(false);
      loadedKeyRef.current = `${slug}/doc-${doc.id}`;
      router.replace(`/studio/write/${slug}/doc-${doc.id}`);
    } catch {
      setPickerError(t.wrDocCreateError);
    } finally {
      setPickerBusy(false);
    }
  }, [pickerBusy, router, slug, t]);

  const resyncOutline = useCallback(async () => {
    const current = structuredDocRef.current;
    if (!current || current.format !== "outline-v1") return;
    const merged = autofillOutline(current, await outlineSources());
    setStructuredDoc(merged);
    structuredDocRef.current = merged;
    markDirty();
  }, [markDirty, outlineSources]);

  const cancelNewPage = useCallback(() => {
    setPickerOpen(false);
    if (chapters.length > 0) {
      const latest = [...chapters].sort((a, b) => b.number - a.number)[0];
      void goToPage(latest.number);
    } else {
      // Nothing to go back to: the blank page becomes a chapter draft.
      setPageKind("chapter");
      pageKindRef.current = "chapter";
    }
  }, [chapters, goToPage]);

  const removeCurrentDocument = useCallback(async () => {
    const id = documentIdRef.current;
    if (!id) return;
    const name = title.trim() || documentKindLabel(t, documentKindRef.current);
    if (!window.confirm(t.wrDocDeleteConfirm.replace("{title}", name))) return;
    try {
      await deleteDocument(slug, id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      dirtyRef.current = false;
      if (chapters.length > 0) {
        const latest = [...chapters].sort((a, b) => b.number - a.number)[0];
        router.replace(`/studio/write/${slug}/${latest.number}`);
      } else {
        router.replace(`/studio/write/${slug}/new`);
      }
    } catch {
      setSaveStatus("error");
      setSaveError(t.wrSaveError);
    }
  }, [chapters, router, slug, t, title]);

  const applyRestore = useCallback(() => {
    if (!restoreBackup) return;
    setLabel(restoreBackup.label || DEFAULT_CHAPTER_LABEL);
    setNumberInput(String(restoreBackup.number || displayNumber));
    setTitle(stripChapterTitlePrefix(restoreBackup.title ?? ""));
    setSettings({ ...DEFAULT_SETTINGS, ...restoreBackup.settings });
    if (editorRef.current) {
      editorRef.current.innerHTML = bodyToHtml(restoreBackup.body, lang);
    }
    setRestoreBackup(null);
    updateStats();
    markDirty();
  }, [displayNumber, markDirty, restoreBackup, updateStats]);

  const discardRestore = useCallback(() => {
    try {
      localStorage.removeItem(backupKeyFor(chapterNumberRef.current));
    } catch {
      // Ignore.
    }
    setRestoreBackup(null);
  }, [backupKeyFor]);

  // -------------------------------------------------------------------------
  // Editor DOM helpers
  // -------------------------------------------------------------------------

  const focusEditor = useCallback(() => {
    editorRef.current?.focus();
  }, []);

  const currentBlock = useCallback((): HTMLElement | null => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel?.anchorNode) return null;
    let node: Node | null = sel.anchorNode;
    if (node === editor) {
      const child = editor.childNodes[Math.min(sel.anchorOffset, editor.childNodes.length - 1)];
      return child instanceof HTMLElement ? child : null;
    }
    while (node && node.parentNode !== editor) node = node.parentNode;
    return node instanceof HTMLElement ? node : null;
  }, []);

  const caretOffsetInBlock = useCallback((block: HTMLElement): number => {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return 0;
    const range = sel.getRangeAt(0).cloneRange();
    range.selectNodeContents(block);
    range.setEnd(sel.anchorNode as Node, sel.anchorOffset);
    return range.toString().length;
  }, []);

  const placeCaret = useCallback((block: HTMLElement, offset: number) => {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    let remaining = offset;
    let placed = false;
    const walk = (node: Node): boolean => {
      if (node.nodeType === 3) {
        const len = node.textContent?.length ?? 0;
        if (remaining <= len) {
          range.setStart(node, remaining);
          return true;
        }
        remaining -= len;
        return false;
      }
      if (node instanceof HTMLElement && node.dataset.bibleId) {
        const len = node.textContent?.length ?? 0;
        if (remaining <= len) {
          range.setStartAfter(node);
          return true;
        }
        remaining -= len;
        return false;
      }
      for (const child of Array.from(node.childNodes)) {
        if (walk(child)) return true;
      }
      return false;
    };
    placed = walk(block);
    if (!placed) {
      range.selectNodeContents(block);
      range.collapse(false);
    } else {
      range.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    editorRef.current?.focus();
  }, []);

  // Bring the caret back into the editor before any toolbar command.
  // Block commands used to silently no-op when the selection was
  // outside the editor (title field focused, editor never focused,
  // tap after blur) while inline exec() restored it — that is why
  // only bold/italic/underline appeared to work. Every command now
  // goes through here first. Returns true when a caret is in place.
  const restoreSelection = useCallback((): boolean => {
    const editor = editorRef.current;
    if (!editor) return false;
    editor.focus();
    const sel = window.getSelection();
    if (sel?.anchorNode && editor.contains(sel.anchorNode)) return true;
    const saved = savedRangeRef.current;
    if (saved && editor.contains(saved.startContainer)) {
      sel?.removeAllRanges();
      sel?.addRange(saved.cloneRange());
      return true;
    }
    const last = editor.lastElementChild;
    if (last instanceof HTMLElement && last.dataset.kind !== "divider") {
      placeCaret(last, (last.textContent ?? "").length);
      return true;
    }
    const p = document.createElement("p");
    p.dataset.kind = "paragraph";
    p.innerHTML = "<br>";
    editor.appendChild(p);
    placeCaret(p, 0);
    return true;
  }, [placeCaret]);

  // Current block, restoring the selection first; never null while
  // the editor exists, so toolbar commands always have a target.
  const ensureBlock = useCallback((): HTMLElement | null => {
    restoreSelection();
    const block = currentBlock();
    if (block) return block;
    const editor = editorRef.current;
    if (!editor) return null;
    const last = editor.lastElementChild;
    if (last instanceof HTMLElement) return last;
    const p = document.createElement("p");
    p.dataset.kind = "paragraph";
    p.innerHTML = "<br>";
    editor.appendChild(p);
    placeCaret(p, 0);
    return p;
  }, [currentBlock, placeCaret, restoreSelection]);

  const convertBlock = useCallback(
    (block: HTMLElement, kind: BlockKind): HTMLElement => {
      if (block.dataset.kind === kind) return block;
      const tag =
        kind === "heading"
          ? "h2"
          : kind === "quote"
            ? "blockquote"
            : kind === "divider"
              ? "div"
              : "p";
      const next = document.createElement(tag);
      next.dataset.kind = kind;
      if (kind === "divider") {
        next.className = "nv-divider";
        next.contentEditable = "false";
        next.setAttribute("aria-hidden", "true");
        next.textContent = "❦";
      } else if (block.dataset.kind === "divider") {
        next.innerHTML = "<br>";
      } else {
        while (block.firstChild) next.appendChild(block.firstChild);
        if (!next.firstChild) next.innerHTML = "<br>";
      }
      block.replaceWith(next);
      return next;
    },
    [],
  );

  const setBlockKind = useCallback(
    (kind: BlockKind) => {
      const editor = editorRef.current;
      if (!editor || !restoreSelection()) return;
      const sel = window.getSelection();
      if (!sel?.rangeCount) return;
      const range = sel.getRangeAt(0);
      const blocks = Array.from(editor.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && range.intersectsNode(child),
      );
      const fallback = ensureBlock();
      const targets = blocks.length > 0 ? blocks : fallback ? [fallback] : [];
      if (targets.length === 0) return;
      const first = targets[0];
      const offset = caretOffsetInBlock(first);
      let convertedFirst: HTMLElement | null = null;
      for (const block of targets) {
        if (block.classList.contains("nv-box")) continue;
        if (block.dataset.kind === "divider" && kind !== "paragraph") continue;
        const converted = convertBlock(block, kind);
        if (!convertedFirst) convertedFirst = converted;
      }
      if (convertedFirst && kind !== "divider") placeCaret(convertedFirst, offset);
      markDirty();
    },
    [caretOffsetInBlock, convertBlock, ensureBlock, markDirty, placeCaret, restoreSelection],
  );

  const insertDivider = useCallback(() => {
    const block = ensureBlock();
    if (!block) return;
    const isEmptyBlock = (block.textContent ?? "").trim().length === 0;
    const divider = isEmptyBlock
      ? convertBlock(block, "divider")
      : (() => {
          const el = document.createElement("div");
          el.dataset.kind = "divider";
          el.className = "nv-divider";
          el.contentEditable = "false";
          el.setAttribute("aria-hidden", "true");
          el.textContent = "❦";
          block.after(el);
          return el;
        })();
    const next = document.createElement("p");
    next.dataset.kind = "paragraph";
    next.innerHTML = "<br>";
    divider.after(next);
    placeCaret(next, 0);
    markDirty();
  }, [convertBlock, ensureBlock, markDirty, placeCaret]);

  const exec = useCallback(
    (command: string) => {
      if (command === "undo" || command === "redo") {
        // Own snapshot history: the native undo stack breaks after
        // our DOM manipulations, which made the icons look dead.
        if (historyTimerRef.current) {
          window.clearTimeout(historyTimerRef.current);
          historyTimerRef.current = null;
          historyRef.current.push(serializeBody());
        }
        const state =
          command === "undo" ? historyRef.current.undo() : historyRef.current.redo();
        setHistoryState({
          canUndo: historyRef.current.canUndo(),
          canRedo: historyRef.current.canRedo(),
        });
        if (state === null || !editorRef.current) return;
        restoringHistoryRef.current = true;
        editorRef.current.innerHTML = bodyToHtml(state, lang);
        const last = editorRef.current.lastElementChild;
        if (last instanceof HTMLElement && last.dataset.kind !== "divider") {
          placeCaret(last, (last.textContent ?? "").length);
        } else {
          focusEditor();
        }
        markDirty();
        restoringHistoryRef.current = false;
        updateStats();
        return;
      }
      if (!restoreSelection()) return;
      try {
        document.execCommand(command);
      } catch {
        // Unsupported command: ignore.
      }
      markDirty();
    },
    [focusEditor, markDirty, placeCaret, restoreSelection, serializeBody, updateStats],
  );

  const moveBlock = useCallback(
    (direction: -1 | 1) => {
      const block = ensureBlock();
      if (!block) return;
      const sibling =
        direction === -1 ? block.previousElementSibling : block.nextElementSibling;
      if (!(sibling instanceof HTMLElement)) return;
      const offset = caretOffsetInBlock(block);
      if (direction === -1) sibling.before(block);
      else sibling.after(block);
      placeCaret(block, offset);
      markDirty();
    },
    [caretOffsetInBlock, ensureBlock, markDirty, placeCaret],
  );

  const duplicateBlock = useCallback(() => {
    const block = ensureBlock();
    if (!block) return;
    const offset = caretOffsetInBlock(block);
    const clone = block.cloneNode(true) as HTMLElement;
    block.after(clone);
    placeCaret(clone, offset);
    markDirty();
  }, [caretOffsetInBlock, currentBlock, markDirty, placeCaret]);

  const insertTokenAtRange = useCallback(
    (range: Range, entry: BibleEntry) => {
      range.deleteContents();
      const token = document.createElement("span");
      token.className = "nv-bible-token";
      token.contentEditable = "false";
      token.dataset.bibleId = entry.id;
      token.dataset.bibleName = entry.name;
      token.textContent = entry.name;
      const space = document.createTextNode(" ");
      range.insertNode(space);
      range.insertNode(token);
      const sel = window.getSelection();
      const caret = document.createRange();
      caret.setStartAfter(space);
      caret.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(caret);
      focusEditor();
      markDirty();
    },
    [focusEditor, markDirty],
  );

  const insertToken = useCallback(
    (entry: BibleEntry) => {
      const editor = editorRef.current;
      if (!editor) return;
      let range = savedRangeRef.current?.cloneRange() ?? null;
      if (!range || !editor.contains(range.startContainer)) {
        const block = editor.lastElementChild;
        if (!(block instanceof HTMLElement) || block.dataset.kind === "divider") {
          const p = document.createElement("p");
          p.dataset.kind = "paragraph";
          p.innerHTML = "<br>";
          editor.appendChild(p);
          range = document.createRange();
          range.setStart(p, 0);
          range.collapse(true);
        } else {
          range = document.createRange();
          range.selectNodeContents(block);
          range.collapse(false);
        }
      }
      insertTokenAtRange(range, entry);
    },
    [insertTokenAtRange],
  );

  // -------------------------------------------------------------------------
  // @-mention + slash menus
  // -------------------------------------------------------------------------

  // Symbol command catalogs (lib/symbolCommands.ts). Labels resolve
  // through i18n; dialogue-tag labels are the tag word itself.
  const commandLabel = useCallback(
    (cmd: SymbolCommand): string => {
      if (cmd.labelKey.startsWith("tag:")) return cmd.labelKey.slice(4);
      const value = (t as unknown as Record<string, string>)[cmd.labelKey];
      const base = value ?? cmd.aliases[0];
      // Tokoh/Kata creation commands read clearer with their home named.
      if (["character", "term"].includes(cmd.id)) {
        return `${base} — ${t.wrBible}`;
      }
      return base;
    },
    [t],
  );

  const menuCommands = useMemo((): SymbolCommand[] => {
    if (!menu || menu.kind === "mention") return [];
    if (menu.kind === "slash") return filterCommands(SLASH_COMMANDS, menu.query);
    if (menu.kind === "format") return filterCommands(FORMAT_COMMANDS, menu.query);
    return filterCommands(tildeCommands(dialogueTags(lang)), menu.query);
  }, [lang, menu]);

  const mentionOptions = useMemo((): ({ type: "entry"; entry: BibleEntry } | { type: "create"; name: string; kind: BibleKind })[] => {
    if (!menu || menu.kind !== "mention") return [];
    const q = menu.query.toLowerCase();
    const matches: ({ type: "entry"; entry: BibleEntry } | { type: "create"; name: string; kind: BibleKind })[] =
      bibleEntries
        .filter((entry) => !q || entry.name.toLowerCase().includes(q))
        .slice(0, 8)
        .map((entry) => ({ type: "entry" as const, entry }));
    const exact = bibleEntries.some(
      (entry) => entry.name.toLowerCase() === q && q.length > 0,
    );
    if (menu.query.trim() && !exact) {
      matches.push(
        { type: "create", name: menu.query.trim(), kind: "character" },
        { type: "create", name: menu.query.trim(), kind: "term" },
      );
    }
    return matches;
  }, [bibleEntries, menu]);

  const commandDesc = useCallback(
    (cmd: SymbolCommand): string | null => {
      if (!cmd.descKey) return null;
      return (t as unknown as Record<string, string>)[cmd.descKey] ?? null;
    },
    [t],
  );

  const groupLabel = useCallback(
    (group: SymbolCommand["group"]): string =>
      ({
        format: t.wrGroupFormat,
        chapter: t.wrGroupChapter,
        bible: t.wrGroupBible,
        app: t.wrGroupApp,
        dialog: t.wrGroupDialog,
        tag: t.wrGroupTag,
        insert: t.wrGroupInsert,
        box: t.wrGroupBox,
      })[group],
    [t],
  );

  // Keep the highlighted menu item scrolled into view (arrows, Page
  // keys, Home/End) — the list is taller than the popover.
  useEffect(() => {
    if (!menu) return;
    menuListRef.current
      ?.querySelector<HTMLElement>(`[data-menu-index="${menu.index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [menu]);

  useEffect(() => {
    if (!dialogueMenu) return;
    dialogueListRef.current
      ?.querySelector<HTMLElement>(`[data-menu-index="${dialogueMenu.index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [dialogueMenu]);

  const openMenuAtCaret = useCallback(
    (kind: MenuState["kind"], query: string, node: Text, start: number, end: number) => {
      const range = document.createRange();
      range.setStart(node, end);
      range.collapse(true);
      let rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0 && node.parentElement) {
        rect = node.parentElement.getBoundingClientRect();
      }
      const x = Math.max(8, Math.min(rect.left, window.innerWidth - 328));
      const below = rect.bottom + 6;
      const y = below > window.innerHeight - 300 ? Math.max(8, rect.top - 290) : below;
      setMenu((prev) => ({
        kind,
        query,
        x,
        y,
        index:
          prev && prev.kind === kind && prev.query === query
            ? Math.min(prev.index, 20)
            : 0,
        node,
        start,
        end,
      }));
    },
    [],
  );

  const detectMenu = useCallback(() => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel?.isCollapsed || !sel.anchorNode) {
      setMenu(null);
      return;
    }
    const node = sel.anchorNode;
    if (node.nodeType !== 3 || !editor.contains(node)) {
      setMenu(null);
      return;
    }
    const offset = sel.anchorOffset;
    const before = (node.textContent ?? "").slice(0, offset);
    const trigger = detectSymbolTrigger(before);
    if (!trigger) {
      setMenu(null);
      return;
    }
    openMenuAtCaret(trigger.kind, trigger.query, node as Text, trigger.start, offset);
  }, [openMenuAtCaret]);

  const removeMenuText = useCallback((m: MenuState) => {
    if (!m.node.isConnected) return;
    const range = document.createRange();
    range.setStart(m.node, Math.min(m.start, m.node.length));
    range.setEnd(m.node, Math.min(m.end, m.node.length));
    range.deleteContents();
    const sel = window.getSelection();
    const caret = document.createRange();
    caret.setStart(m.node, Math.min(m.start, m.node.length));
    caret.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(caret);
    focusEditor();
  }, [focusEditor]);

  // Insert plain text at the caret (restoring the saved range when
  // focus was on a toolbar button, e.g. the mobile symbol bar).
  const insertTextAtCaret = useCallback(
    (text: string, caretBack = 0) => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
      const sel = window.getSelection();
      const inEditor = sel?.anchorNode && editor.contains(sel.anchorNode);
      if (!inEditor) {
        const saved = savedRangeRef.current;
        if (saved && editor.contains(saved.startContainer)) {
          sel?.removeAllRanges();
          sel?.addRange(saved.cloneRange());
        } else {
          const last = editor.lastElementChild;
          if (last instanceof HTMLElement && last.dataset.kind !== "divider") {
            placeCaret(last, (last.textContent ?? "").length);
          }
        }
      }
      document.execCommand("insertText", false, text);
      if (caretBack > 0) {
        const caret = window.getSelection();
        if (caret?.anchorNode?.nodeType === 3 && caret.anchorOffset >= caretBack) {
          caret.collapse(caret.anchorNode, caret.anchorOffset - caretBack);
        }
      }
      markDirty();
    },
    [markDirty, placeCaret],
  );

  const INLINE_EXEC: Record<string, string> = {
    bold: "bold",
    italic: "italic",
    underline: "underline",
    strike: "strikeThrough",
  };

  // Backtick menu: format the word right before the trigger when
  // there is one (kata`tebal), otherwise toggle the typing style.
  const applyInlineFormat = useCallback(
    (commandId: string, m: MenuState) => {
      const command = INLINE_EXEC[commandId];
      if (!command) return;
      const nodeText = m.node.isConnected ? (m.node.textContent ?? "") : "";
      const word = wordBefore(nodeText, m.start);
      removeMenuText(m);
      if (word && m.node.isConnected) {
        const range = document.createRange();
        range.setStart(m.node, word.start);
        range.setEnd(m.node, word.start + word.word.length);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        try {
          document.execCommand(command);
        } catch {
          // Unsupported: ignore.
        }
        const caret = window.getSelection();
        if (caret?.rangeCount) {
          const after = caret.getRangeAt(0).cloneRange();
          after.collapse(false);
          caret.removeAllRanges();
          caret.addRange(after);
        }
      } else {
        exec(command);
      }
      markDirty();
    },
    // INLINE_EXEC is a constant map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exec, markDirty, removeMenuText],
  );

  const insertDialogueTemplate = useCallback(() => {
    insertTextAtCaret(smartQuotes ? "“”" : '""', 1);
  }, [insertTextAtCaret, smartQuotes]);

  const insertOrnament = useCallback(() => {
    const block = ensureBlock();
    if (!block) return;
    const ornament = document.createElement("div");
    ornament.dataset.kind = "divider";
    ornament.className = "nv-divider";
    ornament.contentEditable = "false";
    ornament.setAttribute("aria-hidden", "true");
    ornament.textContent = "❦";
    if ((block.textContent ?? "").trim().length === 0) {
      block.replaceWith(ornament);
    } else {
      block.after(ornament);
    }
    const next = document.createElement("p");
    next.dataset.kind = "paragraph";
    next.innerHTML = "<br>";
    ornament.after(next);
    placeCaret(next, 0);
    markDirty();
  }, [ensureBlock, markDirty, placeCaret]);

  // Boxed text templates (chat/document/system/note): insert the
  // card after the current block (replacing it when empty), keep a
  // trailing paragraph to write on, focus the first editable field
  // with its placeholder selected.
  const insertTextBox = useCallback(
    (kind: TextBoxKind) => {
      setBoxMenuOpen(false);
      const block = ensureBlock();
      if (!block) return;
      const holder = document.createElement("div");
      holder.innerHTML = blockToHtml(
        serializeTextBox(textBoxTemplate(kind, lang)),
        lang,
      );
      const box = holder.firstElementChild as HTMLElement | null;
      if (!box) return;
      if (
        block.dataset.kind === "paragraph" &&
        (block.textContent ?? "").trim().length === 0
      ) {
        block.replaceWith(box);
      } else {
        block.after(box);
      }
      const next = box.nextElementSibling;
      if (!(next instanceof HTMLElement) || next.dataset.kind === "divider") {
        const p = document.createElement("p");
        p.dataset.kind = "paragraph";
        p.innerHTML = "<br>";
        box.after(p);
      }
      const first = box.querySelector<HTMLElement>(
        ".nv-box-name, .nv-box-title",
      );
      if (first) {
        editorRef.current?.focus();
        const range = document.createRange();
        range.selectNodeContents(first);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      markDirty();
    },
    [ensureBlock, lang, markDirty],
  );

  const focusBoxField = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    editorRef.current?.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, []);

  // Add a bubble/line inside a box (after `afterRow`, else at the
  // end). Chat bubbles alternate side; sender name starts empty.
  const addBoxRow = useCallback(
    (box: HTMLElement, afterRow?: HTMLElement | null) => {
      const labels = TEXT_BOX_LABELS[lang];
      const holder = document.createElement("div");
      if (box.dataset.kind === "chat") {
        const rows = box.querySelectorAll<HTMLElement>(".nv-chat-row");
        const prev = afterRow ?? rows[rows.length - 1] ?? null;
        const side = prev?.dataset.side === "right" ? "left" : "right";
        holder.innerHTML = chatBubbleHtml(
          { from: "", side: rows.length === 0 ? "left" : side, text: "" },
          labels,
        );
      } else {
        holder.innerHTML = boxLineHtml("", labels);
      }
      const row = holder.firstElementChild as HTMLElement | null;
      if (!row) return;
      const addButton = box.querySelector("[data-box-action='add']");
      if (afterRow) afterRow.after(row);
      else if (addButton) addButton.before(row);
      else box.appendChild(row);
      focusBoxField(
        row.querySelector<HTMLElement>(".nv-box-name, .nv-box-line"),
      );
      markDirty();
    },
    [focusBoxField, lang, markDirty],
  );

  // Clicks on the in-box action buttons (add / switch side / remove).
  const handleBoxAction = useCallback(
    (button: HTMLElement): boolean => {
      const box = button.closest<HTMLElement>(".nv-box");
      if (!box) return false;
      const action = button.dataset.boxAction;
      if (action === "add") {
        addBoxRow(box);
        return true;
      }
      const row = button.closest<HTMLElement>(".nv-chat-row, .nv-box-line-row");
      if (action === "side" && row) {
        row.dataset.side = row.dataset.side === "right" ? "left" : "right";
        markDirty();
        return true;
      }
      if (action === "remove-row" && row) {
        const rows = box.querySelectorAll(".nv-chat-row, .nv-box-line-row");
        if (rows.length <= 1) {
          // Last row: clear it instead of leaving a broken box.
          row
            .querySelectorAll<HTMLElement>(".nv-box-name, .nv-chat-bubble, .nv-box-line")
            .forEach((field) => {
              field.innerHTML = "<br>";
            });
        } else {
          const prev = row.previousElementSibling;
          row.remove();
          if (prev instanceof HTMLElement) {
            focusBoxField(
              prev.querySelector<HTMLElement>(".nv-chat-bubble, .nv-box-line"),
            );
          }
        }
        markDirty();
        return true;
      }
      return false;
    },
    [addBoxRow, focusBoxField, markDirty],
  );

  // Enter inside a box: title/name → first body field; bubble/line →
  // new bubble/line below. Returns true when handled.
  const handleBoxEnter = useCallback((): boolean => {
    const block = currentBlock();
    if (!block || !block.classList.contains("nv-box")) return false;
    const sel = window.getSelection();
    const anchor =
      sel?.anchorNode instanceof HTMLElement
        ? sel.anchorNode
        : sel?.anchorNode?.parentElement;
    if (!anchor) return false;
    if (anchor.closest(".nv-box-title")) {
      focusBoxField(block.querySelector<HTMLElement>(".nv-box-line"));
      return true;
    }
    if (anchor.closest(".nv-box-name")) {
      const row = anchor.closest<HTMLElement>(".nv-chat-row");
      focusBoxField(row?.querySelector<HTMLElement>(".nv-chat-bubble") ?? null);
      return true;
    }
    const row = anchor.closest<HTMLElement>(".nv-chat-row, .nv-box-line-row");
    if (row) {
      addBoxRow(block, row);
      return true;
    }
    return false;
  }, [addBoxRow, currentBlock, focusBoxField]);

  const executeCommand = useCallback(
    (command: SymbolCommand) => {
      if (!menu) return;
      const m = menu;
      setMenu(null);
      if (m.kind === "format") {
        applyInlineFormat(command.id, m);
        return;
      }
      removeMenuText(m);
      if (m.kind === "tilde") {
        if (command.id === "divider") insertDivider();
        else if (command.id === "ornament") insertOrnament();
        else if (command.id === "dialogue") insertDialogueTemplate();
        else if (command.id.startsWith("tag:")) {
          // Ready-made `," {tag} ` format (Maulana): author only
          // fills dialogue + name (name via @ if they want).
          const block = currentBlock();
          const before = block
            ? (block.textContent ?? "").slice(0, caretOffsetInBlock(block))
            : "";
          const plan = planDialogueTagInsert(
            before,
            command.id.slice(4),
            smartQuotes,
          );
          if (plan.deleteBefore > 0) {
            const sel = window.getSelection();
            const node = sel?.anchorNode;
            if (node?.nodeType === 3 && sel) {
              const range = document.createRange();
              range.setStart(
                node,
                Math.max(0, sel.anchorOffset - plan.deleteBefore),
              );
              range.setEnd(node, sel.anchorOffset);
              range.deleteContents();
              const caret = document.createRange();
              caret.setStart(node, Math.max(0, sel.anchorOffset - plan.deleteBefore));
              caret.collapse(true);
              sel.removeAllRanges();
              sel.addRange(caret);
            }
          }
          insertTextAtCaret(plan.text, plan.text.length - plan.caretOffset);
        } else {
          const text = tildeInsertText(command.id, smartQuotes);
          if (text) insertTextAtCaret(text);
        }
        markDirty();
        return;
      }
      switch (command.id) {
        case "bold":
        case "italic":
        case "underline":
        case "strike":
          exec(INLINE_EXEC[command.id]);
          break;
        case "heading":
          setBlockKind("heading");
          break;
        case "quote":
          setBlockKind("quote");
          break;
        case "divider":
          insertDivider();
          break;
        case "dialogue":
          insertDialogueTemplate();
          break;
        case "boxChat":
          insertTextBox("chat");
          break;
        case "boxDocument":
          insertTextBox("document");
          break;
        case "boxSystem":
          insertTextBox("system");
          break;
        case "boxNote":
          insertTextBox("note");
          break;
        case "character":
          openBibleForm({ kind: "character" });
          break;
        case "term":
          openBibleForm({ kind: "term" });
          break;
        case "bible":
          setRightPanel("bible");
          break;
        case "settings":
          if (pageKindRef.current === "chapter") setRightPanel("settings");
          break;
        case "target":
          if (pageKindRef.current !== "chapter") break;
          setRightPanel("settings");
          window.setTimeout(() => wordTargetRef.current?.focus(), 350);
          break;
        case "publish":
          if (
            pageKindRef.current === "chapter" &&
            !snapshotRef.current.settings.isPublished
          ) {
            setShowPublish(true);
          }
          break;
        case "focus":
          setFocusMode(true);
          break;
        case "preview":
          openPreview();
          break;
        case "save":
          void saveNow({ manual: true });
          break;
        case "newChapter":
          void goToChapter("new");
          break;
        case "undo":
          exec("undo");
          break;
        case "redo":
          exec("redo");
          break;
        case "duplicate":
          duplicateBlock();
          break;
        case "moveUp":
          moveBlock(-1);
          break;
        case "moveDown":
          moveBlock(1);
          break;
        case "help":
          router.push("/panduan");
          break;
      }
      markDirty();
    },
    // openPreview is defined below; referenced through closure at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      applyInlineFormat,
      caretOffsetInBlock,
      currentBlock,
      duplicateBlock,
      exec,
      goToChapter,
      insertDialogueTemplate,
      insertDivider,
      insertTextBox,
      insertOrnament,
      insertTextAtCaret,
      markDirty,
      menu,
      moveBlock,
      openBibleForm,
      removeMenuText,
      saveNow,
      savePrefs,
      setBlockKind,
      smartQuotes,
    ],
  );

  // Mobile symbol bar: type the trigger for the author, then let the
  // same detection open the menu. A leading space is added when the
  // caret sits right after a word and the trigger needs a boundary.
  const insertTrigger = useCallback(
    (char: "/" | "@" | "`" | "~") => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
      const sel = window.getSelection();
      const inEditor = sel?.anchorNode && editor.contains(sel.anchorNode);
      if (!inEditor) {
        const saved = savedRangeRef.current;
        if (saved && editor.contains(saved.startContainer)) {
          sel?.removeAllRanges();
          sel?.addRange(saved.cloneRange());
        }
      }
      const node = window.getSelection()?.anchorNode;
      const offset = window.getSelection()?.anchorOffset ?? 0;
      const before =
        node?.nodeType === 3 ? (node.textContent ?? "").slice(0, offset) : "";
      const needsSpace =
        char !== "`" && before.length > 0 && !/[\s("“]$/.test(before);
      insertTextAtCaret(needsSpace ? ` ${char}` : char);
      window.setTimeout(detectMenu, 0);
    },
    [detectMenu, insertTextAtCaret],
  );

  const selectMention = useCallback(
    (option: { type: "entry"; entry: BibleEntry } | { type: "create"; name: string; kind: BibleKind }) => {
      if (!menu) return;
      const m = menu;
      setMenu(null);
      if (option.type === "entry") {
        if (!m.node.isConnected) return;
        const range = document.createRange();
        range.setStart(m.node, Math.min(m.start, m.node.length));
        range.setEnd(m.node, Math.min(m.end, m.node.length));
        insertTokenAtRange(range, option.entry);
      } else {
        pendingMentionRef.current = m;
        openBibleForm({ kind: option.kind, name: option.name });
      }
    },
    [insertTokenAtRange, menu, openBibleForm],
  );

  // -------------------------------------------------------------------------
  // Bible CRUD
  // -------------------------------------------------------------------------

  const submitBibleForm = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!bibleForm || bibleSaving) return;
      if (!bibleForm.name.trim()) {
        setBibleFormError(t.wrBibleNameRequired);
        return;
      }
      setBibleSaving(true);
      setBibleFormError(null);
      try {
        const input = {
          kind: bibleForm.kind,
          name: bibleForm.name,
          summary: bibleForm.summary,
          details: bibleForm.details,
        };
        const saved = bibleForm.id
          ? await patchBibleEntry(slug, bibleForm.id, input)
          : await createBibleEntry(slug, input);
        setBibleEntries((prev) => {
          const rest = prev.filter((entry) => entry.id !== saved.id);
          return [...rest, saved].sort((a, b) => a.name.localeCompare(b.name));
        });
        setBibleError(false);
        // Rename: refresh token labels already in the text.
        const editor = editorRef.current;
        if (editor) {
          let changed = false;
          editor
            .querySelectorAll<HTMLElement>(`.nv-bible-token[data-bible-id="${CSS.escape(saved.id)}"]`)
            .forEach((token) => {
              if (token.dataset.bibleName !== saved.name) {
                token.dataset.bibleName = saved.name;
                token.textContent = saved.name;
                changed = true;
              }
            });
          if (changed) markDirty();
        }
        // Create-from-mention: replace the typed @query with the token.
        const pending = pendingMentionRef.current;
        pendingMentionRef.current = null;
        setBibleForm(null);
        if (pending && pending.node.isConnected) {
          const text = pending.node.textContent ?? "";
          if (text.slice(pending.start, pending.start + 1) === "@") {
            const range = document.createRange();
            range.setStart(pending.node, pending.start);
            range.setEnd(pending.node, Math.min(pending.end, pending.node.length));
            setRightPanel(null);
            insertTokenAtRange(range, saved);
          }
        }
        // Created from the new-page picker: leave the blank page.
        if (pickerBibleReturnRef.current) {
          pickerBibleReturnRef.current = false;
          setRightPanel(null);
          if (chapters.length > 0) {
            const latest = [...chapters].sort((a, b) => b.number - a.number)[0];
            void goToPage(latest.number);
          } else {
            setPickerOpen(true);
          }
        }
      } catch {
        setBibleFormError(t.wrBibleLoadError);
      } finally {
        setBibleSaving(false);
      }
    },
    [bibleForm, bibleSaving, chapters, goToPage, insertTokenAtRange, markDirty, slug, t],
  );

  const removeBibleEntry = useCallback(
    async (entry: BibleEntry) => {
      const message = t.wrBibleDeleteConfirm.replace("{name}", entry.name);
      if (!window.confirm(message)) return;
      try {
        await deleteBibleEntry(slug, entry.id);
        setBibleEntries((prev) => prev.filter((e) => e.id !== entry.id));
        if (bibleForm?.id === entry.id) setBibleForm(null);
        setTokenPopover(null);
      } catch {
        setBibleError(true);
      }
    },
    [bibleForm, slug, t],
  );

  const openPreview = useCallback(() => {
    const snap = snapshotRef.current;
    const number = Number.parseInt(snap.numberInput, 10) || chapterNumberRef.current || 1;
    const clean = stripChapterTitlePrefix(snap.title);
    setPreview({
      body: snap.structuredDoc
        ? structuredPreviewText(snap.structuredDoc)
        : serializeBody(),
      heading:
        snap.pageKind === "document"
          ? snap.title.trim() || documentKindLabel(t, snap.documentKind)
          : formatChapterTitle(
              snap.label,
              number,
              clean && !PLACEHOLDER_TITLES.includes(clean) ? clean : t.wrUntitled,
            ),
      authorNote: snap.pageKind === "chapter" ? snap.settings.authorNote : "",
    });
  }, [serializeBody, t]);

  // -------------------------------------------------------------------------
  // Typing: autoformat, smart quotes, paste, shortcuts
  // -------------------------------------------------------------------------

  const applyInlineAutoformat = useCallback(() => {
    const sel = window.getSelection();
    if (!sel?.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== 3) return;
    const node = sel.anchorNode as Text;
    const offset = sel.anchorOffset;
    const before = (node.textContent ?? "").slice(0, offset);
    const patterns: { regex: RegExp; tag: string }[] = [
      { regex: /\*\*([^\s*](?:[^*]*[^\s*])?)\*\*$/, tag: "strong" },
      { regex: /__([^\s_](?:[^_]*[^\s_])?)__$/, tag: "u" },
      { regex: /~~([^\s~](?:[^~]*[^\s~])?)~~$/, tag: "s" },
      { regex: /\*([^\s*](?:[^*]*[^\s*])?)\*$/, tag: "em" },
    ];
    for (const { regex, tag } of patterns) {
      const match = before.match(regex);
      if (!match) continue;
      const start = offset - match[0].length;
      // Don't turn the first closing * of **bold** into italic.
      if (tag === "em" && start > 0 && before[start - 1] === "*") continue;
      if (tag === "em" && before[start + 1] === "*") continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, offset);
      range.deleteContents();
      const el = document.createElement(tag);
      el.textContent = match[1];
      range.insertNode(el);
      const caret = document.createRange();
      caret.setStartAfter(el);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);
      return;
    }
  }, []);

  const applySmartQuotes = useCallback(
    (data: string | null) => {
      if (!smartQuotes || (data !== '"' && data !== "'")) return;
      const sel = window.getSelection();
      if (!sel?.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== 3) return;
      const node = sel.anchorNode as Text;
      const offset = sel.anchorOffset;
      const text = node.textContent ?? "";
      if (text[offset - 1] !== data) return;
      const prevChar = offset >= 2 ? text[offset - 2] : "";
      const opening = prevChar === "" || /[\s("“—-]/.test(prevChar);
      const replacement =
        data === '"' ? (opening ? "“" : "”") : opening ? "‘" : "’";
      node.textContent = text.slice(0, offset - 1) + replacement + text.slice(offset);
      const caret = document.createRange();
      caret.setStart(node, offset);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);
    },
    [smartQuotes],
  );

  const dialogueOptions = dialogueMenu
    ? filterDialogueTags(lang, dialogueMenu.query).slice(0, 8)
    : [];

  const detectDialogue = useCallback(() => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel?.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== 3) {
      setDialogueMenu(null);
      return;
    }
    const node = sel.anchorNode as Text;
    if (!editor.contains(node)) {
      setDialogueMenu(null);
      return;
    }
    const before = (node.textContent ?? "").slice(0, sel.anchorOffset);
    const ctx = detectDialogueContext(before, lang);
    if (!ctx) {
      dialogueDismissedRef.current = null;
      setDialogueMenu(null);
      return;
    }
    if (dialogueDismissedRef.current === before) {
      setDialogueMenu(null);
      return;
    }
    const range = document.createRange();
    range.setStart(node, sel.anchorOffset);
    range.collapse(true);
    let rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 && node.parentElement) {
      rect = node.parentElement.getBoundingClientRect();
    }
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - 248));
    const below = rect.bottom + 6;
    const y = below > window.innerHeight - 300 ? Math.max(8, rect.top - 290) : below;
    setDialogueMenu((prev) => ({
      stage: ctx.stage,
      query: ctx.query,
      index:
        prev && prev.stage === ctx.stage && prev.query === ctx.query ? prev.index : 0,
      node,
      replaceStart: ctx.replaceStart,
      hadSpace: /\s$/.test(before.slice(0, ctx.replaceStart)) || ctx.query.length > 0,
      x,
      y,
    }));
  }, [lang]);

  const chooseDialogue = useCallback(
    (value: string) => {
      if (!dialogueMenu || !dialogueMenu.node.isConnected) return;
      const { node, replaceStart, stage, hadSpace } = dialogueMenu;
      const sel = window.getSelection();
      const range = document.createRange();
      range.setStart(node, Math.min(replaceStart, node.length));
      if (stage === "comma") {
        // Comma trigger: replace ",query" with the ready-made
        // `"," {tag} ` format, caret inside the quotes so the
        // author just types the dialogue (name via @ if wanted).
        range.setEnd(
          node,
          Math.min(replaceStart + 1 + dialogueMenu.query.length, node.length),
        );
        sel?.removeAllRanges();
        sel?.addRange(range);
        const plan = planDialogueTagInsert("", value, smartQuotes);
        document.execCommand("insertText", false, plan.text);
        const caret = window.getSelection();
        const caretBack = plan.text.length - plan.caretOffset;
        if (
          caret?.anchorNode?.nodeType === 3 &&
          caret.anchorOffset >= caretBack
        ) {
          caret.collapse(caret.anchorNode, caret.anchorOffset - caretBack);
        }
      } else if (stage === "quoteComma") {
        // Author typed the comma after the closing quote
        // ("Pergi sana",): rewrite `",` (+ spaces/query) into
        // `," {tag} ` — just the tag is added, their comma moves
        // inside the quote, no duplicated `,"`.
        const quoteChar = (node.textContent ?? "")[replaceStart] ?? '"';
        range.setEnd(
          node,
          Math.min(
            replaceStart + 2 + dialogueMenu.query.length +
              ((node.textContent ?? "")
                .slice(replaceStart + 2)
                .match(/^\s*/)?.[0].length ?? 0),
            node.length,
          ),
        );
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand(
          "insertText",
          false,
          quoteCommaInsertText(quoteChar, value),
        );
      } else {
        range.setEnd(node, Math.min(replaceStart + dialogueMenu.query.length, node.length));
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand(
          "insertText",
          false,
          tagInsertText(value, hadSpace),
        );
      }
      setDialogueMenu(null);
      markDirty();
    },
    [dialogueMenu, markDirty, smartQuotes],
  );

  // Dialog button (mobile bar + desktop rail): type the comma
  // trigger for the author — with a leading space when the caret
  // sits right after a word — then let detection open the tag menu.
  const openDialogueHelper = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    const inEditor = sel?.anchorNode && editor.contains(sel.anchorNode);
    if (!inEditor) {
      const saved = savedRangeRef.current;
      if (saved && editor.contains(saved.startContainer)) {
        sel?.removeAllRanges();
        sel?.addRange(saved.cloneRange());
      }
    }
    const node = window.getSelection()?.anchorNode;
    const offset = window.getSelection()?.anchorOffset ?? 0;
    const before =
      node?.nodeType === 3 ? (node.textContent ?? "").slice(0, offset) : "";
    const needsSpace = before.length > 0 && !/\s$/.test(before);
    insertTextAtCaret(needsSpace ? " ," : ",");
    window.setTimeout(detectDialogue, 0);
  }, [detectDialogue, insertTextAtCaret]);

  // Auto-pair (brackets/quotes) shared by keydown (desktop) and
  // beforeinput (mobile virtual keyboards, where keydown reports
  // key="Unidentified" and only beforeinput/input carry the typed
  // character). Desktop: keydown preventDefault stops beforeinput,
  // so the pair is never inserted twice. Also works when the caret
  // sits in an empty paragraph (anchor is the <p>, not a text node)
  // — previously that silently skipped pairing at paragraph start.
  const handleAutoPair = useCallback(
    (key: string, preventDefault: () => void): boolean => {
      const sel = window.getSelection();
      const editor = editorRef.current;
      if (!sel?.rangeCount || !editor || !sel.anchorNode) return false;
      if (!editor.contains(sel.anchorNode)) return false;
      const range = sel.getRangeAt(0);
      const node = sel.anchorNode;
      const inText = node.nodeType === 3;
      const text = inText ? (node.textContent ?? "") : "";
      const offset = inText ? sel.anchorOffset : 0;
      const action = autoPairDecision({
        key,
        before: inText && offset > 0 ? text[offset - 1] : "",
        after: inText && offset < text.length ? text[offset] : "",
        hasSelection: !sel.isCollapsed,
        smartQuotes,
        unmatchedQuote: (() => {
          const blockText = currentBlock()?.textContent ?? "";
          const smartOpens = (blockText.match(/“/g) ?? []).length;
          const smartCloses = (blockText.match(/”/g) ?? []).length;
          const straight = (blockText.match(/"/g) ?? []).length;
          return smartOpens > smartCloses || straight % 2 === 1;
        })(),
      });
      if (action.kind === "insert-pair") {
        preventDefault();
        document.execCommand("insertText", false, action.open + action.close);
        const caret = window.getSelection();
        if (caret?.anchorNode?.nodeType === 3 && caret.anchorOffset > 0) {
          caret.collapse(caret.anchorNode, caret.anchorOffset - 1);
        }
        markDirty();
        return true;
      }
      if (action.kind === "overtype" && inText) {
        preventDefault();
        sel.collapse(node, offset + 1);
        // No input event follows a preventDefault, so run the
        // dialogue/menu detection manually — this is the ," moment.
        window.setTimeout(() => {
          detectMenu();
          detectDialogue();
        }, 0);
        return true;
      }
      if (action.kind === "delete-pair" && inText) {
        preventDefault();
        const del = document.createRange();
        del.setStart(node, offset - 1);
        del.setEnd(node, offset + 1);
        sel.removeAllRanges();
        sel.addRange(del);
        document.execCommand("delete");
        markDirty();
        return true;
      }
      if (action.kind === "wrap") {
        preventDefault();
        const endRange = range.cloneRange();
        endRange.collapse(false);
        endRange.insertNode(document.createTextNode(action.close));
        const startRange = range.cloneRange();
        startRange.collapse(true);
        const openNode = document.createTextNode(action.open);
        startRange.insertNode(openNode);
        const inner = document.createRange();
        inner.setStartAfter(openNode);
        inner.setEndBefore(endRange.startContainer);
        sel.removeAllRanges();
        sel.addRange(inner);
        markDirty();
        return true;
      }
      return false;
    },
    [currentBlock, detectDialogue, detectMenu, markDirty, smartQuotes],
  );

  // beforeinput: the reliable typed-character channel on mobile.
  // Handles auto-pair, pair-backspace, and Enter leaving
  // heading/quote blocks (mobile Enter may not keydown).
  const onEditorBeforeInput = useCallback(
    (e: FormEvent<HTMLDivElement>) => {
      const native = e.nativeEvent as InputEvent;
      if (native.isComposing) return;
      if (native.inputType === "insertText" && native.data?.length === 1) {
        handleAutoPair(native.data, () => e.preventDefault());
        return;
      }
      if (native.inputType === "deleteContentBackward") {
        handleAutoPair("Backspace", () => e.preventDefault());
        return;
      }
      if (native.inputType === "insertParagraph") {
        if (handleBoxEnter()) {
          e.preventDefault();
          return;
        }
        const block = currentBlock();
        if (!block) return;
        const blockText = (block.textContent ?? "").trim();
        const atEnd =
          caretOffsetInBlock(block) >= (block.textContent ?? "").length;
        if (blockText === "***") {
          e.preventDefault();
          block.innerHTML = "<br>";
          insertDivider();
          return;
        }
        const kind = block.dataset.kind;
        if (
          (kind === "heading" || kind === "quote") &&
          atEnd
        ) {
          e.preventDefault();
          const next = document.createElement("p");
          next.dataset.kind = "paragraph";
          next.innerHTML = "<br>";
          block.after(next);
          placeCaret(next, 0);
          markDirty();
        }
      }
    },
    [caretOffsetInBlock, currentBlock, handleAutoPair, handleBoxEnter, insertDivider, markDirty, placeCaret],
  );

  const setTypewriterPause = useCallback((event: TypewriterPauseEvent) => {
    typewriterPausedRef.current = nextTypewriterPaused(
      typewriterPausedRef.current,
      event,
    );
  }, []);

  const caretAtWritingPosition = useCallback((): boolean => {
    const editor = editorRef.current;
    const block = currentBlock();
    if (!editor || !block) return false;
    const blocks = Array.from(editor.children);
    return isWritingPosition(
      blocks.indexOf(block),
      blocks.length,
      caretOffsetInBlock(block),
      (block.textContent ?? "").length,
    );
  }, [caretOffsetInBlock, currentBlock]);

  // Typewriter centering is ALWAYS on (Maulana: "itu mah wajib
  // kali") — no toggle, icon, or command. The active caret LINE
  // (not the whole paragraph) is kept at the vertical center of
  // the writing area with a smooth scroll; a small deadzone keeps
  // same-line typing from jittering. Smart pause: manual scroll
  // up / caret into earlier text pauses it for review; typing,
  // returning to the writing position, or End resumes it.
  const centerCaretLine = useCallback(() => {
    if (typewriterPausedRef.current) return;
    const editor = editorRef.current;
    const scroller = scrollRef.current;
    const sel = window.getSelection();
    if (!editor || !scroller || !sel?.anchorNode) return;
    if (!editor.contains(sel.anchorNode)) return;
    const range = document.createRange();
    range.setStart(sel.anchorNode, sel.anchorOffset);
    range.collapse(true);
    let rect = range.getBoundingClientRect();
    if (rect.height === 0 && sel.anchorNode.parentElement) {
      rect = sel.anchorNode.parentElement.getBoundingClientRect();
    }
    const view = scroller.getBoundingClientRect();
    const delta = rect.top + rect.height / 2 - (view.top + view.height / 2);
    if (Math.abs(delta) > 18) {
      programmaticScrollAtRef.current = Date.now();
      scroller.scrollBy({ top: delta, behavior: "smooth" });
    }
  }, []);

  const onEditorInput = useCallback(
    (e: FormEvent<HTMLDivElement>) => {
      const native = e.nativeEvent as InputEvent;
      if (native.inputType === "insertText") {
        applySmartQuotes(native.data);
        applyInlineAutoformat();
        // Block autoformat after space — desktop keydown handles it
        // before the space lands; mobile keyboards only reach here.
        if (native.data === " ") {
          const block = currentBlock();
          const blockText = (block?.textContent ?? "").trim();
          const atEnd =
            block !== null &&
            caretOffsetInBlock(block) >= (block.textContent ?? "").length;
          if (block && atEnd) {
            if (/^#{1,6}$/.test(blockText)) {
              block.innerHTML = "<br>";
              placeCaret(convertBlock(block, "heading"), 0);
            } else if (blockText === ">") {
              block.innerHTML = "<br>";
              placeCaret(convertBlock(block, "quote"), 0);
            } else if (blockText === "-") {
              block.textContent = "• ";
              placeCaret(block, 2);
            } else if (blockText === "***") {
              block.innerHTML = "<br>";
              insertDivider();
            }
          }
        }
      }
      detectMenu();
      detectDialogue();
      // Typing new text resumes centering after a review pause.
      if (
        native.inputType === "insertText" ||
        native.inputType === "insertParagraph" ||
        native.inputType === "insertFromPaste"
      ) {
        setTypewriterPause("type");
      }
      centerCaretLine();
      setIsEmpty((editorRef.current?.textContent ?? "").trim().length === 0);
      markDirty();
    },
    [
      applyInlineAutoformat,
      applySmartQuotes,
      caretOffsetInBlock,
      centerCaretLine,
      convertBlock,
      currentBlock,
      detectDialogue,
      detectMenu,
      insertDivider,
      markDirty,
      placeCaret,
      setTypewriterPause,
    ],
  );

  const onEditorKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      // Menu navigation wins over everything else.
      if (menu) {
        const optionsCount =
          menu.kind === "mention" ? mentionOptions.length : menuCommands.length;
        if (isMenuNavKey(e.key)) {
          e.preventDefault();
          const key = e.key;
          setMenu((prev) =>
            prev
              ? { ...prev, index: nextMenuIndex(prev.index, key, optionsCount) }
              : prev,
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          if (optionsCount > 0) {
            e.preventDefault();
            const index = Math.min(menu.index, optionsCount - 1);
            if (menu.kind === "mention") selectMention(mentionOptions[index]);
            else executeCommand(menuCommands[index]);
            return;
          }
          setMenu(null);
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setMenu(null);
          return;
        }
      }

      if (dialogueMenu) {
        // Esc always cancels (comma stays literal), even when the
        // typed filter matches no tag.
        if (e.key === "Escape") {
          e.preventDefault();
          const sel = window.getSelection();
          if (sel?.anchorNode?.nodeType === 3) {
            dialogueDismissedRef.current = (
              sel.anchorNode.textContent ?? ""
            ).slice(0, sel.anchorOffset);
          }
          setDialogueMenu(null);
          return;
        }
      }
      if (dialogueMenu && dialogueOptions.length > 0) {
        if (isMenuNavKey(e.key)) {
          e.preventDefault();
          const key = e.key;
          setDialogueMenu((prev) =>
            prev
              ? {
                  ...prev,
                  index: nextMenuIndex(prev.index, key, dialogueOptions.length),
                }
              : prev,
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          chooseDialogue(
            dialogueOptions[Math.min(dialogueMenu.index, dialogueOptions.length - 1)],
          );
          return;
        }
      }

      if (e.key === "PageDown" || e.key === "PageUp") {
        const scroller = scrollRef.current;
        if (scroller) {
          e.preventDefault();
          if (e.key === "PageUp") setTypewriterPause("manualScrollUp");
          programmaticScrollAtRef.current = Date.now();
          scroller.scrollBy({
            top:
              (e.key === "PageDown" ? 1 : -1) *
              Math.max(240, scroller.clientHeight * 0.9),
            behavior: "smooth",
          });
          return;
        }
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        moveBlock(e.key === "ArrowUp" ? -1 : 1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        exec(e.shiftKey ? "redo" : "undo");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        exec("redo");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateBlock();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        ["b", "i", "u"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        const command =
          e.key.toLowerCase() === "b"
            ? "bold"
            : e.key.toLowerCase() === "i"
              ? "italic"
              : "underline";
        try {
          document.execCommand(command);
        } catch {
          // Unsupported: ignore.
        }
        markDirty();
        return;
      }

      // Auto-pair brackets/quotes (lib/autoPair.ts). Desktop path;
      // mobile keyboards reach the same handler via beforeinput.
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.nativeEvent.isComposing &&
        (e.key.length === 1 || e.key === "Backspace")
      ) {
        if (handleAutoPair(e.key, () => e.preventDefault())) return;
      }

      const block = currentBlock();
      if (!block) return;
      const blockText = (block.textContent ?? "").trim();
      const atEnd = caretOffsetInBlock(block) >= (block.textContent ?? "").length;

      if (e.key === " " && atEnd) {
        if (/^#{1,6}$/.test(blockText)) {
          e.preventDefault();
          block.innerHTML = "<br>";
          const converted = convertBlock(block, "heading");
          placeCaret(converted, 0);
          markDirty();
          return;
        }
        if (blockText === ">") {
          e.preventDefault();
          block.innerHTML = "<br>";
          const converted = convertBlock(block, "quote");
          placeCaret(converted, 0);
          markDirty();
          return;
        }
        if (blockText === "-") {
          e.preventDefault();
          block.textContent = "• ";
          placeCaret(block, 2);
          markDirty();
          return;
        }
        if (blockText === "***") {
          e.preventDefault();
          block.innerHTML = "<br>";
          insertDivider();
          return;
        }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        if (handleBoxEnter()) {
          e.preventDefault();
          return;
        }
        if (blockText === "***") {
          e.preventDefault();
          block.innerHTML = "<br>";
          insertDivider();
          return;
        }
        const kind = block.dataset.kind;
        if ((kind === "heading" || kind === "quote") && atEnd) {
          e.preventDefault();
          const next = document.createElement("p");
          next.dataset.kind = "paragraph";
          next.innerHTML = "<br>";
          block.after(next);
          placeCaret(next, 0);
          markDirty();
          return;
        }
      }
    },
    [
      caretOffsetInBlock,
      chooseDialogue,
      convertBlock,
      dialogueMenu,
      dialogueOptions,
      currentBlock,
      duplicateBlock,
      exec,
      executeCommand,
      handleBoxEnter,
      menuCommands,
      insertDivider,
      markDirty,
      mentionOptions,
      menu,
      moveBlock,
      handleAutoPair,
      placeCaret,
      selectMention,
      setTypewriterPause,
    ],
  );

  const onEditorKeyUp = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "Home") {
        // Caret into earlier text: pause, let them read/edit above.
        setTypewriterPause("caretEarlier");
        return;
      }
      if (e.key === "End") {
        setTypewriterPause("pressEnd");
        centerCaretLine();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        if (caretAtWritingPosition()) {
          setTypewriterPause("caretAtWritingPosition");
        }
        centerCaretLine();
      }
    },
    [caretAtWritingPosition, centerCaretLine, setTypewriterPause],
  );

  const onEditorPaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      const lines = text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length === 0) return;
      const block = currentBlock();
      // First line goes in at the caret (markup parsed, HTML escaped);
      // remaining lines become new blocks after the current one.
      if (lines[0].startsWith("::") && block) {
        const holder = document.createElement("div");
        holder.innerHTML = blockToHtml(lines[0], lang);
        const el = holder.firstElementChild as HTMLElement;
        if (el.classList.contains("nv-box")) {
          if ((block.textContent ?? "").trim().length === 0) block.replaceWith(el);
          else block.after(el);
          let anchor: HTMLElement = el;
          for (const line of lines.slice(1)) {
            const h = document.createElement("div");
            h.innerHTML = blockToHtml(line, lang);
            const next = h.firstElementChild as HTMLElement;
            anchor.after(next);
            anchor = next;
          }
          placeCaret(anchor, (anchor.textContent ?? "").length);
          markDirty();
          return;
        }
      }
      document.execCommand("insertHTML", false, inlineToHtml(lines[0].replace(/^(##?|>|::center::)\s+/, "")));
      if (lines.length > 1 && block) {
        let anchor: HTMLElement = block;
        for (const line of lines.slice(1)) {
          const holder = document.createElement("div");
          holder.innerHTML = blockToHtml(line, lang);
          const el = holder.firstElementChild as HTMLElement;
          anchor.after(el);
          anchor = el;
        }
        placeCaret(anchor, (anchor.textContent ?? "").length);
      }
      markDirty();
    },
    [currentBlock, lang, markDirty, placeCaret],
  );

  // Selection tracking: rail active states + saved range for inserts.
  useEffect(() => {
    let raf = 0;
    function onSelectionChange() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const editor = editorRef.current;
        const sel = window.getSelection();
        if (!editor || !sel?.rangeCount || !sel.anchorNode) return;
        if (!editor.contains(sel.anchorNode)) return;
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
        const block = currentBlock();
        let bold = false;
        let italic = false;
        let underline = false;
        let strike = false;
        try {
          bold = document.queryCommandState("bold");
          italic = document.queryCommandState("italic");
          underline = document.queryCommandState("underline");
          strike = document.queryCommandState("strikeThrough");
        } catch {
          // queryCommandState unsupported: rail just shows inactive.
        }
        setMarks({
          bold,
          italic,
          underline,
          strike,
          kind: (block?.dataset.kind as BlockKind) || "paragraph",
        });
      });
    }
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("selectionchange", onSelectionChange);
    };
  }, [currentBlock]);

  // Global shortcuts for the editor page.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveNow({ manual: true });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFocusMode((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        router.push("/panduan");
        return;
      }
      if (e.key === "?" && !inField) {
        e.preventDefault();
        router.push("/panduan");
        return;
      }
      if (e.key === "Escape") {
        if (menu) setMenu(null);
        else if (tokenPopover) setTokenPopover(null);
        else if (preview) setPreview(null);
        else if (rightPanel) setRightPanel(null);
        else if (sidebarOpen) setSidebarOpen(false);
        else if (focusMode) setFocusMode(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [focusMode, menu, preview, rightPanel, router, saveNow, sidebarOpen, tokenPopover]);

  // Click outside closes menu/popover.
  useEffect(() => {
    if (!menu && !tokenPopover) return;
    function onDown(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("[data-editor-menu]")) return;
      if (target.closest(".nv-bible-token")) return;
      setMenu(null);
      setTokenPopover(null);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menu, tokenPopover]);

  const openTokenPopover = useCallback(
    (token: HTMLElement) => {
      const id = token.dataset.bibleId ?? "";
      const name = token.dataset.bibleName ?? token.textContent ?? "";
      const entry = bibleEntries.find((e) => e.id === id) ?? null;
      const rect = token.getBoundingClientRect();
      setTokenPopover({
        entry,
        name,
        x: Math.max(8, Math.min(rect.left, window.innerWidth - 328)),
        y: Math.min(rect.bottom + 8, window.innerHeight - 240),
      });
    },
    [bibleEntries],
  );

  const updateSettings = useCallback(
    (patch: Partial<ChapterSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      markDirty();
    },
    [markDirty],
  );

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white dark:bg-graphite">
        <p className="font-semibold text-ink/65 dark:text-white/65">{t.wrLoading}</p>
      </div>
    );
  }
  if (!user || loadState === "login") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-4 dark:bg-graphite">
        <Logo />
        <p className="mt-4 max-w-md text-center font-semibold text-ink/70 dark:text-white/70">
          {t.wrLoginBody}
        </p>
        <LoginPrompt next={`/studio/write/${slug}/${chapterParam}`} />
      </div>
    );
  }
  if (loadState === "error" || loadState === "notfound") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-4 text-center dark:bg-graphite">
        <Logo />
        <p role="alert" className="mt-6 max-w-md font-semibold text-ink/80 dark:text-white/80">
          {loadState === "notfound" ? t.notFoundTitle : t.wrLoadError}
        </p>
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={() => {
              loadedKeyRef.current = null;
              void load();
            }}
            className="aks-btn-primary !px-5 text-sm"
          >
            {t.retry}
          </button>
          <Link href={`/studio/novels/${slug}`} className="aks-btn-secondary !px-5 text-sm">
            {t.wrBackToStudio}
          </Link>
        </div>
      </div>
    );
  }

  const saveStatusText =
    saveStatus === "saving"
      ? t.wrSaving
      : saveStatus === "dirty"
        ? t.wrUnsaved
        : saveStatus === "saved" && lastSavedAt
          ? t.wrSavedAt.replace(
              "{time}",
              lastSavedAt.toLocaleTimeString(lang === "id" ? "id-ID" : "en-US", {
                hour: "2-digit",
                minute: "2-digit",
              }),
            )
          : saveStatus === "error"
            ? (saveError ?? t.wrSaveError)
            : "";
  const targetPercent =
    settings.wordTarget > 0
      ? Math.min(100, Math.round((wordCount / settings.wordTarget) * 100))
      : 0;
  const numberless = ["prolog", "prologue", "epilog", "epilogue"].includes(
    label.trim().toLowerCase(),
  );

  const railButton = (
    labelText: string,
    content: ReactNode,
    onClick: () => void,
    active = false,
  ) => (
    <button
      key={labelText}
      type="button"
      title={labelText}
      aria-label={labelText}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[15px] transition duration-150 active:scale-95 [@media(max-height:760px)]:h-8 [@media(max-height:760px)]:w-8 max-sm:h-10 max-sm:w-10 ${
        active
          ? "bg-ice-soft font-extrabold text-ice-deep dark:bg-ice/20 dark:text-ice-bright"
          : "text-ink/70 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
      }`}
    >
      {content}
    </button>
  );
  const railDivider = (
    <span aria-hidden="true" className="my-0.5 h-px w-6 shrink-0 bg-ice-deep/15 max-sm:mx-1 max-sm:h-6 max-sm:w-px dark:bg-white/15" />
  );

  const publishedChapters = chapters.filter((c) => c.isPublished);
  const draftChapters = chapters.filter((c) => !c.isPublished);

  const chapterListItem = (chapter: StudioChapterMeta) => {
    const active = chapter.number === chapterNumber;
    return (
      <li key={chapter.id}>
        <button
          type="button"
          aria-current={active ? "true" : undefined}
          onClick={() => void goToChapter(chapter.number)}
          title={formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
          className={`flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left transition duration-150 ${
            active
              ? "bg-ice-soft font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
              : "font-semibold text-ink/80 hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright"
          }`}
        >
          <span className="min-w-0 flex-1 break-words text-[15px] leading-snug [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
            {formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
          </span>
          {chapter.isLocked && (
            <span className="shrink-0 text-ice-deep dark:text-ice-bright" title={t.locked}>
              <RailIcon path={ICON.lock} />
            </span>
          )}
          {chapter.isPublished && (
            <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
              {chapter.scheduledAt &&
              new Date(chapter.scheduledAt).getTime() > Date.now()
                ? t.wrScheduledAt.replace(
                    "{date}",
                    new Date(chapter.scheduledAt).toLocaleString(
                      lang === "id" ? "id-ID" : "en-US",
                    ),
                  )
                : t.studioPublished}
            </span>
          )}
        </button>
      </li>
    );
  };

  const filteredBible = bibleEntries.filter((entry) => {
    const q = bibleSearch.trim().toLowerCase();
    return (
      !q ||
      entry.name.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q)
    );
  });

  const inputClass =
    "mt-1.5 min-h-[44px] w-full rounded-xl border border-ice-deep/25 bg-white px-3.5 py-2.5 text-base text-ink outline-none transition placeholder:text-ink/40 focus:border-ice focus:ring-4 focus:ring-ice/20 dark:border-white/15 dark:bg-graphite dark:text-white dark:placeholder:text-white/40";
  const labelClass = "block text-sm font-bold tracking-wide text-navy dark:text-white";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-ink dark:bg-graphite dark:text-white">
      {/* Slim top bar */}
      {!focusMode && (
        <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-ice-deep/15 bg-white/95 px-3 backdrop-blur dark:border-white/10 dark:bg-graphite/95 sm:gap-3 sm:px-4">
          {/* Labeled chapter-list opener (discoverable, not just a logo) */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label={t.wrOpenChapterList}
            title={t.wrOpenChapterList}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-ice-deep/25 px-3 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:text-white dark:hover:text-ice-bright sm:px-4"
          >
            <RailIcon path={ICON.list} />
            <span className="max-[420px]:hidden">{t.wrOpenChapterList}</span>
          </button>
          {/* Novel switcher / title — proper case, never the slug */}
          <div className="min-w-0 flex-1">
            {myNovels.length > 1 ? (
              <>
                <label className="sr-only" htmlFor="wr-novel-switcher-top">
                  {t.studioSwitchNovel}
                </label>
                <select
                  id="wr-novel-switcher-top"
                  value={slug}
                  title={novelTitle}
                  onChange={(e) => {
                    const next = myNovels.find((n) => n.slug === e.target.value);
                    if (next) {
                      router.push(
                        `/studio/write/${next.slug}/${next.latestChapterNumber ?? "new"}`,
                      );
                    }
                  }}
                  className="min-h-[40px] w-full max-w-[280px] truncate rounded-full border border-ice-deep/25 bg-white px-3 text-sm font-extrabold text-navy outline-none transition hover:border-ice focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
                >
                  {myNovels.map((n) => (
                    <option key={n.id} value={n.slug}>
                      {n.title}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p
                className="truncate text-sm font-extrabold leading-tight text-navy dark:text-white"
                title={novelTitle}
              >
                {t.navStudio} · {novelTitle}
              </p>
            )}
            <p className="truncate text-xs font-semibold leading-tight text-ink/60 dark:text-white/60">
              {pageKind === "document"
                ? `${documentKindLabel(t, documentKind)} · ${t.wrDocPrivate}`
                : pageKind === "blank"
                  ? t.wrNewPageTitle
                  : settings.isPublished
                    ? t.studioPublished
                    : lang === "id"
                      ? "Draf"
                      : "Draft"}
              {pageKind === "chapter" &&
                settings.scheduledAt &&
                ` · ${t.wrScheduledAt.replace("{date}", new Date(settings.scheduledAt).toLocaleString(lang === "id" ? "id-ID" : "en-US"))}`}
            </p>
          </div>
          {/* Autosave status: always visible in the top bar */}
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex min-h-[32px] shrink-0 items-center rounded-full px-3 text-xs font-bold max-[560px]:hidden ${
              saveStatus === "error"
                ? "bg-red-50 text-red-700 ring-1 ring-red-300 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-400/40"
                : saveStatus === "dirty" || saveStatus === "saving"
                  ? "bg-ice-soft text-ice-deep ring-1 ring-ice/40 dark:bg-ice/15 dark:text-ice-bright"
                  : "text-ink/60 ring-1 ring-ice-deep/15 dark:text-white/60 dark:ring-white/15"
            }`}
          >
            {saveStatusText ||
              (lang === "id" ? "Tersimpan otomatis" : "Autosave on")}
          </span>
          <span className="hidden shrink-0 text-xs font-semibold text-ink/60 dark:text-white/60 xl:inline">
            {wordCount.toLocaleString(lang === "id" ? "id-ID" : "en-US")} {t.words} ·{" "}
            {t.wrReadMinutes.replace("{count}", String(readMinutes))}
          </span>
          {pageKind === "chapter" && settings.wordTarget > 0 && (
            <span className="hidden shrink-0 items-center gap-2 text-xs font-semibold text-ink/60 dark:text-white/60 lg:flex">
              <span>
                {t.wrTargetProgress
                  .replace("{count}", String(wordCount))
                  .replace("{target}", String(settings.wordTarget))}
              </span>
              <span
                className="h-1.5 w-24 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                role="progressbar"
                aria-valuenow={targetPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t.wrWordTarget}
              >
                <span
                  className="block h-full rounded-full bg-ice transition-all duration-300"
                  style={{ width: `${targetPercent}%` }}
                />
              </span>
            </span>
          )}
          {/* Consistent top-bar pills: same height/padding/radius */}
          <button
            type="button"
            onClick={openPreview}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full border border-ice-deep/25 px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:text-white dark:hover:text-ice-bright max-[640px]:hidden"
          >
            {t.wrPreview}
          </button>
          {pageKind === "chapter" && (
            <button
              type="button"
              onClick={() => setRightPanel("settings")}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full border border-ice-deep/25 px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:text-white dark:hover:text-ice-bright max-[640px]:hidden"
            >
              {t.wrSettings}
            </button>
          )}
          {pageKind === "document" && (
            <button
              type="button"
              onClick={() => void removeCurrentDocument()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full border border-red-300 px-4 text-sm font-bold text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10 max-[640px]:hidden"
            >
              {t.wrDocDelete}
            </button>
          )}
          {pageKind === "chapter" && (
          <button
            type="button"
            onClick={() => void publishToggle()}
            className={
              settings.isPublished
                ? "inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full bg-ice-soft px-4 text-sm font-extrabold text-ice-deep ring-1 ring-ice/40 transition hover:bg-ice/25 active:scale-[0.98] dark:bg-ice/15 dark:text-ice-bright"
                : "inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
            }
          >
            {settings.isPublished ? `✓ ${t.wrUnpublish}` : t.wrPublish}
          </button>
          )}
        </header>
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* Left icon rail (bottom bar on small screens) */}
        {!focusMode && (
          <nav
            aria-label={t.wrShortcuts}
            className="z-30 flex min-h-0 w-14 shrink-0 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden overscroll-contain border-r border-ice-deep/15 bg-white px-1 py-2 [scroll-padding-block:0.5rem] dark:border-white/10 dark:bg-graphite max-sm:hidden"
          >
            {railButton(`${t.wrBold} (\`tebal)`, <span className="font-extrabold">B</span>, () => exec("bold"), marks.bold)}
            {railButton(`${t.wrItalic} (\`miring)`, <span className="font-reader italic">I</span>, () => exec("italic"), marks.italic)}
            {railButton(`${t.wrUnderline} (\`garis-bawah)`, <span className="underline underline-offset-4">U</span>, () => exec("underline"), marks.underline)}
            {railButton(`${t.wrStrike} (\`coret)`, <span className="line-through">S</span>, () => exec("strikeThrough"), marks.strike)}
            {railDivider}
            {railButton(t.wrHeading, <span className="font-display font-extrabold">§</span>, () =>
              setBlockKind(marks.kind === "heading" ? "paragraph" : "heading"),
              marks.kind === "heading",
            )}
            {railButton(t.wrQuote, <RailIcon path={ICON.quote} />, () =>
              setBlockKind(marks.kind === "quote" ? "paragraph" : "quote"),
              marks.kind === "quote",
            )}
            {railButton(t.wrDivider, <span aria-hidden="true">❦</span>, insertDivider)}
            {railDivider}
            {railButton(`${t.wrDialogButton} (, di awal)`, <span aria-hidden="true" className="font-reader text-lg font-extrabold">❝</span>, openDialogueHelper, dialogueMenu !== null)}
            {railButton(t.wrBox, <RailIcon path={ICON.box} />, () => setBoxMenuOpen((open) => !open), boxMenuOpen)}
            {railDivider}
            {railButton(`${t.wrUndo} (/urungkan)`, <RailIcon path={ICON.undo} />, () => exec("undo"), historyState.canUndo)}
            {railButton(`${t.wrRedo} (/ulangi)`, <RailIcon path={ICON.redo} />, () => exec("redo"), historyState.canRedo)}
            <span aria-hidden="true" className="min-h-2 flex-1 max-sm:hidden" />
            {railButton(t.wrBible, <RailIcon path={ICON.bible} />, () => setRightPanel("bible"), rightPanel === "bible")}
            {railButton(`${t.wrFocus} (/fokus)`, <RailIcon path={ICON.focus} />, () => setFocusMode(true))}
            {railButton(`${t.wrShortcuts} (/bantuan)`, <span className="font-extrabold">?</span>, () => router.push("/panduan"))}
          </nav>
        )}

        {/* Mobile symbol bar: every command reachable by tap, above
            the keyboard area, safe-area aware. Desktop uses the rail. */}
        {!focusMode && (
          <nav
            aria-label={t.wrMobileBarLabel}
            className="fixed inset-x-0 bottom-0 z-30 flex items-stretch gap-1 border-t border-ice-deep/15 bg-white/95 px-2 pt-1.5 backdrop-blur [padding-bottom:calc(0.375rem+env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-graphite/95 sm:hidden"
          >
            {/* Dialog is the most-used helper and ~ is buried in
                phone keyboards — prominent tap button instead
                (Maulana). Typing , at paragraph start works too. */}
            <button
              type="button"
              aria-label={`${t.wrDialogButton} — ${t.wrSymbolCommaDesc}`}
              title={`${t.wrDialogButton} — ${t.wrSymbolCommaDesc}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={openDialogueHelper}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl bg-ice px-2 text-sm font-extrabold text-navy-deeper shadow-accent transition active:scale-95"
            >
              <span aria-hidden="true" className="font-reader text-lg leading-none">❝</span>
              {t.wrDialogButton}
            </button>
            {(
              [
                { char: "/" as const, label: t.wrSymbolSlashDesc },
                { char: "@" as const, label: t.wrMentionDesc },
                { char: "`" as const, label: t.wrSymbolFormatDesc },
              ]
            ).map((item) => (
              <button
                key={item.char}
                type="button"
                aria-label={`${item.char} — ${item.label}`}
                title={`${item.char} — ${item.label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertTrigger(item.char)}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-ice-soft font-mono text-xl font-extrabold text-ice-deep transition active:scale-95 dark:bg-ice/15 dark:text-ice-bright"
              >
                {item.char}
              </button>
            ))}
            <button
              type="button"
              aria-label={t.wrBox}
              aria-pressed={boxMenuOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setBoxMenuOpen((open) => !open)}
              className={`flex min-h-[48px] w-11 items-center justify-center rounded-xl transition active:scale-95 ${boxMenuOpen ? "bg-ice-soft text-ice-deep dark:bg-ice/20 dark:text-ice-bright" : "text-ink/75 dark:text-white/75"}`}
            >
              <RailIcon path={ICON.box} />
            </button>
            <button
              type="button"
              aria-label={t.wrBold}
              aria-pressed={marks.bold}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => exec("bold")}
              className={`flex min-h-[48px] w-11 items-center justify-center rounded-xl text-lg font-extrabold transition active:scale-95 ${marks.bold ? "bg-ice-soft text-ice-deep dark:bg-ice/20 dark:text-ice-bright" : "text-ink/75 dark:text-white/75"}`}
            >
              B
            </button>
            <button
              type="button"
              aria-label={t.wrItalic}
              aria-pressed={marks.italic}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => exec("italic")}
              className={`flex min-h-[48px] w-11 items-center justify-center rounded-xl font-reader text-lg italic transition active:scale-95 ${marks.italic ? "bg-ice-soft text-ice-deep dark:bg-ice/20 dark:text-ice-bright" : "text-ink/75 dark:text-white/75"}`}
            >
              I
            </button>
            <button
              type="button"
              aria-label={t.wrUndo}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => exec("undo")}
              className="flex min-h-[48px] w-11 items-center justify-center rounded-xl text-ink/75 transition active:scale-95 dark:text-white/75"
            >
              <RailIcon path={ICON.undo} />
            </button>
            <button
              type="button"
              aria-label={t.wrRedo}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => exec("redo")}
              className="flex min-h-[48px] w-11 items-center justify-center rounded-xl text-ink/75 transition active:scale-95 dark:text-white/75"
            >
              <RailIcon path={ICON.redo} />
            </button>
            {pageKind === "chapter" && (
              <button
                type="button"
                aria-label={settings.isPublished ? t.wrUnpublish : t.wrPublish}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void publishToggle()}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-ice px-2 text-sm font-extrabold text-navy-deeper transition active:scale-95"
              >
                {settings.isPublished ? "✓" : t.wrPublish}
              </button>
            )}
          </nav>
        )}

        {/* Boxed-template picker (rail desktop / bottom bar phone) */}
        {boxMenuOpen && !focusMode && (
          <div
            role="menu"
            aria-label={t.wrBox}
            className="aks-fade-in fixed bottom-24 left-2 right-2 z-40 rounded-3xl border border-ice-deep/15 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-graphite-surface sm:bottom-6 sm:left-16 sm:right-auto sm:w-80"
          >
            <p className="px-3 pb-1 pt-2 text-xs font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
              {t.wrBox}
            </p>
            {(
              [
                { kind: "chat" as const, label: t.wrBoxChat, desc: t.wrBoxChatDesc },
                { kind: "document" as const, label: t.wrBoxDocument, desc: t.wrBoxDocumentDesc },
                { kind: "system" as const, label: t.wrBoxSystem, desc: t.wrBoxSystemDesc },
                { kind: "note" as const, label: t.wrBoxNote, desc: t.wrBoxNoteDesc },
              ]
            ).map((item) => (
              <button
                key={item.kind}
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertTextBox(item.kind)}
                className="flex min-h-[48px] w-full flex-col items-start justify-center rounded-2xl px-3 py-2 text-left transition hover:bg-ice-soft active:scale-[0.99] dark:hover:bg-ice/10"
              >
                <span className="text-sm font-extrabold text-ink dark:text-white">{item.label}</span>
                <span className="text-xs font-semibold text-ink/60 dark:text-white/60">{item.desc}</span>
              </button>
            ))}
          </div>
        )}

        {/* Writing column */}
        <main
          ref={scrollRef}
          className="min-w-0 flex-1 overflow-y-auto sm:pr-14"
          onWheel={(e) => {
            if (e.deltaY < 0) setTypewriterPause("manualScrollUp");
          }}
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            const startY = touchStartYRef.current;
            const y = e.touches[0]?.clientY;
            // Finger dragging down = scrolling up to review.
            if (startY !== null && y !== undefined && y - startY > 24) {
              setTypewriterPause("manualScrollUp");
            }
          }}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            if (
              isManualScrollUp(
                top,
                lastScrollTopRef.current,
                Date.now(),
                programmaticScrollAtRef.current,
              )
            ) {
              setTypewriterPause("manualScrollUp");
            }
            lastScrollTopRef.current = top;
          }}
        >
          <div className="mx-auto w-full max-w-[720px] px-5 pb-[45vh] pt-8 max-sm:pb-[50vh] sm:px-8 sm:pt-12">
            {/* Heading: chapter = [label] [number] - [title];
                document = kind chip + plain title; blank = picker. */}
            {pageKind !== "chapter" ? (
              <div>
                {pageKind === "document" && (
                  <span className="inline-flex items-center rounded-full bg-ice-soft px-3 py-1 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                    {documentKindLabel(t, documentKind)} · {t.wrDocPrivate}
                  </span>
                )}
                <input
                  ref={titleInputRef}
                  aria-label={t.wrDocTitlePlaceholder}
                  value={title}
                  placeholder={
                    pageKind === "blank"
                      ? t.wrNewPageTitle
                      : t.wrDocTitlePlaceholder
                  }
                  maxLength={200}
                  disabled={pageKind === "blank"}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    markDirty();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusEditor();
                    }
                  }}
                  className="mt-3 w-full border-b-2 border-transparent bg-transparent px-0 font-display text-[26px] font-extrabold leading-tight tracking-tight text-navy outline-none transition placeholder:text-ink/30 focus:border-ice dark:text-white dark:placeholder:text-white/30 sm:text-[32px]"
                />
                <p
                  role="status"
                  className="mt-2 hidden text-xs font-semibold text-ink/55 max-[560px]:block dark:text-white/55"
                >
                  {saveStatusText}
                  {saveStatusText ? " · " : ""}
                  {wordCount.toLocaleString(lang === "id" ? "id-ID" : "en-US")} {t.words}
                </p>
              </div>
            ) : (
            <div
              key={shakeKey}
              className={shakeKey > 0 && titleError ? "aks-shake" : undefined}
            >
              <div className="flex flex-nowrap items-baseline gap-x-2 font-display text-[26px] font-extrabold leading-tight tracking-tight text-navy dark:text-white sm:text-[32px]">
                <input
                  aria-label={t.wrChapterLabel}
                  title={t.wrChapterLabel}
                  value={label}
                  maxLength={24}
                  onChange={(e) => {
                    setLabel(e.target.value);
                    markDirty();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusEditor();
                    }
                  }}
                  className="shrink-0 border-b-2 border-transparent bg-transparent px-0 text-ice-deep outline-none transition placeholder:text-ink/30 focus:border-ice dark:text-ice-bright"
                  style={{ width: `${Math.max(3, label.length + 0.5)}ch` }}
                />
                <input
                  aria-label={t.wrChapterNumberField}
                  title={numberless ? t.wrNumberlessHint : t.wrChapterNumberField}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={numberInput}
                  onChange={(e) => {
                    setNumberInput(e.target.value.replace(/\D/g, ""));
                    markDirty();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusEditor();
                    }
                  }}
                  style={{ width: `${Math.max(1.5, numberInput.length + 0.5)}ch` }}
                  className={`shrink-0 border-b-2 border-transparent bg-transparent px-0 text-center text-ice-deep outline-none transition focus:border-ice dark:text-ice-bright ${numberless ? "opacity-40" : ""}`}
                />
                <span aria-hidden="true" className="shrink-0 text-ink/40 dark:text-white/40">-</span>
                <input
                  ref={titleInputRef}
                  aria-label={t.wrTitlePlaceholder}
                  aria-invalid={titleError}
                  value={title}
                  placeholder={t.wrTitlePlaceholder}
                  maxLength={200}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (e.target.value.trim()) {
                      setTitleError(false);
                      setSaveError((prev) => (prev === t.wrTitleRequired ? null : prev));
                    }
                    markDirty();
                  }}
                  onBlur={() => setTitle((prev) => stripChapterTitlePrefix(prev))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusEditor();
                      const first = editorRef.current?.firstElementChild;
                      if (first instanceof HTMLElement) placeCaret(first, 0);
                    }
                  }}
                  className={`min-w-0 flex-1 border-b-2 bg-transparent px-0 outline-none transition placeholder:text-ink/30 dark:placeholder:text-white/30 ${
                    titleError
                      ? "border-red-500"
                      : "border-transparent focus:border-ice"
                  }`}
                />
              </div>
              {titleError && (
                <p role="alert" className="mt-2 text-sm font-bold text-red-600 dark:text-red-400">
                  {t.wrTitleRequired}
                </p>
              )}
              {numberless && (
                <p className="mt-2 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.wrNumberlessHint}
                </p>
              )}
              <p
                role="status"
                className={`mt-2 hidden text-xs font-semibold max-[560px]:block ${
                  saveStatus === "error"
                    ? "text-red-600 dark:text-red-400"
                    : "text-ink/55 dark:text-white/55"
                }`}
              >
                {saveStatusText}
                {saveStatusText ? " · " : ""}
                {wordCount.toLocaleString(lang === "id" ? "id-ID" : "en-US")} {t.words}
                {settings.wordTarget > 0 &&
                  ` · ${t.wrTargetProgress.replace("{count}", String(wordCount)).replace("{target}", String(settings.wordTarget))}`}
              </p>
            </div>
            )}

            {restoreBackup && (
              <div
                role="status"
                className="aks-fade-in mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-ice/40 bg-ice-soft px-4 py-3 text-sm font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright"
              >
                <span className="min-w-0 flex-1">
                  {t.wrRestoreBanner.replace(
                    "{time}",
                    new Date(restoreBackup.savedAt).toLocaleString(
                      lang === "id" ? "id-ID" : "en-US",
                    ),
                  )}
                </span>
                <button
                  type="button"
                  onClick={applyRestore}
                  className="inline-flex min-h-[40px] items-center rounded-full bg-ice px-4 font-extrabold text-navy-deeper transition hover:bg-ice-bright active:scale-[0.98]"
                >
                  {t.wrRestore}
                </button>
                <button
                  type="button"
                  onClick={discardRestore}
                  className="inline-flex min-h-[40px] items-center rounded-full px-3 font-bold transition hover:bg-white/60 dark:hover:bg-white/10"
                >
                  {t.wrDiscardLocal}
                </button>
              </div>
            )}

            {longParagraph && (
              <p
                role="status"
                className="mt-6 rounded-2xl border border-ice/40 bg-ice-soft px-4 py-3 text-sm font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright"
              >
                {t.wrLongParagraph}
              </p>
            )}

            {structuredDoc && pageKind === "document" ? (
              <div className="mt-8">
                {structuredDoc.format === "outline-v1" && (
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void resyncOutline()}
                      title={t.wrOutlineResyncHint}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-ice-deep/25 px-4 text-sm font-extrabold text-ice-deep transition hover:border-ice hover:bg-ice-soft active:scale-[0.98] dark:border-white/20 dark:text-ice-bright dark:hover:bg-ice/10"
                    >
                      ↻ {t.wrOutlineResync}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardOpen(true)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full px-4 text-sm font-extrabold text-ink/70 transition hover:bg-ice-soft hover:text-ice-deep active:scale-[0.98] dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                    >
                      {t.wrWizardOpen}
                    </button>
                  </div>
                )}
                <StructuredDocEditor
                  doc={structuredDoc}
                  t={t}
                  onChange={(next) => {
                    setStructuredDoc(next);
                    structuredDocRef.current = next;
                    markDirty();
                  }}
                />
              </div>
            ) : (
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label={headingPreview}
              data-placeholder={t.wrBodyPlaceholder}
              data-empty={isEmpty}
              spellCheck
              onBeforeInput={onEditorBeforeInput}
              onInput={onEditorInput}
              onKeyDown={onEditorKeyDown}
              onKeyUp={onEditorKeyUp}
              onPaste={onEditorPaste}
              onMouseDown={(e) => {
                // Keep the caret where it is when tapping box buttons.
                if ((e.target as HTMLElement).closest("[data-box-action]")) {
                  e.preventDefault();
                }
              }}
              onClick={(e) => {
                const boxButton = (e.target as HTMLElement).closest<HTMLElement>("[data-box-action]");
                if (boxButton && handleBoxAction(boxButton)) return;
                const token = (e.target as HTMLElement).closest<HTMLElement>(".nv-bible-token");
                if (token) openTokenPopover(token);
                // Clicking into earlier text pauses centering for
                // review; clicking back to the writing position
                // (end of chapter) resumes it.
                window.setTimeout(() => {
                  if (caretAtWritingPosition()) {
                    setTypewriterPause("caretAtWritingPosition");
                  } else {
                    setTypewriterPause("caretEarlier");
                  }
                }, 0);
              }}
              onMouseOver={(e) => {
                const token = (e.target as HTMLElement).closest<HTMLElement>(".nv-bible-token");
                if (!token) return;
                if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = window.setTimeout(
                  () => openTokenPopover(token),
                  400,
                );
              }}
              onMouseOut={(e) => {
                if ((e.target as HTMLElement).closest(".nv-bible-token")) {
                  if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                }
              }}
              className="nv-editor mt-8 min-h-[50vh] font-reader text-[19px] leading-[1.85] text-ink/95 dark:text-white/95 sm:text-xl sm:leading-[1.9]"
            />
            )}
          </div>
        </main>

        {loadState === "loading" && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-white/80 backdrop-blur-sm dark:bg-graphite/80">
            <div className="text-center">
              <div aria-hidden="true" className="aks-skeleton mx-auto h-3 w-40" />
              <div aria-hidden="true" className="aks-skeleton mx-auto mt-4 h-3 w-64" />
              <p className="mt-6 font-semibold text-ink/65 dark:text-white/65">
                {t.wrLoading}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Focus-mode floating exit */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          title={t.wrExitFocus}
          aria-label={t.wrExitFocus}
          className="aks-fade-in fixed bottom-5 right-5 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
        >
          <RailIcon path={ICON.focus} />
          {t.wrExitFocus}
        </button>
      )}

      {showPublish && (
        <PublishDialog
          initialLocked={settings.isLocked}
          initialPrice={settings.unlockCostCoins}
          onCancel={() => setShowPublish(false)}
          onConfirm={confirmPublish}
        />
      )}

      {/* New-page type picker: "+ Tambah" opened a blank page, this
          popup asks what it becomes (Maulana, 2026-12-13). */}
      {pickerOpen && pageKind === "blank" && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-deeper/50 p-3 backdrop-blur-[2px] dark:bg-black/60 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={t.wrNewPageTitle}
        >
          <div className="aks-fade-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-ice-deep/15 bg-white p-5 shadow-lift dark:border-white/10 dark:bg-graphite sm:p-6">
            <h2 className="font-display text-xl font-extrabold tracking-tight text-navy dark:text-white">
              {t.wrNewPageTitle}
            </h2>
            <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink/65 dark:text-white/65">
              {t.wrNewPageHint}
            </p>
            {pickerError && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                {pickerError}
              </p>
            )}
            <ul className="mt-4 space-y-2">
              {(
                [
                  { choice: "chapter" as const, label: t.wrPageChapter, desc: t.wrPageChapterDesc },
                  { choice: "outline" as const, label: t.wrDocOutline, desc: t.wrDocOutlineDesc },
                  { choice: "structure" as const, label: t.wrDocStructure, desc: t.wrDocStructureDesc },
                  { choice: "notes" as const, label: t.wrDocNotes, desc: t.wrDocNotesDesc },
                  { choice: "character" as const, label: t.wrBibleKindCharacter, desc: t.wrDocCharacterDesc },
                ]
              ).map((option) => (
                <li key={option.choice}>
                  <button
                    type="button"
                    disabled={pickerBusy}
                    onClick={() => void chooseNewPage(option.choice)}
                    className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-ice-deep/20 px-4 py-3 text-left transition hover:border-ice hover:bg-ice-soft/60 active:scale-[0.99] disabled:opacity-60 dark:border-white/15 dark:hover:bg-ice/10"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ice-soft font-display text-base font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      {option.label.charAt(0)}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-extrabold text-navy dark:text-white">
                        {option.label}
                      </span>
                      <span className="block text-[13px] font-medium text-ink/60 dark:text-white/60">
                        {option.desc}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={pickerBusy}
              onClick={cancelNewPage}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-4 text-sm font-extrabold text-ink/70 transition hover:bg-ice-soft hover:text-ice-deep disabled:opacity-60 dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              {t.wrNewPageCancel}
            </button>
          </div>
        </div>
      )}

      {wizardOpen && (
        <OutlineWizard
          t={t}
          busy={pickerBusy}
          error={pickerError}
          initialPremise={
            myNovels.find((n) => n.slug === slug)?.synopsis ?? ""
          }
          onFinish={(answers) => void finishWizard(answers)}
          onDirect={() => void directOutline()}
          onCancel={() => {
            setWizardOpen(false);
            if (pageKind === "blank") setPickerOpen(true);
          }}
        />
      )}

      {/* Overlay chapter sidebar */}
      <div
        aria-hidden={!sidebarOpen}
        className={`fixed inset-0 z-50 ${sidebarOpen ? "" : "pointer-events-none"}`}
      >
        <button
          type="button"
          aria-label={t.menuClose}
          tabIndex={sidebarOpen ? 0 : -1}
          onClick={() => setSidebarOpen(false)}
          data-open={sidebarOpen}
          className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-navy-deeper/50 backdrop-blur-[2px] dark:bg-black/60"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.wrOpenChapterList}
          inert={!sidebarOpen}
          data-open={sidebarOpen}
          className="aks-drawer-panel absolute inset-y-0 left-0 flex h-dvh w-[340px] max-w-[88vw] flex-col overflow-hidden border-r border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex shrink-0 items-center justify-between px-4 pt-4">
            <Logo />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={t.menuClose}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/75 transition hover:bg-ice-soft hover:text-ice-deep active:scale-95 dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              <RailIcon path={ICON.close} />
            </button>
          </div>
          <p className="shrink-0 px-4 pt-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
            {t.navStudio}
          </p>
          <p className="shrink-0 truncate px-4 pt-0.5 text-sm font-extrabold text-navy dark:text-white" title={novelTitle}>
            {novelTitle}
          </p>
          {myNovels.length > 1 && (
            <div className="shrink-0 px-4 pt-2">
              <label className="sr-only" htmlFor="wr-novel-switcher">
                {t.studioSwitchNovel}
              </label>
              <select
                id="wr-novel-switcher"
                value={slug}
                onChange={(e) => {
                  const next = myNovels.find((n) => n.slug === e.target.value);
                  if (next) {
                    setSidebarOpen(false);
                    router.push(
                      `/studio/write/${next.slug}/${next.latestChapterNumber ?? "new"}`,
                    );
                  }
                }}
                className="min-h-[44px] w-full rounded-xl border border-ice-deep/25 bg-white px-3 text-sm font-bold text-navy outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
              >
                {myNovels.map((n) => (
                  <option key={n.id} value={n.slug}>
                    {n.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="shrink-0 px-4 pt-3">
            {/* + Tambah opens a blank page; a popup asks what it
                becomes (Bab/Outline/Struktur/Catatan/Tokoh). */}
            <button
              type="button"
              onClick={() => void goToPage("new")}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
            >
              <RailIcon path={ICON.plus} />
              {t.wrAddMenu}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-4 [scroll-padding-block:1rem]">
            {pageKind === "chapter" && chapterNumber === null && (
              <>
                <p className="px-2 pb-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.wrDrafts}
                </p>
                <ul className="mb-4">
                  <li>
                    <span
                      aria-current="true"
                      className="flex items-center gap-2 rounded-xl bg-ice-soft px-3 py-2.5 font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                    >
                      <span className="min-w-0 flex-1 truncate text-[15px]">
                        {headingPreview}
                      </span>
                    </span>
                  </li>
                </ul>
              </>
            )}
            {publishedChapters.length > 0 && (
              <>
                <p className="px-2 pb-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.studioPublished}
                </p>
                <ul className="mb-4 space-y-0.5">
                  {publishedChapters.map(chapterListItem)}
                </ul>
              </>
            )}
            {draftChapters.length > 0 && (
              <>
                <p className="px-2 pb-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.wrDrafts}
                </p>
                <ul className="space-y-0.5">{draftChapters.map(chapterListItem)}</ul>
              </>
            )}
            {chapters.length === 0 && chapterNumber !== null && (
              <p className="px-2 text-sm font-semibold text-ink/55 dark:text-white/55">
                {t.studioNoChapters}
              </p>
            )}
            {documents.length > 0 && (
              <>
                <p className="px-2 pb-1 pt-5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.wrDocuments} · {t.wrDocPrivate}
                </p>
                {DOCUMENT_KINDS.map((kind) => {
                  const docs = documents.filter((d) => d.kind === kind);
                  if (docs.length === 0) return null;
                  return (
                    <div key={kind} className="mb-3">
                      <p className="px-2 pb-0.5 text-xs font-extrabold text-ice-deep dark:text-ice-bright">
                        {documentKindLabel(t, kind)}
                      </p>
                      <ul className="space-y-0.5">
                        {docs.map((doc) => {
                          const active =
                            pageKind === "document" && doc.id === documentId;
                          return (
                            <li key={doc.id}>
                              <button
                                type="button"
                                aria-current={active ? "true" : undefined}
                                onClick={() => void goToPage(`doc-${doc.id}`)}
                                className={`flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left transition duration-150 ${
                                  active
                                    ? "bg-ice-soft font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                                    : "font-semibold text-ink/80 hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                                }`}
                              >
                                <span className="min-w-0 flex-1 break-words text-[15px] leading-snug">
                                  {doc.title.trim() ||
                                    documentKindLabel(t, doc.kind)}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </>
            )}
            <p className="px-2 pb-1 pt-5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
              {t.navStudio}
            </p>
            <ul className="space-y-0.5">
              {[
                { href: "/studio/novels/new", label: t.studioNewNovel },
                { href: `/studio/novels/${slug}`, label: t.studioNovelSettings },
                { href: "/studio?view=earnings", label: t.studioEarningsTitle },
                { href: "/studio?view=earnings", label: t.fanficOffersTitle },
                { href: "/marketplace", label: t.studioViewMarketplace },
                { href: "/contracts", label: t.studioMyContracts },
                { href: "/studio/editor", label: t.mpTypeEditor },
                { href: "/studio/translator", label: t.mpTranslator },
                { href: "/studio/illustrator", label: t.studioRoleIllustrator },
                { href: "/studio/voice", label: t.studioRoleVoice },
              ].map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex min-h-[40px] items-center rounded-xl px-3 text-[15px] font-semibold text-ink/80 transition hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="shrink-0 border-t border-ice-deep/10 bg-white px-4 py-3 [padding-bottom:calc(0.75rem+env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-graphite">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-full px-2 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/15"
            >
              ← {t.navHome}
            </Link>
          </div>
        </div>
      </div>

      {/* Right slide-over: settings / story bible */}
      <div
        aria-hidden={!rightPanel}
        className={`fixed inset-0 z-50 ${rightPanel ? "" : "pointer-events-none"}`}
      >
        <button
          type="button"
          aria-label={t.menuClose}
          tabIndex={rightPanel ? 0 : -1}
          onClick={() => setRightPanel(null)}
          data-open={Boolean(rightPanel)}
          className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-navy-deeper/50 backdrop-blur-[2px] dark:bg-black/60"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={rightPanel === "bible" ? t.wrBible : t.wrSettingsTitle}
          inert={!rightPanel}
          data-open={Boolean(rightPanel)}
          className="aks-drawer-panel-right absolute inset-y-0 right-0 flex h-dvh w-[380px] max-w-[92vw] flex-col overflow-hidden border-l border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex shrink-0 items-center justify-between px-5 pt-4">
            <h2 className="font-display text-xl font-extrabold text-navy dark:text-white">
              {rightPanel === "bible" ? t.wrBible : t.wrSettingsTitle}
            </h2>
            <button
              type="button"
              onClick={() => setRightPanel(null)}
              aria-label={t.menuClose}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/75 transition hover:bg-ice-soft hover:text-ice-deep active:scale-95 dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              <RailIcon path={ICON.close} />
            </button>
          </div>

          {rightPanel === "settings" && pageKind === "chapter" && (
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
              <fieldset>
                <legend className={labelClass}>{t.wrAccess}</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    { locked: false, labelText: t.wrFreeChapter },
                    { locked: true, labelText: t.wrLockedChapter },
                  ].map((option) => (
                    <button
                      key={String(option.locked)}
                      type="button"
                      aria-pressed={settings.isLocked === option.locked}
                      onClick={() => updateSettings({ isLocked: option.locked })}
                      className={`min-h-[48px] rounded-xl px-3 text-sm font-bold ring-1 transition active:scale-[0.98] ${
                        settings.isLocked === option.locked
                          ? "bg-ice-soft text-ice-deep ring-ice dark:bg-ice/15 dark:text-ice-bright"
                          : "text-ink/75 ring-ice-deep/20 hover:ring-ice dark:text-white/75 dark:ring-white/20"
                      }`}
                    >
                      {option.labelText}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div>
                <label className={labelClass} htmlFor="wr-unlock-cost">
                  {t.studioUnlockCost}
                </label>
                <input
                  id="wr-unlock-cost"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  disabled={!settings.isLocked}
                  value={settings.unlockCostCoins}
                  onChange={(e) =>
                    updateSettings({
                      unlockCostCoins: Math.min(
                        1000,
                        Math.max(1, Number.parseInt(e.target.value.replace(/\D/g, ""), 10) || 1),
                      ),
                    })
                  }
                  className={`${inputClass} disabled:opacity-50`}
                />
                <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.studioUnlockCostHint}
                </p>
              </div>
              <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 dark:border-white/10">
                <span className="text-sm font-bold text-navy dark:text-white">
                  {t.wrPublishToggle}
                </span>
                <input
                  type="checkbox"
                  checked={settings.isPublished}
                  onChange={(e) => {
                    if (e.target.checked) setShowPublish(true);
                    else void saveNow({ unpublish: true, manual: true });
                  }}
                  className="h-5 w-5 accent-[#0369a1]"
                />
              </label>
              <div>
                <label className={labelClass} htmlFor="wr-schedule">
                  {t.wrSchedule}
                </label>
                <input
                  id="wr-schedule"
                  type="datetime-local"
                  value={toLocalInputValue(settings.scheduledAt)}
                  onChange={(e) =>
                    updateSettings({
                      scheduledAt: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                  className={inputClass}
                />
                <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.wrScheduleHint}
                </p>
              </div>
              <div>
                <label className={labelClass} htmlFor="wr-word-target">
                  {t.wrWordTarget}
                </label>
                <input
                  id="wr-word-target"
                  ref={wordTargetRef}
                  type="number"
                  min={0}
                  step={50}
                  inputMode="numeric"
                  value={settings.wordTarget}
                  onChange={(e) =>
                    updateSettings({
                      wordTarget: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    })
                  }
                  className={inputClass}
                />
                <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.wrWordTargetHint}
                </p>
              </div>
              <div>
                <label className={labelClass} htmlFor="wr-author-note">
                  {t.wrAuthorNote}
                </label>
                <textarea
                  id="wr-author-note"
                  rows={4}
                  value={settings.authorNote}
                  placeholder={t.wrAuthorNotePlaceholder}
                  onChange={(e) => updateSettings({ authorNote: e.target.value })}
                  className={`${inputClass} resize-y`}
                />
                <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {t.wrAuthorNoteHint}
                </p>
              </div>
              <div className="space-y-2 border-t border-ice-deep/10 pt-5 dark:border-white/10">
                <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 dark:border-white/10">
                  <span className="text-sm font-bold text-navy dark:text-white">
                    {t.wrSmartQuotes}
                  </span>
                  <input
                    type="checkbox"
                    checked={smartQuotes}
                    onChange={(e) => {
                      setSmartQuotes(e.target.checked);
                      savePrefs({ smartQuotes: e.target.checked });
                    }}
                    className="h-5 w-5 accent-[#0369a1]"
                  />
                </label>
              </div>
            </div>
          )}

          {rightPanel === "bible" && (
            <div className="flex min-h-0 flex-1 flex-col">
              {bibleForm ? (
                <form
                  onSubmit={(e) => void submitBibleForm(e)}
                  className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5"
                  noValidate
                >
                  <button
                    type="button"
                    onClick={() => {
                      pendingMentionRef.current = null;
                      setBibleForm(null);
                      if (pickerBibleReturnRef.current) {
                        pickerBibleReturnRef.current = false;
                        setRightPanel(null);
                        setPickerOpen(true);
                      }
                    }}
                    className="inline-flex min-h-[40px] items-center rounded-full px-2 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/15"
                  >
                    ← {t.wrBible}
                  </button>
                  <div>
                    <label className={labelClass} htmlFor="wr-bible-kind">
                      {t.wrBibleKind}
                    </label>
                    <select
                      id="wr-bible-kind"
                      value={bibleForm.kind}
                      onChange={(e) =>
                        setBibleForm((prev) =>
                          prev ? { ...prev, kind: e.target.value as BibleKind } : prev,
                        )
                      }
                      className={inputClass}
                    >
                      {BIBLE_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {bibleKindLabel(t, kind)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="wr-bible-name">
                      {t.wrBibleName}
                    </label>
                    <input
                      id="wr-bible-name"
                      value={bibleForm.name}
                      maxLength={120}
                      autoFocus={!bibleForm.name}
                      onChange={(e) =>
                        setBibleForm((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="wr-bible-summary">
                      {t.wrBibleSummary}
                    </label>
                    <textarea
                      id="wr-bible-summary"
                      rows={3}
                      value={bibleForm.summary}
                      placeholder={t.wrBibleSummaryPlaceholder}
                      onChange={(e) =>
                        setBibleForm((prev) =>
                          prev ? { ...prev, summary: e.target.value } : prev,
                        )
                      }
                      className={`${inputClass} resize-y`}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="wr-bible-details">
                      {t.wrBibleDetails}
                    </label>
                    <textarea
                      id="wr-bible-details"
                      rows={7}
                      value={bibleForm.details}
                      placeholder={t.wrBibleDetailsPlaceholder}
                      onChange={(e) =>
                        setBibleForm((prev) =>
                          prev ? { ...prev, details: e.target.value } : prev,
                        )
                      }
                      className={`${inputClass} resize-y`}
                    />
                  </div>
                  {bibleFormError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                      {bibleFormError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={bibleSaving}
                    className="aks-btn-primary w-full disabled:opacity-60"
                  >
                    {bibleSaving ? t.studioSaving : t.wrBibleSave}
                  </button>
                  {bibleForm.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const entry = bibleEntries.find((e) => e.id === bibleForm.id);
                        if (entry) void removeBibleEntry(entry);
                      }}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-red-300 px-4 text-sm font-bold text-red-700 transition hover:bg-red-50 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
                    >
                      {t.wrBibleDelete}
                    </button>
                  )}
                </form>
              ) : (
                <>
                  <div className="space-y-3 px-5 pt-4">
                    <input
                      type="search"
                      value={bibleSearch}
                      onChange={(e) => setBibleSearch(e.target.value)}
                      placeholder={t.wrBibleSearch}
                      aria-label={t.wrBibleSearch}
                      className={inputClass}
                    />
                    {/* Kata/Istilah lives here, separate from the
                        + Tambah page popup (Maulana, 2026-12-13). */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openBibleForm({ kind: "character" })}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-ice px-3 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
                      >
                        <RailIcon path={ICON.plus} />
                        {t.wrBibleNewCharacter}
                      </button>
                      <button
                        type="button"
                        onClick={() => openBibleForm({ kind: "term" })}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/30 transition hover:bg-ice-soft active:scale-[0.98] dark:text-ice-bright dark:ring-ice/40 dark:hover:bg-ice/10"
                      >
                        <RailIcon path={ICON.plus} />
                        {t.wrBibleNewTerm}
                      </button>
                    </div>
                    {bibleError && (
                      <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                        {t.wrBibleLoadError}
                      </p>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    {bibleEntries.length === 0 && !bibleError ? (
                      <div className="rounded-2xl border border-dashed border-ice-deep/25 px-4 py-8 text-center dark:border-white/20">
                        <p className="text-sm font-semibold leading-relaxed text-ink/60 dark:text-white/60">
                          {t.wrBibleEmpty}
                        </p>
                        <button
                          type="button"
                          onClick={() => openBibleForm()}
                          className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-ice px-5 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
                        >
                          <RailIcon path={ICON.plus} />
                          {t.wrBibleNew}
                        </button>
                      </div>
                    ) : filteredBible.length === 0 ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.wrBibleNoResults}
                      </p>
                    ) : (
                      BIBLE_KINDS.map((kind) => {
                        const group = filteredBible.filter((e) => e.kind === kind);
                        if (group.length === 0) return null;
                        return (
                          <section key={kind} className="mb-5">
                            <h3 className="pb-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                              {bibleKindLabel(t, kind)}
                            </h3>
                            <ul className="space-y-2">
                              {group.map((entry) => (
                                <li
                                  key={entry.id}
                                  className="rounded-2xl border border-ice-deep/15 p-3.5 dark:border-white/10"
                                >
                                  <p className="font-display text-[16px] font-bold text-navy dark:text-white">
                                    {entry.name}
                                  </p>
                                  {entry.summary && (
                                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
                                      {entry.summary}
                                    </p>
                                  )}
                                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRightPanel(null);
                                        insertToken(entry);
                                      }}
                                      className="inline-flex min-h-[36px] items-center rounded-full bg-ice-soft px-3 text-[13px] font-extrabold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright"
                                    >
                                      @ {t.wrBibleInsert}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openBibleForm({ entry })}
                                      className="inline-flex min-h-[36px] items-center rounded-full px-3 text-[13px] font-bold text-ink/75 ring-1 ring-ice-deep/20 transition hover:text-ice-deep dark:text-white/75 dark:ring-white/20 dark:hover:text-ice-bright"
                                    >
                                      {t.studioEdit}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`${t.wrBibleDelete}: ${entry.name}`}
                                      onClick={() => void removeBibleEntry(entry)}
                                      className="inline-flex min-h-[36px] items-center rounded-full px-3 text-[13px] font-bold text-red-700 ring-1 ring-red-300 transition hover:bg-red-50 dark:text-red-300 dark:ring-red-400/40 dark:hover:bg-red-500/10"
                                    >
                                      {t.studioDelete}
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </section>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Symbol dropdown: @ mention · / commands · ` format · ~ dialogue */}
      {menu && (
        <div
          ref={menuListRef}
          data-editor-menu
          role="listbox"
          aria-label={
            menu.kind === "mention"
              ? t.wrMentionDesc
              : menu.kind === "format"
                ? t.wrSymbolFormatDesc
                : menu.kind === "tilde"
                  ? t.wrSymbolTildeDesc
                  : t.wrSymbolSlashDesc
          }
          className="aks-popover fixed z-[60] max-h-[280px] w-[320px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
          style={{ left: menu.x, top: menu.y }}
        >
          <div className="px-3 pb-1.5 pt-2">
            <p className="text-sm font-extrabold text-navy dark:text-white">
              {menu.kind === "mention"
                ? t.wrMenuMentionTitle
                : menu.kind === "format"
                  ? t.wrMenuFormatTitle
                  : menu.kind === "tilde"
                    ? t.wrMenuTildeTitle
                    : t.wrMenuSlashTitle}
            </p>
            <p className="text-[11px] font-semibold text-ink/50 dark:text-white/50">
              {t.wrMenuHint}
            </p>
          </div>
          {menu.kind === "mention" &&
            (mentionOptions.length === 0 ? (
              <p className="px-3 py-2.5 text-sm font-semibold text-ink/60 dark:text-white/60">
                {t.wrBibleNoResults}
              </p>
            ) : (
              mentionOptions.map((option, i) => (
                <button
                  key={option.type === "entry" ? option.entry.id : `create-${option.kind}-${option.name}`}
                  type="button"
                  role="option"
                  data-menu-index={i}
                  aria-selected={i === menu.index}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setMenu((prev) => (prev ? { ...prev, index: i } : prev))}
                  onClick={() => selectMention(option)}
                  className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left transition ${
                    i === menu.index
                      ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      : "text-ink/85 dark:text-white/85"
                  }`}
                >
                  {option.type === "entry" ? (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">
                          {option.entry.name}
                        </span>
                        {option.entry.summary && (
                          <span className="block truncate text-xs font-medium opacity-70">
                            {option.entry.summary}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 rounded-full bg-ice/20 px-2 py-0.5 text-[11px] font-extrabold">
                        {bibleKindLabel(t, option.entry.kind)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-bold">
                      + {(option.kind === "character" ? t.wrBibleCreateCharacter : t.wrBibleCreateTerm).replace("{name}", option.name)}
                    </span>
                  )}
                </button>
              ))
            ))}
          {menu.kind !== "mention" &&
            (menuCommands.length === 0 ? (
              <p className="px-3 py-2.5 text-sm font-semibold text-ink/60 dark:text-white/60">
                {t.wrBibleNoResults}
              </p>
            ) : (
              menuCommands.map((command, i) => {
                const showGroup =
                  !menu.query &&
                  (i === 0 || menuCommands[i - 1].group !== command.group);
                const desc = commandDesc(command);
                return (
                  <div key={command.id}>
                    {showGroup && (
                      <p className="px-3 pb-1 pt-2.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
                        {groupLabel(command.group)}
                      </p>
                    )}
                    <button
                      type="button"
                      role="option"
                      data-menu-index={i}
                      aria-selected={i === menu.index}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() =>
                        setMenu((prev) => (prev ? { ...prev, index: i } : prev))
                      }
                      onClick={() => executeCommand(command)}
                      className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left transition ${
                        i === menu.index
                          ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                          : "text-ink/85 dark:text-white/85"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">
                          {commandLabel(command)}
                        </span>
                        {desc && (
                          <span className="block truncate text-xs font-medium opacity-70">
                            {desc}
                          </span>
                        )}
                      </span>
                      <code className="shrink-0 font-mono text-[11px] font-semibold opacity-45">
                        {TRIGGER_CHAR[menu.kind]}
                        {command.aliases[0]}
                      </code>
                    </button>
                  </div>
                );
              })
            ))}
        </div>
      )}

      {/* Dialogue tag suggestions (, at start / ," / ." ) */}
      {dialogueMenu && dialogueOptions.length > 0 && !menu && (
        <div
          ref={dialogueListRef}
          data-editor-menu
          role="listbox"
          aria-label={t.wrDialogueTags}
          className="aks-popover fixed z-[60] max-h-[280px] w-[240px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
          style={{ left: dialogueMenu.x, top: dialogueMenu.y }}
        >
          <p className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
            {t.wrDialogueTags}
          </p>
          {dialogueOptions.map((option, i) => (
            <button
              key={option}
              type="button"
              role="option"
              data-menu-index={i}
              aria-selected={i === dialogueMenu.index}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() =>
                setDialogueMenu((prev) => (prev ? { ...prev, index: i } : prev))
              }
              onClick={() => chooseDialogue(option)}
              className={`flex min-h-[40px] w-full items-center rounded-xl px-3 text-left text-sm font-bold transition ${
                i === dialogueMenu.index
                  ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                  : "text-ink/85 dark:text-white/85"
              }`}
            >
              {dialogueMenu.stage === "comma" ? `," ${option}` : option}
            </button>
          ))}
        </div>
      )}

      {/* Bible token popover */}
      {tokenPopover && (
        <div
          data-editor-menu
          role="dialog"
          aria-label={tokenPopover.name}
          className="aks-popover fixed z-[60] w-[320px] max-w-[calc(100vw-16px)] rounded-2xl bg-white p-4 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
          style={{ left: tokenPopover.x, top: tokenPopover.y }}
          onMouseLeave={() => setTokenPopover(null)}
        >
          {tokenPopover.entry ? (
            <>
              <p className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-display text-lg font-extrabold text-navy dark:text-white">
                  {tokenPopover.entry.name}
                </span>
                <span className="shrink-0 rounded-full bg-ice-soft px-2 py-0.5 text-[11px] font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                  {bibleKindLabel(t, tokenPopover.entry.kind)}
                </span>
              </p>
              {tokenPopover.entry.summary && (
                <p className="mt-2 text-sm leading-relaxed text-ink/80 dark:text-white/80">
                  {tokenPopover.entry.summary}
                </p>
              )}
              {tokenPopover.entry.details && (
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed text-ink/65 dark:text-white/65">
                  {tokenPopover.entry.details}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  const entry = tokenPopover.entry;
                  setTokenPopover(null);
                  if (entry) openBibleForm({ entry });
                }}
                className="mt-3 inline-flex min-h-[40px] items-center rounded-full bg-ice-soft px-4 text-sm font-extrabold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright"
              >
                {t.wrBibleEdit}
              </button>
            </>
          ) : (
            <p className="text-sm font-semibold text-ink/70 dark:text-white/70">
              <strong className="text-navy dark:text-white">{tokenPopover.name}</strong>
              <span className="mt-1 block">{t.wrTokenMissing}</span>
            </p>
          )}
        </div>
      )}

      {/* Preview modal (reader-faithful) */}
      {preview && (
        <div
          className="aks-fade-in fixed inset-0 z-[70] overflow-y-auto bg-navy-deeper/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t.wrPreview}
          onClick={() => setPreview(null)}
        >
          <div
            className="aks-modal-panel mx-auto my-6 w-[min(760px,calc(100vw-24px))] rounded-3xl bg-white px-6 py-10 shadow-lift dark:bg-graphite-surface sm:px-12"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="aks-kicker">{t.wrPreview}</p>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label={t.close}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-ink/60 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <RailIcon path={ICON.close} />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
              {novelTitle}
            </p>
            <h2 className="mt-3 text-center font-display text-[28px] font-extrabold leading-[1.15] tracking-tight text-navy dark:text-white sm:text-4xl">
              {preview.heading}
            </h2>
            <div className="mt-10 space-y-6 font-reader text-lg leading-[1.85] text-ink/95 dark:text-white/95 sm:text-xl sm:leading-[1.9]">
              {(() => {
                const lines = preview.body
                  .split("\n")
                  .filter((line) => line.trim().length > 0);
                return lines.map((line, i) => (
                  <FormattedBlock
                    key={i}
                    line={line}
                    lang={lang}
                    indent={shouldIndentParagraph(i === 0 ? null : lines[i - 1])}
                  />
                ));
              })()}
            </div>
            {preview.authorNote.trim() && (
              <aside className="mt-12 border-t border-ice-deep/15 pt-6 dark:border-white/10">
                <p className="aks-kicker">{t.wrAuthorNote}</p>
                <p className="mt-2 whitespace-pre-wrap font-reader text-[17px] italic leading-relaxed text-ink/85 dark:text-white/85">
                  {preview.authorNote}
                </p>
              </aside>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
