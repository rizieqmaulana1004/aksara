"use client";

// Dedicated writing editor (Maulana, 2026-12-13): full-screen page
// outside the app shell — slim top bar, left icon rail, centered
// book-like writing column, overlay chapter sidebar, right slide-over
// panels for chapter settings and the story bible ("Dunia Cerita").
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
import { autoPairDecision } from "@/lib/autoPair";
import {
  characterInsertText,
  detectDialogueContext,
  filterDialogueTags,
  tagInsertText,
  type DialogueStage,
} from "@/lib/dialogueTags";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  DEFAULT_CHAPTER_LABEL,
  FormattedBlock,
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
  createBibleEntry,
  createChapter,
  deleteBibleEntry,
  fetchBible,
  fetchMyNovels,
  fetchStudioChapter,
  fetchStudioChapters,
  patchBibleEntry,
  patchChapter,
  type BibleEntry,
  type BibleKind,
  type StudioChapterMeta,
} from "@/lib/studio";
import {
  EMPTY_BLOCK_HTML,
  blockToHtml,
  bodyToHtml,
  inlineToHtml,
  serializeEditor,
} from "@/lib/writeEditor";

interface WriteEditorClientProps {
  slug: string;
  /** Chapter number as string, or "new". */
  chapterParam: string;
}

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
  kind: "mention" | "slash";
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
  switch (kind) {
    case "character":
      return t.wrBibleKindCharacter;
    case "setting":
      return t.wrBibleKindSetting;
    case "lore":
      return t.wrBibleKindLore;
    case "item":
      return t.wrBibleKindItem;
    case "faction":
      return t.wrBibleKindFaction;
  }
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
  alignLeft: <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
  alignCenter: <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
  undo: <path d="M9 14 4 9l5-5M4 9h9a7 7 0 0 1 0 14h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9h-9a7 7 0 0 0 0 14h3" />,
  bible: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />,
  focus: <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />,
  typewriter: <path d="M4 5h16M4 9h16M8 13h8M12 17v4M9 21h6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
} as const;

export function WriteEditorClient({ slug, chapterParam }: WriteEditorClientProps) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [novelTitle, setNovelTitle] = useState(slug);
  const [chapters, setChapters] = useState<StudioChapterMeta[]>([]);
  const [chapterNumber, setChapterNumber] = useState<number | null>(null);
  const [label, setLabel] = useState(DEFAULT_CHAPTER_LABEL);
  const [numberInput, setNumberInput] = useState("1");
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [settings, setSettings] = useState<ChapterSettings>(DEFAULT_SETTINGS);
  const [showPublish, setShowPublish] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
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
  const [typewriter, setTypewriter] = useState(false);
  const [smartQuotes, setSmartQuotes] = useState(false);
  const [preview, setPreview] = useState<{
    body: string;
    heading: string;
    authorNote: string;
  } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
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
    kind: BlockKind;
  }>({ bold: false, italic: false, underline: false, kind: "paragraph" });

  const [bibleEntries, setBibleEntries] = useState<BibleEntry[]>([]);
  const [bibleError, setBibleError] = useState(false);
  const [bibleSearch, setBibleSearch] = useState("");
  const [bibleForm, setBibleForm] = useState<BibleFormState | null>(null);
  const [bibleSaving, setBibleSaving] = useState(false);
  const [bibleFormError, setBibleFormError] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const wordTargetRef = useRef<HTMLInputElement>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const chapterNumberRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const backupTimerRef = useRef<number | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingMentionRef = useRef<MenuState | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const parsedNumber = Number.parseInt(numberInput, 10);
  const displayNumber = Number.isFinite(parsedNumber) && parsedNumber > 0
    ? parsedNumber
    : (chapterNumber ?? 1);
  const cleanTitle = stripChapterTitlePrefix(title);
  const isPlaceholderTitle = PLACEHOLDER_TITLES.includes(cleanTitle);
  const headingPreview = formatChapterTitle(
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
    const body = serializeBody();
    setWordCount(countWords(body));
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
  });
  snapshotRef.current = { label, numberInput, title, settings, chapterNumber };

  const writeBackup = useCallback(() => {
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
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void saveNowRef.current();
    }, 1500);
  }, [updateStats, writeBackup]);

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
    const num = isNew ? null : Number.parseInt(chapterParam, 10);
    if (!isNew && (!num || num < 1)) {
      setLoadState("error");
      return;
    }
    const [novelsRes, chaptersRes, bibleRes, chapterRes] = await Promise.allSettled([
      fetchMyNovels(),
      fetchStudioChapters(slug),
      fetchBible(slug),
      num !== null ? fetchStudioChapter(slug, num) : Promise.resolve(null),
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
      const novel = novelsRes.value.find((n) => n.slug === slug);
      if (novel) setNovelTitle(novel.title);
    }
    if (bibleRes.status === "fulfilled") {
      setBibleEntries(bibleRes.value);
      setBibleError(false);
    } else {
      setBibleEntries([]);
      setBibleError(true);
    }

    let body = "";
    let loadedLabel = DEFAULT_CHAPTER_LABEL;
    let loadedTitle = "";
    let loadedSettings = DEFAULT_SETTINGS;
    let loadedNumber: number;
    if (num !== null) {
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
    chapterNumberRef.current = num;
    setChapterNumber(num);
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
    };
    if (editorRef.current) {
      editorRef.current.innerHTML = bodyToHtml(body);
    }
    dirtyRef.current = false;
    setSaveStatus("idle");
    setLastSavedAt(null);
    setWordCount(countWords(body));
    setIsEmpty(body.trim().length === 0);
    setLongParagraph(longestLineLength(body) > MAX_PARAGRAPH_CHARS);

    // Local backup differing from the server copy = unsaved work.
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

  // Editor preferences (typewriter / smart quotes).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const prefs = JSON.parse(raw) as { typewriter?: boolean; smartQuotes?: boolean };
        setTypewriter(Boolean(prefs.typewriter));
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

  const savePrefs = useCallback((next: { typewriter: boolean; smartQuotes: boolean }) => {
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

  const goToChapter = useCallback(
    async (target: number | "new") => {
      const current = chapterNumberRef.current;
      if (target !== "new" && target === current) {
        setSidebarOpen(false);
        return;
      }
      if (target === "new" && current === null && !dirtyRef.current) {
        setSidebarOpen(false);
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

  const applyRestore = useCallback(() => {
    if (!restoreBackup) return;
    setLabel(restoreBackup.label || DEFAULT_CHAPTER_LABEL);
    setNumberInput(String(restoreBackup.number || displayNumber));
    setTitle(stripChapterTitlePrefix(restoreBackup.title ?? ""));
    setSettings({ ...DEFAULT_SETTINGS, ...restoreBackup.settings });
    if (editorRef.current) {
      editorRef.current.innerHTML = bodyToHtml(restoreBackup.body);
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
      if (kind === "center") next.className = "nv-center";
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
      const sel = window.getSelection();
      if (!editor || !sel?.rangeCount) return;
      const range = sel.getRangeAt(0);
      const blocks = Array.from(editor.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && range.intersectsNode(child),
      );
      const targets = blocks.length > 0 ? blocks : [currentBlock()].filter(Boolean) as HTMLElement[];
      if (targets.length === 0) return;
      const first = targets[0];
      const offset = caretOffsetInBlock(first);
      let convertedFirst: HTMLElement | null = null;
      for (const block of targets) {
        if (block.dataset.kind === "divider" && kind !== "paragraph") continue;
        const converted = convertBlock(block, kind);
        if (!convertedFirst) convertedFirst = converted;
      }
      if (convertedFirst && kind !== "divider") placeCaret(convertedFirst, offset);
      markDirty();
    },
    [caretOffsetInBlock, convertBlock, currentBlock, markDirty, placeCaret],
  );

  const insertDivider = useCallback(() => {
    const block = currentBlock();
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
  }, [convertBlock, currentBlock, markDirty, placeCaret]);

  const exec = useCallback(
    (command: string) => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
      const sel = window.getSelection();
      const inEditor = sel?.anchorNode && editor.contains(sel.anchorNode);
      if (!inEditor) {
        // Editor was never focused (e.g. toolbar clicked first):
        // restore the last known range, else caret at the end.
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
      try {
        document.execCommand(command);
      } catch {
        // Unsupported command: ignore.
      }
      markDirty();
    },
    [markDirty, placeCaret],
  );

  const moveBlock = useCallback(
    (direction: -1 | 1) => {
      const block = currentBlock();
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
    [caretOffsetInBlock, currentBlock, markDirty, placeCaret],
  );

  const duplicateBlock = useCallback(() => {
    const block = currentBlock();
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

  const slashCommands = useMemo(
    () => [
      { id: "divider", aliases: ["pemisah", "divider"], label: t.wrDivider },
      { id: "heading", aliases: ["judul", "heading"], label: t.wrHeading },
      { id: "quote", aliases: ["kutipan", "quote"], label: t.wrQuote },
      { id: "character", aliases: ["karakter", "character", "tokoh"], label: `${t.wrBibleKindCharacter} — ${t.wrBible}` },
      { id: "setting", aliases: ["setting", "latar"], label: `${t.wrBibleKindSetting} — ${t.wrBible}` },
      { id: "lore", aliases: ["lore"], label: `${t.wrBibleKindLore} — ${t.wrBible}` },
      { id: "target", aliases: ["target"], label: t.wrSlashTarget },
      { id: "publish", aliases: ["terbit", "publish"], label: t.wrPublish },
      { id: "focus", aliases: ["fokus", "focus"], label: t.wrFocus },
      { id: "preview", aliases: ["pratinjau", "preview"], label: t.wrPreview },
      { id: "save", aliases: ["simpan", "save"], label: t.wrSaveNow },
      { id: "newChapter", aliases: ["bab-baru", "new-chapter", "babbaru"], label: t.wrSlashNewChapter },
    ],
    [t],
  );

  const filteredSlash = useMemo(() => {
    if (!menu || menu.kind !== "slash") return [];
    const q = menu.query.toLowerCase();
    if (!q) return slashCommands;
    return slashCommands.filter((cmd) =>
      cmd.aliases.some((alias) => alias.startsWith(q) || alias.includes(q)),
    );
  }, [menu, slashCommands]);

  const mentionOptions = useMemo((): ({ type: "entry"; entry: BibleEntry } | { type: "create"; name: string })[] => {
    if (!menu || menu.kind !== "mention") return [];
    const q = menu.query.toLowerCase();
    const matches: ({ type: "entry"; entry: BibleEntry } | { type: "create"; name: string })[] =
      bibleEntries
        .filter((entry) => !q || entry.name.toLowerCase().includes(q))
        .slice(0, 8)
        .map((entry) => ({ type: "entry" as const, entry }));
    const exact = bibleEntries.some(
      (entry) => entry.name.toLowerCase() === q && q.length > 0,
    );
    if (menu.query.trim() && !exact) {
      matches.push({ type: "create", name: menu.query.trim() });
    }
    return matches;
  }, [bibleEntries, menu]);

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
    const mention = before.match(/(^|[\s("“])@([^\s@]{0,40})$/);
    if (mention) {
      openMenuAtCaret("mention", mention[2], node as Text, offset - mention[2].length - 1, offset);
      return;
    }
    const slash = before.match(/(^|\s)\/([a-zA-Z-]{0,24})$/);
    if (slash) {
      openMenuAtCaret("slash", slash[2], node as Text, offset - slash[2].length - 1, offset);
      return;
    }
    setMenu(null);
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

  const executeSlash = useCallback(
    (commandId: string) => {
      if (!menu) return;
      const m = menu;
      setMenu(null);
      removeMenuText(m);
      switch (commandId) {
        case "divider":
          insertDivider();
          break;
        case "heading":
          setBlockKind("heading");
          break;
        case "quote":
          setBlockKind("quote");
          break;
        case "character":
          openBibleForm({ kind: "character" });
          break;
        case "setting":
          openBibleForm({ kind: "setting" });
          break;
        case "lore":
          openBibleForm({ kind: "lore" });
          break;
        case "target":
          setRightPanel("settings");
          window.setTimeout(() => wordTargetRef.current?.focus(), 350);
          break;
        case "publish":
          if (!snapshotRef.current.settings.isPublished) {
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
      }
      markDirty();
    },
    // openPreview is defined below; referenced through closure at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goToChapter, insertDivider, markDirty, menu, openBibleForm, removeMenuText, saveNow, setBlockKind],
  );

  const selectMention = useCallback(
    (option: { type: "entry"; entry: BibleEntry } | { type: "create"; name: string }) => {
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
        openBibleForm({ kind: "character", name: option.name });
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
      } catch {
        setBibleFormError(t.wrBibleLoadError);
      } finally {
        setBibleSaving(false);
      }
    },
    [bibleForm, bibleSaving, insertTokenAtRange, markDirty, slug, t],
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
      body: serializeBody(),
      heading: formatChapterTitle(
        snap.label,
        number,
        clean && !PLACEHOLDER_TITLES.includes(clean) ? clean : t.wrUntitled,
      ),
      authorNote: snap.settings.authorNote,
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
    ? dialogueMenu.stage === "tag"
      ? filterDialogueTags(lang, dialogueMenu.query).slice(0, 8)
      : bibleEntries
          .filter(
            (entry) =>
              entry.kind === "character" &&
              (!dialogueMenu.query ||
                entry.name.toLowerCase().includes(dialogueMenu.query.toLowerCase())),
          )
          .slice(0, 8)
          .map((entry) => entry.name)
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
      range.setEnd(node, Math.min(replaceStart + dialogueMenu.query.length, node.length));
      sel?.removeAllRanges();
      sel?.addRange(range);
      document.execCommand(
        "insertText",
        false,
        stage === "tag" ? tagInsertText(value, hadSpace) : characterInsertText(value),
      );
      setDialogueMenu(null);
      markDirty();
      if (stage === "tag") window.setTimeout(detectDialogue, 0);
    },
    [detectDialogue, dialogueMenu, markDirty],
  );

  const onEditorInput = useCallback(
    (e: FormEvent<HTMLDivElement>) => {
      const native = e.nativeEvent as InputEvent;
      if (native.inputType === "insertText") {
        applySmartQuotes(native.data);
        applyInlineAutoformat();
      }
      detectMenu();
      detectDialogue();
      setIsEmpty((editorRef.current?.textContent ?? "").trim().length === 0);
      markDirty();
      if (typewriter) {
        const block = currentBlock();
        const scroller = scrollRef.current;
        if (block && scroller) {
          const blockRect = block.getBoundingClientRect();
          const scrollerRect = scroller.getBoundingClientRect();
          const delta =
            blockRect.top + blockRect.height / 2 -
            (scrollerRect.top + scrollerRect.height / 2);
          if (Math.abs(delta) > 90) {
            scroller.scrollBy({ top: delta, behavior: "auto" });
          }
        }
      }
    },
    [applyInlineAutoformat, applySmartQuotes, currentBlock, detectDialogue, detectMenu, markDirty, typewriter],
  );

  const onEditorKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      // Menu navigation wins over everything else.
      if (menu) {
        const optionsCount =
          menu.kind === "mention" ? mentionOptions.length : filteredSlash.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const delta = e.key === "ArrowDown" ? 1 : -1;
          setMenu((prev) =>
            prev
              ? {
                  ...prev,
                  index:
                    optionsCount === 0
                      ? 0
                      : (prev.index + delta + optionsCount) % optionsCount,
                }
              : prev,
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          if (optionsCount > 0) {
            e.preventDefault();
            const index = Math.min(menu.index, optionsCount - 1);
            if (menu.kind === "mention") selectMention(mentionOptions[index]);
            else executeSlash(filteredSlash[index].id);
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

      if (dialogueMenu && dialogueOptions.length > 0) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const delta = e.key === "ArrowDown" ? 1 : -1;
          setDialogueMenu((prev) =>
            prev
              ? {
                  ...prev,
                  index:
                    (prev.index + delta + dialogueOptions.length) %
                    dialogueOptions.length,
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

      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        moveBlock(e.key === "ArrowUp" ? -1 : 1);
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

      // Auto-pair brackets/quotes (lib/autoPair.ts).
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const sel = window.getSelection();
        const editor = editorRef.current;
        if (sel?.rangeCount && editor && sel.anchorNode && editor.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          const node = sel.anchorNode;
          const inText = node.nodeType === 3;
          const text = inText ? (node.textContent ?? "") : "";
          const offset = inText ? sel.anchorOffset : 0;
          const action = autoPairDecision({
            key: e.key,
            before: inText && offset > 0 ? text[offset - 1] : "",
            after: inText && offset < text.length ? text[offset] : "",
            hasSelection: !sel.isCollapsed,
            smartQuotes,
            unmatchedQuote: (() => {
              const blockText = currentBlock()?.textContent ?? "";
              const opens = (blockText.match(/[“"]/g) ?? []).length;
              const closes = (blockText.match(/”/g) ?? []).length;
              return opens > closes;
            })(),
          });
          if (action.kind === "insert-pair" && inText) {
            e.preventDefault();
            document.execCommand("insertText", false, action.open + action.close);
            const caret = window.getSelection();
            if (caret?.anchorNode?.nodeType === 3 && caret.anchorOffset > 0) {
              caret.collapse(caret.anchorNode, caret.anchorOffset - 1);
            }
            markDirty();
            return;
          }
          if (action.kind === "overtype" && inText) {
            e.preventDefault();
            sel.collapse(node, offset + 1);
            return;
          }
          if (action.kind === "delete-pair" && inText) {
            e.preventDefault();
            const del = document.createRange();
            del.setStart(node, offset - 1);
            del.setEnd(node, offset + 1);
            sel.removeAllRanges();
            sel.addRange(del);
            document.execCommand("delete");
            markDirty();
            return;
          }
          if (action.kind === "wrap") {
            e.preventDefault();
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
            return;
          }
        }
      }

      const block = currentBlock();
      if (!block) return;
      const blockText = (block.textContent ?? "").trim();
      const atEnd = caretOffsetInBlock(block) >= (block.textContent ?? "").length;

      if (e.key === " " && atEnd) {
        if (blockText === "#" || blockText === "##") {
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
        if (blockText === "***") {
          e.preventDefault();
          block.innerHTML = "<br>";
          insertDivider();
          return;
        }
        const kind = block.dataset.kind;
        if ((kind === "heading" || kind === "quote" || kind === "center") && atEnd) {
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
      executeSlash,
      filteredSlash,
      insertDivider,
      markDirty,
      mentionOptions,
      menu,
      moveBlock,
      placeCaret,
      selectMention,
      smartQuotes,
    ],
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
      document.execCommand("insertHTML", false, inlineToHtml(lines[0].replace(/^(##?|>|::center::)\s+/, "")));
      if (lines.length > 1 && block) {
        let anchor: HTMLElement = block;
        for (const line of lines.slice(1)) {
          const holder = document.createElement("div");
          holder.innerHTML = blockToHtml(line);
          const el = holder.firstElementChild as HTMLElement;
          anchor.after(el);
          anchor = el;
        }
        placeCaret(anchor, (anchor.textContent ?? "").length);
      }
      markDirty();
    },
    [currentBlock, markDirty, placeCaret],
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
        try {
          bold = document.queryCommandState("bold");
          italic = document.queryCommandState("italic");
          underline = document.queryCommandState("underline");
        } catch {
          // queryCommandState unsupported: rail just shows inactive.
        }
        setMarks({
          bold,
          italic,
          underline,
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
        setHelpOpen(true);
        return;
      }
      if (e.key === "?" && !inField) {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (e.key === "Escape") {
        if (menu) setMenu(null);
        else if (tokenPopover) setTokenPopover(null);
        else if (preview) setPreview(null);
        else if (helpOpen) setHelpOpen(false);
        else if (rightPanel) setRightPanel(null);
        else if (sidebarOpen) setSidebarOpen(false);
        else if (focusMode) setFocusMode(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [focusMode, helpOpen, menu, preview, rightPanel, saveNow, sidebarOpen, tokenPopover]);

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
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[15px] transition duration-150 active:scale-95 [@media(max-height:680px)]:h-8 [@media(max-height:680px)]:w-8 max-sm:h-10 max-sm:w-10 ${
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
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
              chapter.isPublished
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
                : "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-white/70"
            }`}
          >
            {chapter.isPublished ? t.studioPublished : t.studioDraft}
          </span>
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

  const shortcutRows: [string, string][] = [
    ["Ctrl/⌘ + B", t.wrBold],
    ["Ctrl/⌘ + I", t.wrItalic],
    ["Ctrl/⌘ + U", t.wrUnderline],
    ["Ctrl/⌘ + S", t.wrSaveNow],
    ["Ctrl/⌘ + Shift + F", t.wrFocus],
    ["Ctrl/⌘ + /  ·  ?", t.wrShortcuts],
    ["Alt + ↑ / ↓", t.wrMoveParagraph],
    ["Ctrl/⌘ + D", t.wrDuplicateParagraph],
    ["@", t.wrMentionDesc],
    ["/", t.wrSlashDesc],
    ["#  >  ***  **  *  __", t.wrMarkdownDesc],
    ["Esc", t.wrEscDesc],
  ];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-ink dark:bg-graphite dark:text-white">
      {/* Slim top bar */}
      {!focusMode && (
        <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-ice-deep/15 bg-white/95 px-3 backdrop-blur dark:border-white/10 dark:bg-graphite/95 sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label={t.wrOpenChapterList}
            title={t.wrOpenChapterList}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-ice-soft active:scale-[0.97] dark:hover:bg-white/10"
          >
            <LogoMark className="h-8 w-8" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold leading-tight text-navy dark:text-white">
              {novelTitle}
            </p>
            <p className="truncate text-xs font-semibold leading-tight text-ink/60 dark:text-white/60">
              {headingPreview}
              {settings.isPublished && ` · ${t.studioPublished}`}
              {settings.scheduledAt &&
                ` · ${t.wrScheduledAt.replace("{date}", new Date(settings.scheduledAt).toLocaleString(lang === "id" ? "id-ID" : "en-US"))}`}
            </p>
          </div>
          <div className="hidden shrink-0 items-center gap-3 text-xs font-semibold text-ink/60 dark:text-white/60 lg:flex">
            <span role="status" className={saveStatus === "error" ? "font-bold text-red-600 dark:text-red-400" : ""}>
              {saveStatusText}
            </span>
            <span>
              {wordCount.toLocaleString(lang === "id" ? "id-ID" : "en-US")} {t.words} ·{" "}
              {t.wrReadMinutes.replace("{count}", String(readMinutes))}
            </span>
            {settings.wordTarget > 0 && (
              <span className="flex items-center gap-2">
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
          </div>
          <button
            type="button"
            onClick={openPreview}
            className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-ice-deep/25 px-3 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:text-white dark:hover:text-ice-bright sm:px-4"
          >
            {t.wrPreview}
          </button>
          <button
            type="button"
            onClick={() => setRightPanel("settings")}
            className="hidden min-h-[40px] shrink-0 items-center rounded-full border border-ice-deep/25 px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:text-white dark:hover:text-ice-bright sm:inline-flex"
          >
            {t.wrSettings}
          </button>
          <button
            type="button"
            onClick={() => void publishToggle()}
            className={
              settings.isPublished
                ? "inline-flex min-h-[40px] shrink-0 items-center rounded-full bg-ice-soft px-3 text-sm font-extrabold text-ice-deep ring-1 ring-ice/40 transition hover:bg-ice/25 active:scale-[0.98] dark:bg-ice/15 dark:text-ice-bright sm:px-4"
                : "inline-flex min-h-[40px] shrink-0 items-center rounded-full bg-ice px-3 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] sm:px-4"
            }
          >
            {settings.isPublished ? `✓ ${t.wrUnpublish}` : t.wrPublish}
          </button>
        </header>
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* Left icon rail (bottom bar on small screens) */}
        {!focusMode && (
          <nav
            aria-label={t.wrShortcuts}
            className="z-30 flex w-14 shrink-0 flex-col items-center gap-0.5 overflow-hidden border-r border-ice-deep/15 bg-white py-2 dark:border-white/10 dark:bg-graphite max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:h-14 max-sm:w-auto max-sm:flex-row max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:border-r-0 max-sm:border-t max-sm:bg-white/95 max-sm:px-2 max-sm:py-1 max-sm:backdrop-blur dark:max-sm:bg-graphite/95"
          >
            {railButton(`${t.wrBold} (Ctrl+B)`, <span className="font-extrabold">B</span>, () => exec("bold"), marks.bold)}
            {railButton(`${t.wrItalic} (Ctrl+I)`, <span className="font-reader italic">I</span>, () => exec("italic"), marks.italic)}
            {railButton(`${t.wrUnderline} (Ctrl+U)`, <span className="underline underline-offset-4">U</span>, () => exec("underline"), marks.underline)}
            {railDivider}
            {railButton(t.wrHeading, <span className="font-display font-extrabold">H</span>, () =>
              setBlockKind(marks.kind === "heading" ? "paragraph" : "heading"),
              marks.kind === "heading",
            )}
            {railButton(t.wrQuote, <RailIcon path={ICON.quote} />, () =>
              setBlockKind(marks.kind === "quote" ? "paragraph" : "quote"),
              marks.kind === "quote",
            )}
            {railButton(t.wrDivider, <span aria-hidden="true">❦</span>, insertDivider)}
            {railDivider}
            {railButton(t.wrAlignLeft, <RailIcon path={ICON.alignLeft} />, () => setBlockKind("paragraph"), marks.kind === "paragraph")}
            {railButton(t.wrAlignCenter, <RailIcon path={ICON.alignCenter} />, () =>
              setBlockKind(marks.kind === "center" ? "paragraph" : "center"),
              marks.kind === "center",
            )}
            {railDivider}
            {railButton(t.wrUndo, <RailIcon path={ICON.undo} />, () => exec("undo"))}
            {railButton(t.wrRedo, <RailIcon path={ICON.redo} />, () => exec("redo"))}
            <span className="flex-1 max-sm:hidden" />
            {railButton(t.wrBible, <RailIcon path={ICON.bible} />, () => setRightPanel("bible"), rightPanel === "bible")}
            {railButton(t.wrTypewriter, <RailIcon path={ICON.typewriter} />, () => {
              const next = !typewriter;
              setTypewriter(next);
              savePrefs({ typewriter: next, smartQuotes });
            }, typewriter)}
            {railButton(`${t.wrFocus} (Ctrl+Shift+F)`, <RailIcon path={ICON.focus} />, () => setFocusMode(true))}
            {railButton(`${t.wrShortcuts} (?)`, <span className="font-extrabold">?</span>, () => setHelpOpen(true))}
          </nav>
        )}

        {/* Writing column */}
        <main ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[720px] px-5 pb-[45vh] pt-8 max-sm:pb-[50vh] sm:px-8 sm:pt-12">
            {/* Chapter naming: [label] [number] - [title] */}
            <div
              key={shakeKey}
              className={shakeKey > 0 && titleError ? "aks-shake" : undefined}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-display text-[26px] font-extrabold leading-tight tracking-tight text-navy dark:text-white sm:text-[32px]">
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
                  className="w-[5.5ch] min-w-[4ch] border-b-2 border-transparent bg-transparent text-ice-deep outline-none transition placeholder:text-ink/30 focus:border-ice dark:text-ice-bright"
                  style={{ width: `${Math.max(4, label.length + 1)}ch` }}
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
                  style={{ width: `${Math.max(2, numberInput.length + 1.5)}ch` }}
                  className={`border-b-2 border-transparent bg-transparent text-ice-deep outline-none transition focus:border-ice dark:text-ice-bright ${numberless ? "opacity-40" : ""}`}
                />
                <span aria-hidden="true" className="text-ink/40 dark:text-white/40">-</span>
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
                  className={`min-w-[12ch] flex-1 border-b-2 bg-transparent outline-none transition placeholder:text-ink/30 dark:placeholder:text-white/30 ${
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
                className={`mt-2 text-xs font-semibold lg:hidden ${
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
              onInput={onEditorInput}
              onKeyDown={onEditorKeyDown}
              onPaste={onEditorPaste}
              onClick={(e) => {
                const token = (e.target as HTMLElement).closest<HTMLElement>(".nv-bible-token");
                if (token) openTokenPopover(token);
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
          <p className="shrink-0 truncate px-4 pt-2 text-sm font-extrabold text-navy dark:text-white" title={novelTitle}>
            {novelTitle}
          </p>
          <div className="shrink-0 px-4 pt-3">
            <button
              type="button"
              aria-expanded={addMenuOpen}
              onClick={() => setAddMenuOpen((v) => !v)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
            >
              <RailIcon path={ICON.plus} />
              {t.wrAddMenu}
              <span aria-hidden="true" className={`transition-transform ${addMenuOpen ? "rotate-180" : ""}`}>▾</span>
            </button>
            {addMenuOpen && (
              <ul className="aks-fade-in mt-2 space-y-0.5 rounded-2xl border border-ice-deep/15 p-1.5 dark:border-white/10">
                <li>
                  <button
                    type="button"
                    onClick={() => { setAddMenuOpen(false); void goToChapter("new"); }}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold text-ink/85 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                  >
                    <RailIcon path={ICON.plus} /> {t.wrAddChapter}
                  </button>
                </li>
                {BIBLE_KINDS.map((kind) => (
                  <li key={kind}>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMenuOpen(false);
                        setSidebarOpen(false);
                        openBibleForm({ kind });
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold text-ink/85 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                    >
                      <RailIcon path={ICON.plus} /> {t.wrAddMenu} {bibleKindLabel(t, kind)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4">
            {chapterNumber === null && (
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
                      <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-extrabold dark:bg-white/10">
                        {t.studioDraft}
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
            <p className="px-2 pb-1 pt-5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
              {t.wrBible}
              {bibleEntries.length > 0 && ` · ${bibleEntries.length}`}
            </p>
            {bibleEntries.length === 0 ? (
              <p className="px-2 text-sm font-semibold text-ink/55 dark:text-white/55">
                {t.wrBibleEmpty}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {bibleEntries.slice(0, 12).map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      title={entry.name}
                      onClick={() => {
                        setSidebarOpen(false);
                        openBibleForm({ entry });
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-ink/80 transition hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                    >
                      <span className="min-w-0 flex-1 truncate text-[15px]">{entry.name}</span>
                      <span className="shrink-0 rounded-full bg-ice-soft px-2 py-0.5 text-[11px] font-extrabold text-ice-deep dark:bg-white/10 dark:text-white/70">
                        {bibleKindLabel(t, entry.kind)}
                      </span>
                    </button>
                  </li>
                ))}
                {bibleEntries.length > 12 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => { setSidebarOpen(false); setRightPanel("bible"); }}
                      className="px-3 py-2 text-sm font-extrabold text-ice-deep hover:underline dark:text-ice-bright"
                    >
                      +{bibleEntries.length - 12} · {t.wrBible}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
          <div className="shrink-0 border-t border-ice-deep/10 px-4 py-3 dark:border-white/10">
            <Link
              href={`/studio/novels/${slug}`}
              className="inline-flex min-h-[44px] items-center rounded-full px-2 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/15"
            >
              ← {t.wrBackToStudio}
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
          className="aks-drawer-panel-right absolute inset-y-0 right-0 flex w-[380px] max-w-[92vw] flex-col border-l border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex items-center justify-between px-5 pt-4">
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

          {rightPanel === "settings" && (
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
                    {t.wrTypewriter}
                  </span>
                  <input
                    type="checkbox"
                    checked={typewriter}
                    onChange={(e) => {
                      setTypewriter(e.target.checked);
                      savePrefs({ typewriter: e.target.checked, smartQuotes });
                    }}
                    className="h-5 w-5 accent-[#0369a1]"
                  />
                </label>
                <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 dark:border-white/10">
                  <span className="text-sm font-bold text-navy dark:text-white">
                    {t.wrSmartQuotes}
                  </span>
                  <input
                    type="checkbox"
                    checked={smartQuotes}
                    onChange={(e) => {
                      setSmartQuotes(e.target.checked);
                      savePrefs({ typewriter, smartQuotes: e.target.checked });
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
                    <button
                      type="button"
                      onClick={() => openBibleForm()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
                    >
                      <RailIcon path={ICON.plus} />
                      {t.wrBibleNew}
                    </button>
                    {bibleError && (
                      <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                        {t.wrBibleLoadError}
                      </p>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    {bibleEntries.length === 0 && !bibleError ? (
                      <p className="text-sm font-semibold leading-relaxed text-ink/60 dark:text-white/60">
                        {t.wrBibleEmpty}
                      </p>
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

      {/* @-mention / slash dropdown */}
      {menu && (
        <div
          data-editor-menu
          role="listbox"
          aria-label={menu.kind === "mention" ? t.wrMentionDesc : t.wrSlashDesc}
          className="aks-popover fixed z-[60] max-h-[280px] w-[320px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
          style={{ left: menu.x, top: menu.y }}
        >
          {menu.kind === "mention" &&
            (mentionOptions.length === 0 ? (
              <p className="px-3 py-2.5 text-sm font-semibold text-ink/60 dark:text-white/60">
                {t.wrBibleNoResults}
              </p>
            ) : (
              mentionOptions.map((option, i) => (
                <button
                  key={option.type === "entry" ? option.entry.id : `create-${option.name}`}
                  type="button"
                  role="option"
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
                      + {t.wrBibleCreateNew.replace("{name}", option.name)}
                    </span>
                  )}
                </button>
              ))
            ))}
          {menu.kind === "slash" &&
            (filteredSlash.length === 0 ? (
              <p className="px-3 py-2.5 text-sm font-semibold text-ink/60 dark:text-white/60">
                {t.wrBibleNoResults}
              </p>
            ) : (
              filteredSlash.map((command, i) => (
                <button
                  key={command.id}
                  type="button"
                  role="option"
                  aria-selected={i === menu.index}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setMenu((prev) => (prev ? { ...prev, index: i } : prev))}
                  onClick={() => executeSlash(command.id)}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left transition ${
                    i === menu.index
                      ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      : "text-ink/85 dark:text-white/85"
                  }`}
                >
                  <code className="shrink-0 rounded-md bg-ice-soft px-1.5 py-0.5 text-xs font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                    /{command.aliases[0]}
                  </code>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">
                    {command.label}
                  </span>
                </button>
              ))
            ))}
        </div>
      )}

      {/* Dialogue tag suggestions (," / ." ) */}
      {dialogueMenu && dialogueOptions.length > 0 && !menu && (
        <div
          data-editor-menu
          role="listbox"
          aria-label={t.wrDialogueTags}
          className="aks-popover fixed z-[60] max-h-[280px] w-[240px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
          style={{ left: dialogueMenu.x, top: dialogueMenu.y }}
        >
          <p className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
            {dialogueMenu.stage === "tag" ? t.wrDialogueTags : t.wrBibleKindCharacter}
          </p>
          {dialogueOptions.map((option, i) => (
            <button
              key={option}
              type="button"
              role="option"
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
              {option}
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
              {preview.body
                .split("\n")
                .filter((line) => line.trim().length > 0)
                .map((line, i) => (
                  <FormattedBlock key={i} line={line} />
                ))}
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

      {/* Shortcuts help modal */}
      {helpOpen && (
        <div
          className="aks-fade-in fixed inset-0 z-[70] flex items-end justify-center bg-navy-deeper/50 backdrop-blur-sm sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t.wrHelpTitle}
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="aks-modal-panel max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-lift dark:bg-graphite-surface sm:max-w-lg sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-xl font-extrabold text-navy dark:text-white">
                {t.wrHelpTitle}
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label={t.close}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-ink/60 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <RailIcon path={ICON.close} />
              </button>
            </div>
            <dl className="mt-4 space-y-1">
              {shortcutRows.map(([keys, description]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-4 rounded-xl px-3 py-2 odd:bg-ice-soft/50 dark:odd:bg-white/5"
                >
                  <dt>
                    <kbd className="rounded-md bg-ice-soft px-2 py-1 font-mono text-xs font-bold text-ice-deep ring-1 ring-ice-deep/20 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/30">
                      {keys}
                    </kbd>
                  </dt>
                  <dd className="min-w-0 flex-1 text-right text-sm font-semibold text-ink/80 dark:text-white/80">
                    {description}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 space-y-2 border-t border-ice-deep/10 pt-4 dark:border-white/10">
              <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 dark:border-white/10">
                <span className="text-sm font-bold text-navy dark:text-white">
                  {t.wrTypewriter}
                </span>
                <input
                  type="checkbox"
                  checked={typewriter}
                  onChange={(e) => {
                    setTypewriter(e.target.checked);
                    savePrefs({ typewriter: e.target.checked, smartQuotes });
                  }}
                  className="h-5 w-5 accent-[#0369a1]"
                />
              </label>
              <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-ice-deep/15 px-4 dark:border-white/10">
                <span className="text-sm font-bold text-navy dark:text-white">
                  {t.wrSmartQuotes}
                </span>
                <input
                  type="checkbox"
                  checked={smartQuotes}
                  onChange={(e) => {
                    setSmartQuotes(e.target.checked);
                    savePrefs({ typewriter, smartQuotes: e.target.checked });
                  }}
                  className="h-5 w-5 accent-[#0369a1]"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
