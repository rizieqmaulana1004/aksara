"use client";

// Editor Studio (Maulana, 2026-12-13): dashboard from
// GET /author/editor-dashboard — contract books (editor + translator,
// translator book = translated novel), chapters awaiting review,
// pending suggestion counts, proposal stats, earnings + forecast,
// contract terms, deadline queue, review progress. Per selected book:
// consistency/dialogue/readability checkers, style guide (private
// notes document titled "Style Guide" with JSON body; editors are
// read-only on documents server-side, so their edits fall back to
// localStorage — labelled honestly), review checklist (local),
// manuscript search, personal dictionary (local), and a local-only
// portfolio / sample-edit section (no backend profile endpoint).
// Editor chapters open the writer's editor room as a guest
// (/studio/write/<slug>/<number>): read + stabilo + comment +
// per-sentence suggestions, never direct edit. Translator keeps
// the SuggestionModePanel overlay on the translated novel.

import { PendingLink } from "./PendingLink";
import { useRouter } from "next/navigation";
import { SkeletonLines } from "@/components/LogoLoader";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError, fetchChapterContent, fetchNotifications } from "@/lib/api";
import {
  EMPTY_JOB_STATS,
  buildQueue,
  fetchEditorQueue,
  jobAcceptanceRate,
  scopedQueueChapters,
  sumJobTotals,
  type EditorQueueData,
  type QueueBook,
  type QueueChapter,
} from "@/lib/editorQueue";
import {
  fetchTermbase,
  fetchTranslationSource,
  type TermbaseEntry,
} from "@/lib/marketplace";
import { EditorQueue } from "./EditorQueue";
import { EditorWorkspace } from "./EditorWorkspace";
import { TranslatorWorkbench } from "./TranslatorWorkbench";

type EditorDashboard = EditorQueueData;
type EditorDashboardBook = QueueBook;
type EditorDashboardChapter = QueueChapter;
import { useAuth } from "@/lib/auth";
import { humanizeKey } from "@/lib/apiShape";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  createDocument,
  fetchBible,
  fetchDocument,
  fetchEarningsBreakdown,
  fetchEarningsSeries,
  type EarningsSeries,
  fetchDocuments,
  fetchStudioChapter,
  fetchStudioChapters,
  patchDocument,
  type BibleEntry,
} from "@/lib/studio";
import {
  REVIEW_CATEGORIES,
  REVIEW_CATEGORY_LABELS,
  checkConsistency,
  checkDialoguePunctuationChapters,
  createReviewChecklist,
  readabilityForChapters,
  reviewCompletion,
  setReviewItemNote,
  sortDeadlineQueue,
  toggleReviewItem,
  type ReviewChecklist,
} from "@/lib/editorChecks";
import {
  addDictionaryWords,
  findUnknownWords,
  forecastEarnings,
  normalizePersonalDictionary,
  removeDictionaryWords,
  reviewProgress,
  searchManuscript,
  wordDiff,
  type PersonalDictionary,
} from "@/lib/editorEase";
import {
  checkSpellingChoices,
  createStyleGuide,
  mergeGlossaryFromKata,
  parseStyleGuide,
  serializeStyleGuide,
  styleGuideConsistencyInputs,
  upsertCharacterVoice,
  upsertSpellingChoice,
  type StyleGuide,
} from "@/lib/styleGuide";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  UnderlineTabs,
  contractStatusLabel,
  contractStatusTone,
  languageName,
} from "./MarketplaceUi";
import { ghostButtonClass } from "./MarketplaceUi";
import {
  EmptyState,
  LoadingCards,
  StudioHeader,
  StudioSection,
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  studioPageClass,
} from "./StudioUi";
import { SuggestionModePanel } from "./SuggestionModePanel";
import type { ContractStatus } from "@/lib/marketplace";
import { mirrorStudioTool, syncStudioTool } from "@/lib/studioToolsSync";
import { WorkerProfileForm } from "./WorkerProfileForm";
import {
  EditorRolePanel,
  StudioSubTabs,
  StudioTabPanel,
  TranslatorRolePanel,
} from "./StudioRolePanels";
import { ManuscriptCheck } from "./ManuscriptCheck";
import { StudioShell, type StudioShellAction } from "./StudioShell";
import { PayoutLinkCard } from "./PayoutPanel";
import {
  resolveStudioSection,
  type StudioSectionKey,
} from "@/lib/studioShell";
import { TermbaseManager } from "./TermbaseManager";

interface ChapterBody {
  id: string;
  number: number;
  title: string;
  body: string;
}

function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable — the feature just won't persist.
  }
}

const MAX_BODY_CHAPTERS = 40;


type EditorTopTab = "home" | "work" | "stats";

const EDITOR_TAB_ICONS = {
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-6h5v6",
  briefcase:
    "M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 6V5a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v1M3 13h18",
  chart: "M3 3v18h18M8 17V9M13 17V5M18 17v-7",
};

/** Headline tengah persis Studio Penulis (tanpa header besar +
 *  tombol rame di kanan). */
function EditorStudioHeadline({ title }: { title: string }) {
  return (
    <h1 className="flex items-center justify-center gap-2.5 text-center font-reader text-[30px] font-bold leading-tight text-ink dark:text-white sm:text-[34px]">
      <span className="text-ice-calm dark:text-ice" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-8 w-8"
        >
          <path d="m9 11-6 6v3h9l3-3" />
          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
        </svg>
      </span>
      {title}
    </h1>
  );
}

/**
 * Kerangka Studio Editor = kerangka Studio Penulis (Rizieq,
 * 2026-12-21): headline tengah + tab pill
 * Beranda|Pekerjaan|Statistik rata selebar halaman, tanpa sidebar
 * kiri dobel dan tanpa header besar bertombol. Tab Pekerjaan
 * menggantikan tab Karya Penulis: tombolnya Terima Job Baru +
 * Studio Kerja, tanpa Buat Novel Baru/Buat Fanfic/Import/Export
 * naskah. Section lama (antrean/naskah kontrak/ruang kerja/
 * lowongan/profil/penghasilan) tetap hidup di balik tiga tab itu
 * — lihat pemetaan topTab di EditorStudioClient. Studio
 * Penerjemah belum diminta berubah, jadi tetap memakai
 * StudioShell lama.
 */
function EditorStudioFrame({
  editor,
  title,
  topTab,
  onTopTab,
  belowTabs,
  subtitle,
  primaryAction,
  secondaryAction,
  activeSection,
  onSelectSection,
  sectionBadges,
  navFooter,
  children,
}: {
  editor: boolean;
  title: string;
  topTab: EditorTopTab;
  onTopTab: (tab: EditorTopTab) => void;
  belowTabs?: ReactNode;
  subtitle?: string;
  primaryAction?: StudioShellAction;
  secondaryAction?: StudioShellAction;
  activeSection: StudioSectionKey;
  onSelectSection: (section: StudioSectionKey) => void;
  sectionBadges?: Partial<Record<StudioSectionKey, number>>;
  navFooter?: ReactNode;
  children: ReactNode;
}) {
  const { t, lang } = useI18n();
  if (!editor) {
    return (
      <StudioShell
        title={title}
        subtitle={subtitle}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        sectionBadges={sectionBadges}
        navFooter={navFooter}
      >
        {children}
      </StudioShell>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[880px] min-w-0 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:max-w-[1200px] lg:px-0 lg:pb-16">
      <EditorStudioHeadline title={title} />
      <div className="mt-5">
        <UnderlineTabs
          idPrefix="editor"
          label={title}
          fullWidth
          variant="pill"
          tabs={[
            { key: "home", label: t.wr2TabHome, icon: EDITOR_TAB_ICONS.home },
            {
              key: "work",
              label: lang === "id" ? "Pekerjaan" : "Jobs",
              icon: EDITOR_TAB_ICONS.briefcase,
            },
            { key: "stats", label: t.wr2TabStats, icon: EDITOR_TAB_ICONS.chart },
          ]}
          active={topTab}
          onChange={onTopTab}
        />
      </div>
      {belowTabs}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EditorStudioClient({
  roleFilter = "all",
}: {
  roleFilter?: "all" | "editor" | "translator";
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const L = useCallback(
    (id: string, en: string) => (lang === "id" ? id : en),
    [lang],
  );
  const role = roleFilter === "translator" ? "translator" : "editor";

  const [dashboard, setDashboard] = useState<EditorDashboard | null>(null);
  const [roleEarnings, setRoleEarnings] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedContract, setSelectedContract] = useState<string | null>(null);
  const [bodies, setBodies] = useState<ChapterBody[]>([]);
  const [bodiesState, setBodiesState] = useState<
    "idle" | "loading" | "ready" | "partial"
  >("idle");
  const [bible, setBible] = useState<BibleEntry[]>([]);
  const [scheduledAt, setScheduledAt] = useState<Record<string, string | null>>({});
  const [openChapter, setOpenChapter] = useState<{
    book: EditorDashboardBook;
    chapter: EditorDashboardChapter;
    body: string;
  } | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Canonical taxonomy section (StudioShell); legacy ?section=
  // tools/panel/portfolio resolve onto workspace/profile.
  const [section, setSectionState] = useState<StudioSectionKey>("queue");
  useEffect(() => {
    setSectionState(
      resolveStudioSection(
        role,
        new URLSearchParams(window.location.search).get("section"),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setSection = useCallback((next: StudioSectionKey) => {
    setSectionState(next);
    const url = new URL(window.location.href);
    url.searchParams.set("section", next);
    window.history.replaceState(null, "", url);
  }, []);
  // Audit #7: sub-tabs inside each section so one block shows at a
  // time instead of every block stacked down the page.
  const [queueTab, setQueueTab] = useState<
    "home" | "queue" | "books" | "awaiting"
  >(roleFilter === "translator" ? "queue" : "home");
  const [workspaceTab, setWorkspaceTab] = useState<
    "chapters" | "work" | "checklist" | "tools" | "panel"
  >("chapters");
  const [toolsTab, setToolsTab] = useState<
    "checkers" | "termbase" | "search"
  >("checkers");
  const [earningsTab, setEarningsTab] = useState<
    "statistik" | "analisis" | "forecast"
  >("statistik");
  const [earningsSeries, setEarningsSeries] =
    useState<EarningsSeries | null>(null);
  const [translatorChapter, setTranslatorChapter] = useState<number | undefined>(undefined);
  const [workChapter, setWorkChapter] = useState<{
    book: EditorDashboardBook;
    chapter: EditorDashboardChapter;
    body: string;
  } | null>(null);
  const [bookTerms, setBookTerms] = useState<TermbaseEntry[]>([]);
  const [studioNotifications, setStudioNotifications] = useState<
    { id: string; kind: string; href: string; read: boolean; createdAt: string }[]
  >([]);

  useEffect(() => {
    if (!user) {
      setStudioNotifications([]);
      return;
    }
    fetchNotifications()
      .then(({ notifications }) =>
        setStudioNotifications(
          notifications
            .filter((n) =>
              ["contracts", "suggestions", "marketplace"].includes(n.category),
            )
            .slice(0, 8),
        ),
      )
      .catch(() => setStudioNotifications([]));
  }, [user?.id]);

  // Forecast inputs (assumptions, labelled as such).
  const [forecastUnlocks, setForecastUnlocks] = useState(500);
  const [forecastPrice, setForecastPrice] = useState(10);
  const [forecastMonths, setForecastMonths] = useState(3);

  // Style guide per selected book.
  const [guide, setGuide] = useState<StyleGuide | null>(null);
  const [guideDocId, setGuideDocId] = useState<string | null>(null);
  const [guideSource, setGuideSource] = useState<"server" | "local" | "new">("new");
  const [guideBusy, setGuideBusy] = useState(false);
  const [spellingForm, setSpellingForm] = useState({ preferred: "", avoid: "", note: "" });

  // Checklist (local per chapter).
  const [checklistChapterId, setChecklistChapterId] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<ReviewChecklist | null>(null);

  // Manuscript search + dictionary (local).
  const [searchQuery, setSearchQuery] = useState("");
  const [dictionary, setDictionary] = useState<PersonalDictionary>(() =>
    normalizePersonalDictionary(null),
  );
  const [dictInput, setDictInput] = useState("");

  // Deadlines (local per chapter) + portfolio (local-only).
  const [deadlines, setDeadlines] = useState<Record<string, string>>({});
  const [portfolio, setPortfolio] = useState({
    headline: "",
    specialties: "",
    languages: "",
    bio: "",
    sampleOriginal: "",
    sampleEdited: "",
  });

  const books = useMemo(() => {
    const all = dashboard?.books ?? [];
    return roleFilter === "all" ? all : all.filter((b) => b.role === roleFilter);
  }, [dashboard, roleFilter]);
  const book = useMemo(
    () => books.find((b) => b.contractId === selectedContract) ?? books[0] ?? null,
    [books, selectedContract],
  );

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    // Earnings come from the same breakdown endpoint as Studio home,
    // so the numbers never disagree between pages.
    void fetchEarningsSeries(90)
      .then(setEarningsSeries)
      .catch(() => setEarningsSeries(null));
    void fetchEarningsBreakdown()
      .then((value) =>
        setRoleEarnings(
          roleFilter === "translator"
            ? value.byRole.translator
            : value.byRole.editor + value.byRole.translator,
        ),
      )
      .catch(() => setRoleEarnings(null));
    try {
      const data = await fetchEditorQueue();
      setDashboard(data);
    } catch (err) {
      // No contracts / role yet can surface as 404 from the API.
      // That is an empty studio, not a dead-end error page.
      if (err instanceof ApiError && err.status === 404) {
        setDashboard({
          books: [],
          stats: { proposed: 0, accepted: 0, rejected: 0, pending: 0, orphaned: 0 },
          jobs: EMPTY_JOB_STATS,
          earnings: {
            totalEarned: 0,
            byKind: { escrowRelease: 0, revenueShare: 0, retainer: 0 },
          },
        });
      } else {
        setError(studioErrorMessage(t, err));
      }
    }
  }, [roleFilter, t, user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!user || window.location.hash !== "#worker-profile") return;
    setSection("profile");
    const timer = window.setTimeout(() => {
      document
        .getElementById("worker-profile")
        ?.scrollIntoView({ behavior: "auto", block: "start" });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [user?.id]);

  // Per-user stores: dictionary, deadlines, portfolio. localStorage
  // is the instant cache; the server copy (studio_user_tools) makes
  // them survive device changes. Server wins, local imports once.
  useEffect(() => {
    if (!user) return;
    const localDictionary = readLocal(`novelovia:editorDictionary:${user.id}`);
    setDictionary(normalizePersonalDictionary(localDictionary));
    void syncStudioTool("dictionary", localDictionary).then((value) => {
      if (value) setDictionary(normalizePersonalDictionary(value));
    });
    const localDeadlines =
      readLocal<Record<string, string>>(`novelovia:editorDeadlines:${user.id}`) ?? {};
    setDeadlines(localDeadlines);
    void syncStudioTool("deadlines", localDeadlines).then((value) => {
      if (value) setDeadlines(value as Record<string, string>);
    });
    const saved = readLocal<typeof portfolio>(
      `novelovia:editorPortfolio:${user.id}`,
    );
    if (saved) setPortfolio((prev) => ({ ...prev, ...saved }));
    void syncStudioTool("portfolio", saved).then((value) => {
      if (value) {
        setPortfolio((prev) => ({ ...prev, ...(value as typeof portfolio) }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const persistDictionary = (next: PersonalDictionary) => {
    setDictionary(next);
    if (user) {
      writeLocal(`novelovia:editorDictionary:${user.id}`, next);
      mirrorStudioTool("dictionary", next);
    }
  };
  const persistPortfolio = (next: typeof portfolio) => {
    setPortfolio(next);
    if (user) {
      writeLocal(`novelovia:editorPortfolio:${user.id}`, next);
      mirrorStudioTool("portfolio", next);
    }
  };

  /** Chapter body: studio endpoint (author/editor), else public chunks
   * (translator on a published, unlocked translated chapter). */
  const fetchBodyFor = useCallback(
    async (
      target: EditorDashboardBook,
      chapter: EditorDashboardChapter,
    ): Promise<string | null> => {
      if (target.role === "translator") {
        // Source text via the contract endpoint. The translated
        // (EN) novel's studio endpoint 403s for translators and its
        // public chapter 404s before acceptance — never probe them.
        try {
          const source = await fetchTranslationSource(
            target.contractId,
            chapter.number,
          );
          return source.body;
        } catch {
          return null;
        }
      }
      try {
        const full = await fetchStudioChapter(target.novel.slug, chapter.number);
        return full.body;
      } catch {
        try {
          const content = await fetchChapterContent(
            target.novel.slug,
            chapter.number,
          );
          return content.chunks.join("\n");
        } catch {
          return null;
        }
      }
    },
    [],
  );

  // Reset per-book state and load bible + style guide + schedules.
  useEffect(() => {
    setBodies([]);
    setBodiesState("idle");
    setBible([]);
    setGuide(null);
    setGuideDocId(null);
    setGuideSource("new");
    setChecklistChapterId(null);
    setChecklist(null);
    setBookTerms([]);
    if (!book || !user) return;
    void fetchTermbase(book.sourceNovel?.slug ?? book.novel.slug)
      .then(setBookTerms)
      .catch(() => setBookTerms([]));
    let cancelled = false;
    const slug = book.novel.slug;
    const isTranslator = book.role === "translator";
    void (async () => {
      const [bibleRows, docs, metas] = await Promise.all([
        // Tokoh & Kata lives on the source novel; contracted
        // translators may read it there.
        fetchBible(book.sourceNovel?.slug ?? slug).catch(
          () => [] as BibleEntry[],
        ),
        // Documents + studio chapter list are owner/editor surfaces:
        // a translator probing the translated novel only earns
        // 403/404 noise, so skip them and use the local guide.
        isTranslator
          ? Promise.resolve([])
          : fetchDocuments(slug).catch(() => []),
        isTranslator
          ? Promise.resolve([])
          : fetchStudioChapters(slug).catch(() => []),
      ]);
      if (cancelled) return;
      setBible(bibleRows);
      setScheduledAt(
        Object.fromEntries(metas.map((m) => [m.id, m.scheduledAt])),
      );
      // Style guide: private notes document titled "Style Guide"
      // holding JSON; local fallback when absent/unreadable.
      let loaded: StyleGuide | null = null;
      let docId: string | null = null;
      const docMeta = docs.find(
        (d) => d.kind === "notes" && d.title.trim().toLowerCase() === "style guide",
      );
      if (docMeta) {
        const doc = await fetchDocument(slug, docMeta.id).catch(() => null);
        if (doc) {
          const parsed = parseStyleGuide(doc.body);
          if (parsed.ok) {
            loaded = parsed.guide;
            docId = doc.id;
          }
        }
      }
      if (cancelled) return;
      if (loaded) {
        setGuideSource("server");
      } else {
        const local = readLocal<unknown>(
          `novelovia:styleGuide:${user.id}:${slug}`,
        );
        // saveGuide mirrors to studio-tools; read it back so the
        // guide survives a device/browser change (server wins,
        // local imports once — same rule as dictionary/deadlines).
        const synced = await syncStudioTool<unknown>(
          "style_guide",
          local,
          slug,
        );
        if (cancelled) return;
        const parsed = synced ? parseStyleGuide(synced) : null;
        loaded =
          parsed && parsed.ok
            ? parsed.guide
            : createStyleGuide({
                title: `Style Guide — ${book.novel.title}`,
                language: book.novel.language,
                novelId: book.novel.id,
              });
        setGuideSource(parsed && parsed.ok ? "local" : "new");
      }
      // Glossary mirrors Kata; voice notes seed from Tokoh summaries.
      let merged = mergeGlossaryFromKata(
        loaded,
        bibleRows
          .filter((e) => e.kind === "term")
          .map((e) => ({ name: e.name, definition: e.summary, note: e.details })),
      );
      for (const entry of bibleRows.filter((e) => e.kind === "character")) {
        if (
          !merged.characterVoices.some(
            (v) => v.characterId === entry.id || v.characterName === entry.name,
          )
        ) {
          merged = upsertCharacterVoice(merged, {
            characterId: entry.id,
            characterName: entry.name,
            voice: entry.summary,
            speechPatterns: [],
            catchphrases: [],
            avoid: [],
            note: entry.details,
          });
        }
      }
      if (!cancelled) {
        setGuide(merged);
        setGuideDocId(docId);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.contractId, user?.id]);

  const loadBodies = useCallback(async () => {
    if (!book) return;
    setBodiesState("loading");
    const targets = scopedQueueChapters(book).slice(0, MAX_BODY_CHAPTERS);
    const rows: ChapterBody[] = [];
    let failed = 0;
    for (const chapter of targets) {
      const body = await fetchBodyFor(book, chapter);
      if (body === null) failed += 1;
      else rows.push({ id: chapter.id, number: chapter.number, title: chapter.title, body });
    }
    setBodies(rows);
    setBodiesState(failed > 0 ? "partial" : "ready");
    if (failed > 0) {
      setNotice(
        L(
          `${failed} bab tidak bisa dimuat teksnya (draf/terkunci untuk peranmu) — pemeriksa jalan di ${rows.length} bab yang termuat.`,
          `${failed} chapter(s) could not be loaded (draft/locked for your role) — checkers run on the ${rows.length} loaded.`,
        ),
      );
    }
  }, [book, fetchBodyFor, L]);

  // Guest room in the writer's editor (mode tamu). Editor only;
  // translator suggestion rights live on the translated novel and
  // keep the overlay panel below.
  const guestRoomHref = (target: EditorDashboardBook, chapter: EditorDashboardChapter) =>
    `/studio/write/${encodeURIComponent(target.novel.slug)}/${chapter.number}`;
  const openGuestRoom = (target: EditorDashboardBook, chapter: EditorDashboardChapter) => {
    router.push(guestRoomHref(target, chapter));
  };

  const openSuggestionMode = async (
    target: EditorDashboardBook,
    chapter: EditorDashboardChapter,
  ) => {
    setOpeningId(chapter.id);
    // Fresh body first: the checker cache can be stale after the
    // writer edits, and stale text makes every anchor miss.
    const body =
      (await fetchBodyFor(target, chapter)) ??
      bodies.find((b) => b.id === chapter.id)?.body ??
      null;
    setOpeningId(null);
    if (body === null) {
      setNotice(
        L(
          "Teks bab tidak bisa dimuat untuk peranmu (penerjemah: bab terjemahan harus terbit & tidak terkunci, atau minta penulis membuka akses).",
          "Chapter text is not loadable for your role (translator: the translated chapter must be published & unlocked, or ask the author for access).",
        ),
      );
      return;
    }
    setOpenChapter({ book: target, chapter, body });
  };

  const openWorkspace = async (
    target: EditorDashboardBook,
    chapter: EditorDashboardChapter,
  ) => {
    setSelectedContract(target.contractId);
    setSection("workspace");
    setWorkspaceTab("work");
    if (target.role === "translator") {
      setTranslatorChapter(chapter.number);
      return; // workbench loads the chapter itself
    }
    setOpeningId(chapter.id);
    const body =
      (await fetchBodyFor(target, chapter)) ??
      bodies.find((b) => b.id === chapter.id)?.body ??
      null;
    setOpeningId(null);
    if (body === null) {
      setNotice(
        L(
          "Teks bab tidak bisa dimuat untuk peranmu — minta penulis membuka akses kontrak.",
          "Chapter text is not loadable for your role — ask the writer to open contract access.",
        ),
      );
      return;
    }
    setWorkChapter({ book: target, chapter, body });
  };

  const saveGuide = async () => {
    if (!guide || !book || !user || guideBusy) return;
    setGuideBusy(true);
    const stamped = { ...guide, updatedAt: new Date().toISOString() };
    const body = serializeStyleGuide(stamped, false);
    try {
      if (guideDocId) {
        await patchDocument(book.novel.slug, guideDocId, {
          title: "Style Guide",
          body,
        });
      } else {
        const created = await createDocument(book.novel.slug, {
          kind: "notes",
          title: "Style Guide",
          body,
        });
        setGuideDocId(created.id);
      }
      setGuide(stamped);
      setGuideSource("server");
      setNotice(
        L(
          "Style guide tersimpan sebagai dokumen privat “Style Guide” di novel ini.",
          "Style guide saved as the private “Style Guide” document on this novel.",
        ),
      );
    } catch (err) {
      // Contracted editors/translators are read-only on documents.
      writeLocal(`novelovia:styleGuide:${user.id}:${book.novel.slug}`, stamped);
      mirrorStudioTool("style_guide", stamped, book.novel.slug);
      setGuide(stamped);
      setGuideSource("local");
      setNotice(
        err instanceof ApiError && err.status === 403
          ? L(
              "Dokumen novel hanya bisa ditulis penulis — style guide disimpan lokal di perangkat ini saja.",
              "Novel documents are author-writable only — the style guide is saved locally on this device.",
            )
          : L(
              "Simpan ke server gagal — style guide disimpan lokal di perangkat ini.",
              "Server save failed — the style guide is saved locally on this device.",
            ),
      );
    } finally {
      setGuideBusy(false);
    }
  };

  // Checklist persistence (local per chapter).
  const openChecklist = (chapterId: string) => {
    setChecklistChapterId(chapterId);
    setWorkspaceTab("checklist");
    const local = user
      ? readLocal<{ doneIds: string[]; notes: Record<string, string> }>(
          `novelovia:reviewChecklist:${user.id}:${chapterId}`,
        )
      : null;
    const apply = (
      saved: { doneIds: string[]; notes: Record<string, string> } | null,
    ) => {
      let next = createReviewChecklist(chapterId, saved?.doneIds ?? []);
      for (const [itemId, note] of Object.entries(saved?.notes ?? {})) {
        next = setReviewItemNote(next, itemId, note);
      }
      setChecklist(next);
    };
    apply(local);
    // persistChecklist mirrors to studio-tools; read it back so
    // progress survives a device change.
    if (user) {
      void syncStudioTool<{ doneIds: string[]; notes: Record<string, string> }>(
        "checklist",
        local,
        chapterId,
      ).then((value) => {
        if (value) apply(value);
      });
    }
  };
  const persistChecklist = (next: ReviewChecklist) => {
    setChecklist(next);
    if (user && checklistChapterId) {
      const payload = {
        doneIds: next.items.filter((i) => i.done).map((i) => i.id),
        notes: Object.fromEntries(
          next.items.filter((i) => i.note).map((i) => [i.id, i.note]),
        ),
      };
      writeLocal(`novelovia:reviewChecklist:${user.id}:${checklistChapterId}`, payload);
      mirrorStudioTool("checklist", payload, checklistChapterId);
    }
  };

  // Derived checker data.
  const checkChapters = useMemo(
    () => bodies.map((b) => ({ id: b.id, number: b.number, title: b.title, body: b.body })),
    [bodies],
  );
  const consistency = useMemo(() => {
    if (bodies.length === 0) return [];
    const fromGuide = guide
      ? styleGuideConsistencyInputs(guide)
      : { glossary: [], characters: [] };
    return checkConsistency(checkChapters, {
      glossary: [
        ...fromGuide.glossary,
        ...bible.filter((e) => e.kind === "term").map((e) => ({ term: e.name })),
      ],
      characters: [
        ...fromGuide.characters,
        ...bible.filter((e) => e.kind === "character").map((e) => ({ name: e.name })),
      ],
    });
  }, [bodies.length, checkChapters, guide, bible]);
  const dialogueIssues = useMemo(
    () =>
      bodies.length === 0
        ? []
        : checkDialoguePunctuationChapters(
            checkChapters,
            book?.novel.language === "en" ? "en" : "id",
          ),
    [bodies.length, checkChapters, book?.novel.language],
  );
  const readability = useMemo(
    () => (bodies.length === 0 ? [] : readabilityForChapters(checkChapters)),
    [bodies.length, checkChapters],
  );
  const spellingViolations = useMemo(
    () =>
      guide && bodies.length > 0
        ? checkSpellingChoices(bodies.map((b) => b.body).join("\n"), guide)
        : [],
    [guide, bodies],
  );
  const searchResult = useMemo(
    () =>
      searchQuery.trim() && bodies.length > 0
        ? searchManuscript(
            bodies.map((b) => ({ id: b.id, number: b.number, title: b.title, body: b.body })),
            searchQuery,
          )
        : null,
    [searchQuery, bodies],
  );
  const unknownWords = useMemo(() => {
    if (bodies.length === 0) return [];
    const known = [
      ...bible.map((e) => e.name),
      ...(guide?.glossary.map((g) => g.term) ?? []),
      ...(guide?.spellingChoices.map((s) => s.preferred) ?? []),
    ];
    return findUnknownWords(
      bodies.map((b) => b.body).join("\n"),
      dictionary,
      known,
      { minLength: 4, maxWords: 30 },
    );
  }, [bodies, bible, guide, dictionary]);

  const studioTitle =
    roleFilter === "translator"
      ? L("Studio Penerjemah", "Translator Studio")
      : L("Studio Editor", "Editor Studio");
  const editorFrame = roleFilter !== "translator";
  if (authLoading) {
    return (
      <div className={studioPageClass}>
        {editorFrame ? (
          <div className="pt-6 sm:pt-8">
            <EditorStudioHeadline title={studioTitle} />
          </div>
        ) : (
          <StudioHeader title={studioTitle} />
        )}
        <LoadingCards />
      </div>
    );
  }
  if (!user) {
    return (
      <div className={studioPageClass}>
        {editorFrame ? (
          <div className="pt-6 sm:pt-8">
            <EditorStudioHeadline title={studioTitle} />
          </div>
        ) : (
          <StudioHeader title={studioTitle} />
        )}
        <LoginPrompt
          next={roleFilter === "translator" ? "/studio/translator" : "/studio/editor"}
        />
      </div>
    );
  }

  // Stats scoped to the books this studio actually shows: the raw
  // dashboard totals mix editor+translator, which contradicted the
  // translator-only book list (and showed progress with 0 books).
  const stats = dashboard
    ? books.reduce(
        (acc, b) => ({
          proposed: acc.proposed + b.stats.proposed,
          accepted: acc.accepted + b.stats.accepted,
          rejected: acc.rejected + b.stats.rejected,
          pending: acc.pending + b.stats.pending,
          orphaned: acc.orphaned + b.stats.orphaned,
        }),
        { proposed: 0, accepted: 0, rejected: 0, pending: 0, orphaned: 0 },
      )
    : null;
  const awaiting = books
    .filter((b) => b.role === "editor")
    .flatMap((b) =>
      b.chapters
        .filter((c) => c.pendingSuggestions > 0)
        .map((c) => ({ book: b, chapter: c })),
    )
    .sort((a, b) => b.chapter.pendingSuggestions - a.chapter.pendingSuggestions);
  const deadlineQueue = book
    ? sortDeadlineQueue(
        scopedQueueChapters(book).map((c) => ({
          ...c,
          scheduledAt: deadlines[c.id] ?? scheduledAt[c.id] ?? null,
          isPublished: c.isPublished,
        })),
      )
    : [];
  const forecast = book
    ? forecastEarnings({
        revenueSharePercent: book.terms.revenueSharePercent,
        unlockPriceCoins: forecastPrice,
        projectedUnlocks: forecastUnlocks,
        retainerCoinsPerMonth: book.terms.retainerCoinsPerMonth,
        retainerMonths: forecastMonths,
        fixedCoins: book.terms.escrow.held,
      })
    : null;
  const checklistProgress = checklist ? reviewCompletion(checklist) : null;
  // The awaiting tab unmounts when the queue empties; fall back so
  // the section never renders blank.
  const effectiveQueueTab =
    queueTab === "awaiting" && awaiting.length === 0 ? "queue" : queueTab;
  const effectiveWorkspaceTab =
    workspaceTab === "checklist" && !checklist ? "chapters" : workspaceTab;
  const effectiveEarningsTab =
    earningsTab === "forecast" && !book ? "statistik" : earningsTab;
  const sampleDiff =
    portfolio.sampleOriginal || portfolio.sampleEdited
      ? wordDiff(portfolio.sampleOriginal, portfolio.sampleEdited)
      : null;

  // Beranda editor (mode tamu): antrean, kontrak aktif, hasil
  // saran, pendapatan bulan ini — semua dari data nyata.
  const editorBooks = books.filter((b) => b.role === "editor");
  const homeBooks = editorBooks.length > 0 ? editorBooks : books;
  const activeContracts = books.filter((b) => b.status === "active");
  const homeStats = homeBooks.reduce(
    (acc, b) => ({
      proposed: acc.proposed + b.stats.proposed,
      accepted: acc.accepted + b.stats.accepted,
      rejected: acc.rejected + b.stats.rejected,
      pending: acc.pending + b.stats.pending,
    }),
    { proposed: 0, accepted: 0, rejected: 0, pending: 0 },
  );
  const acceptanceRate =
    homeStats.accepted + homeStats.rejected > 0
      ? Math.round(
          (homeStats.accepted / (homeStats.accepted + homeStats.rejected)) *
            100,
        )
      : null;
  const queueItems = buildQueue(books, deadlines, new Date());
  const awaitingChapters = homeBooks.flatMap((b) =>
    scopedQueueChapters(b)
      .filter((c) => c.myPendingSuggestions > 0)
      .map((c) => ({ book: b, chapter: c })),
  );
  const earningsValue = (pt: { byCategory: Record<string, number> }) =>
    roleFilter === "translator"
      ? (pt.byCategory.translator ?? 0)
      : (pt.byCategory.editor ?? 0) + (pt.byCategory.translator ?? 0);
  // Series dates are Asia/Jakarta days; a UTC month prefix put
  // early-morning WIB earnings in the wrong month.
  const monthParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: earningsSeries?.timezone ?? "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const monthPrefix = `${monthParts.find((part) => part.type === "year")?.value ?? ""}-${monthParts.find((part) => part.type === "month")?.value ?? ""}`;
  const monthEarnings = earningsSeries
    ? earningsSeries.points
        .filter((pt) => pt.date.startsWith(monthPrefix))
        .reduce((sum, pt) => sum + earningsValue(pt), 0)
    : null;
  const series30 = earningsSeries ? earningsSeries.points.slice(-30) : [];
  const seriesMax = Math.max(1, ...series30.map((pt) => earningsValue(pt)));
  const series30Total = series30.reduce(
    (sum, pt) => sum + earningsValue(pt),
    0,
  );
  const bestDay = series30.reduce<{ date: string; value: number } | null>(
    (best, pt) => {
      const value = earningsValue(pt);
      return !best || value > best.value ? { date: pt.date, value } : best;
    },
    null,
  );

  // Statistik Editor beda dari Penulis (Rizieq, 2026-12-21): tidak
  // ada Statistik Pembaca. Isinya Statistik Pendapatan + Statistik
  // Tawaran & Penerimaan Job; Analisis per karya juga dua itu.
  const jobStats = dashboard?.jobs ?? EMPTY_JOB_STATS;
  const jobTotals = sumJobTotals(jobStats.totals, roleFilter);
  const jobRate = jobAcceptanceRate(jobTotals);
  const jobPoints = jobStats.series.filter(
    (pt) => roleFilter === "all" || pt.role === roleFilter,
  );
  const jobByDate = new Map<string, { sent: number; accepted: number; rejected: number }>();
  for (const pt of jobPoints) {
    const row = jobByDate.get(pt.date) ?? { sent: 0, accepted: 0, rejected: 0 };
    row.sent += pt.sent;
    row.accepted += pt.accepted;
    row.rejected += pt.rejected;
    jobByDate.set(pt.date, row);
  }
  // Align to the earnings series days when present so both charts
  // share one 30-day window; otherwise the sparse job days alone.
  const jobSeries30 = (
    series30.length > 0
      ? series30.map((pt) => pt.date)
      : [...jobByDate.keys()].sort()
  ).map((date) => ({
    date,
    ...(jobByDate.get(date) ?? { sent: 0, accepted: 0, rejected: 0 }),
  }));
  const jobSeriesMax = Math.max(1, ...jobSeries30.map((pt) => pt.sent));
  const job30 = jobSeries30.reduce(
    (acc, pt) => ({
      sent: acc.sent + pt.sent,
      accepted: acc.accepted + pt.accepted,
      rejected: acc.rejected + pt.rejected,
    }),
    { sent: 0, accepted: 0, rejected: 0 },
  );
  const jobByWork = jobStats.byWork.filter(
    (w) => roleFilter === "all" || w.role === roleFilter,
  );

  const termsLine = (b: EditorDashboardBook) => {
    const parts: string[] = [];
    if (b.terms.pricePer1000Words !== null)
      parts.push(`${formatCount(b.terms.pricePer1000Words, lang)} ${t.coins} / 1.000 ${L("kata", "words")}`);
    if (b.terms.revenueSharePercent !== null)
      parts.push(`${b.terms.revenueSharePercent}% ${L("bagi hasil", "revenue share")}`);
    if (b.terms.retainerCoinsPerMonth > 0)
      parts.push(`${formatCount(b.terms.retainerCoinsPerMonth, lang)} ${t.coins} / ${L("bulan retainer", "month retainer")}`);
    parts.push(
      `${languageName(b.terms.sourceLanguage, lang)}${b.terms.targetLanguage ? ` → ${languageName(b.terms.targetLanguage, lang)}` : ""}`,
    );
    parts.push(`${L("biaya platform", "platform fee")} ${b.terms.platformFeePercent}%`);
    return parts.join(" · ");
  };

  // Tiga tab atas ala Studio Penulis memetakan section lama:
  // Beranda = antrean/home, Pekerjaan (pengganti tab Karya) =
  // naskah kontrak+antrean+ruang kerja+lowongan/kontrak+profil,
  // Statistik = penghasilan (statistik waktu / analisis karya).
  // Deep link ?section= lama tetap mendarat benar.
  const topTab: EditorTopTab =
    section === "earnings"
      ? "stats"
      : section === "queue" && effectiveQueueTab === "home"
        ? "home"
        : "work";
  const goTopTab = (next: EditorTopTab) => {
    if (next === "home") {
      setSection("queue");
      setQueueTab("home");
    } else if (next === "stats") {
      setSection("earnings");
    } else {
      setSection("queue");
      setQueueTab("books");
    }
  };
  // Tab Pekerjaan ala tab Karya Penulis (Rizieq, 2026-12-21):
  // Buat Novel Baru -> Terima Job Baru (lowongan/tawaran job),
  // Buat Fanfic -> Studio Kerja (ruang kerja editor tamu), dan
  // Import/Export naskah tidak ada di permukaan Editor. Di
  // bawahnya navigasi kedua: semua tujuan lama (naskah kontrak,
  // antrean, ruang kerja, lowongan/kontrak, profil) tetap
  // kejangkau tanpa sidebar dobel.
  const workNav =
    editorFrame && topTab === "work" ? (
      <>
      <div className="aks-page-in mt-5 grid grid-cols-2 gap-3">
        <PendingLink
          href="/marketplace"
          className="aks-btn-primary flex min-h-[52px] items-center justify-center gap-2 rounded-full px-3 text-center font-semibold"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5 shrink-0"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          {L("Terima Job Baru", "Take a New Job")}
        </PendingLink>
        <button
          type="button"
          onClick={() => {
            setSection("workspace");
            setWorkspaceTab("chapters");
          }}
          className="aks-btn-secondary flex min-h-[52px] items-center justify-center gap-2 rounded-full px-3 text-center font-semibold"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5 shrink-0"
            aria-hidden="true"
          >
            <path d="m9 11-6 6v3h9l3-3" />
            <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
          </svg>
          {L("Studio Kerja", "Work Studio")}
        </button>
      </div>
      <nav
        aria-label={L("Bagian pekerjaan", "Job sections")}
        className="aks-no-scrollbar aks-page-in mt-4 flex gap-2 overflow-x-auto overflow-y-hidden pb-1"
      >
        {(
          [
            {
              key: "books",
              id: "editor-queue-tab-books",
              label: L("Naskah Kontrak", "Contracted Manuscripts"),
              active: section === "queue" && effectiveQueueTab === "books",
              onClick: () => {
                setSection("queue");
                setQueueTab("books");
              },
            },
            {
              key: "queue",
              id: "editor-queue-tab-queue",
              label: t["estudio.navQueue"],
              badge: stats?.pending ?? 0,
              active: section === "queue" && effectiveQueueTab === "queue",
              onClick: () => {
                setSection("queue");
                setQueueTab("queue");
              },
            },
            ...(awaiting.length > 0
              ? [
                  {
                    key: "awaiting",
                    id: "editor-queue-tab-awaiting",
                    label: L("Menunggu Tinjauan", "Awaiting Review"),
                    active:
                      section === "queue" && effectiveQueueTab === "awaiting",
                    onClick: () => {
                      setSection("queue");
                      setQueueTab("awaiting");
                    },
                  },
                ]
              : []),
            {
              key: "workspace",
              id: "editor-nav-workspace",
              label: L("Ruang Kerja", "Workspace"),
              active: section === "workspace",
              onClick: () => setSection("workspace"),
            },
            {
              key: "jobs",
              id: "editor-nav-jobs",
              label: L("Lowongan & Kontrak", "Jobs & Contracts"),
              active: section === "jobs",
              onClick: () => setSection("jobs"),
            },
            {
              key: "profile",
              id: "editor-nav-profile",
              label: L("Profil & Portofolio", "Profile & Portfolio"),
              active: section === "profile",
              onClick: () => setSection("profile"),
            },
          ] as {
            key: string;
            id: string;
            label: string;
            badge?: number;
            active: boolean;
            onClick: () => void;
          }[]
        ).map((item) => (
          <button
            key={item.key}
            id={item.id}
            type="button"
            aria-current={item.active ? "page" : undefined}
            onClick={item.onClick}
            className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm transition ${
              item.active
                ? "border-ice-calm/50 bg-ice-soft font-bold text-ice-deep dark:border-ice/40 dark:bg-ice/15 dark:text-ice-bright"
                : "border-ink/10 font-semibold text-ink/60 hover:bg-ink/[0.04] hover:text-ink dark:border-white/10 dark:text-white/60 dark:hover:bg-white/[0.06] dark:hover:text-white"
            }`}
          >
            {item.label}
            {item.badge ? (
              <span className="aks-badge bg-ice-calm px-1.5 text-white dark:bg-ice dark:text-graphite">
                {formatCount(item.badge, lang)}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      </>
    ) : undefined;

  return (
    <>
    <EditorStudioFrame
      editor={editorFrame}
      topTab={topTab}
      onTopTab={goTopTab}
      belowTabs={workNav}
      title={studioTitle}
      subtitle={
        roleFilter === "translator"
          ? L(
              "Novel terjemahan kontrakmu, antrean tinjauan, saran per kalimat (stabilo), dan penghasilan penerjemahmu.",
              "Your contracted translated novels, review queue, per-sentence suggestions (highlights), and translator earnings.",
            )
          : L(
              "Mode tamu: lihat naskah kontrak, sarankan ubah per kalimat (stabilo) + komentar. Penulis yang memutuskan.",
              "Guest mode: read contracted manuscripts, suggest per-sentence changes (highlights) + comments. The writer decides.",
            )
      }
      primaryAction={{
        label: L("Cari Lowongan", "Find Jobs"),
        href: "/marketplace",
      }}
      secondaryAction={{
        label: L("Semua Kontrak", "All Contracts"),
        href: "/contracts",
      }}
      activeSection={section}
      onSelectSection={setSection}
      sectionBadges={{ queue: stats?.pending ?? 0 }}
      navFooter={
        dashboard && stats ? (
          <dl className="mt-4 hidden space-y-4 border-t aks-divider pt-4 lg:block">
            <div>
              <dt className="aks-stat-label">
                {L("Penghasilan", "Earnings")}
              </dt>
              <dd className="aks-stat-num mt-1">
                {`${formatCount(roleEarnings ?? dashboard.earnings.totalEarned, lang)} ${t.coins}`}
              </dd>
            </div>
            <div>
              <dt className="aks-stat-label">
                {t["estudio.pendingSuggestions"]}
              </dt>
              <dd className="aks-stat-num mt-1">
                {formatCount(stats.pending, lang)}
              </dd>
            </div>
          </dl>
        ) : undefined
      }
    >
      {error && section !== "profile" && section !== "jobs" && (
        <ErrorBox message={error} onRetry={() => void load()} />
      )}
      {notice && (
        <p role="status" className="aks-popover mb-6 rounded-[24px] border border-ice-calm/40 bg-ice-soft/70 px-4 py-3 font-semibold text-ice-deep backdrop-blur dark:border-ice/30 dark:bg-ice/10 dark:text-ice-bright">
          {notice}
        </p>
      )}
      {!dashboard && !error && section !== "profile" && section !== "jobs" && (
        <LoadingCards />
      )}

      {dashboard && stats && (
        <div className="min-w-0">
          {/* Statistik Editor: pendapatan + tawaran/penerimaan job.
              Tidak ada statistik pembaca (Rizieq, 2026-12-21). */}
          <div className={section === "earnings" ? "" : "hidden"}>
          <div className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-y aks-divider py-4">
            {[
              [roleFilter === "translator" ? L("Pendapatan penerjemah", "Translator earnings") : L("Pendapatan editor", "Editor earnings"), `${formatCount(roleEarnings ?? dashboard.earnings.totalEarned, lang)} ${t.coins}`],
              [L("Tawaran job", "Job offers"), formatCount(jobTotals.offers, lang)],
              [L("Tingkat penerimaan", "Acceptance rate"), jobRate === null ? "—" : `${jobRate}%`],
              [L("Kontrak aktif / selesai", "Active / completed contracts"), `${formatCount(jobTotals.contractsActive, lang)} / ${formatCount(jobTotals.contractsCompleted, lang)}`],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <p className="aks-stat-label">{label}</p>
                <p className="aks-stat-num mt-1 break-words">{value}</p>
              </div>
            ))}
          </div>
          <p className="aks-meta mt-3 font-semibold tabular-nums">
            {`${L("Rincian pendapatan", "Earnings breakdown")}: ${L("escrow cair", "escrow released")} ${formatCount(dashboard.earnings.byKind.escrowRelease, lang)} · ${L("bagi hasil", "revenue share")} ${formatCount(dashboard.earnings.byKind.revenueShare, lang)} · retainer ${formatCount(dashboard.earnings.byKind.retainer, lang)} ${t.coins} · `}
            <PendingLink
              href="/studio?section=earnings"
              className="aks-link"
            >
              {t.hubEarningsLink}
            </PendingLink>
          </p>
          <StudioSubTabs
            idPrefix="editor-earnings"
            label={L("Statistik", "Statistics")}
            tabs={[
              { key: "statistik" as const, label: L("Statistik", "Statistics") },
              { key: "analisis" as const, label: L("Analisis", "Analysis") },
              ...(book
                ? [{ key: "forecast" as const, label: L("Proyeksi Pendapatan", "Earnings Forecast") }]
                : []),
            ]}
            active={effectiveEarningsTab}
            onChange={setEarningsTab}
          />
          <StudioTabPanel idPrefix="editor-earnings" tabKey="statistik" active={effectiveEarningsTab}>
            <div className="aks-page-in mt-5">
              <h2 className="aks-section-title">{L("Statistik Pendapatan", "Earnings Statistics")}</h2>
              <p className="aks-meta mt-1 font-semibold">
                {L(
                  "Statistik berdasarkan waktu: pendapatan 30 hari terakhir.",
                  "Statistics by time: earnings over the last 30 days.",
                )}
              </p>
              <div
                className="mt-4 flex h-28 items-end gap-1"
                role="img"
                aria-label={L(
                  `Pendapatan bulan ini ${formatCount(monthEarnings ?? 0, lang)} ${t.coins}`,
                  `Earnings this month ${formatCount(monthEarnings ?? 0, lang)} ${t.coins}`,
                )}
              >
                {series30.length === 0 ? (
                  <p className="aks-meta">{L("Belum ada data pendapatan.", "No earnings data yet.")}</p>
                ) : (
                  series30.map((pt) => (
                    <div
                      key={pt.date}
                      title={`${pt.date}: ${formatCount(earningsValue(pt), lang)} ${t.coins}`}
                      className="min-w-0 flex-1 rounded-t-full bg-ice-calm/80 transition-all duration-500 dark:bg-ice/80"
                      style={{
                        height: `${Math.max(4, (earningsValue(pt) / seriesMax) * 100)}%`,
                      }}
                    />
                  ))
                )}
              </div>
              <div className="aks-stagger aks-stagger-in mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  [L("Pendapatan bulan ini", "Earnings this month"), `${formatCount(monthEarnings ?? 0, lang)} ${t.coins}`],
                  [L("30 hari terakhir", "Last 30 days"), `${formatCount(series30Total, lang)} ${t.coins}`],
                  [L("Rata-rata per hari", "Daily average"), `${formatCount(Math.round(series30Total / Math.max(1, series30.length)), lang)} ${t.coins}`],
                  [L("Hari terbaik", "Best day"), bestDay && bestDay.value > 0 ? `${formatCount(bestDay.value, lang)} ${t.coins} · ${formatDate(`${bestDay.date}T12:00:00`, lang)}` : "—"],
                ].map(([label, value]) => (
                  <div key={label} className="aks-card aks-card-pad-compact">
                    <p className="aks-stat-label">{label}</p>
                    <p className="aks-stat-num mt-1">{value}</p>
                  </div>
                ))}
              </div>

              <h2 className="aks-section-title mt-10">{L("Statistik Tawaran & Penerimaan Job", "Job Offer & Acceptance Statistics")}</h2>
              <p className="aks-meta mt-1 font-semibold">
                {L(
                  "Statistik berdasarkan waktu: tawaran job 30 hari terakhir.",
                  "Statistics by time: job offers over the last 30 days.",
                )}
              </p>
              <div
                className="mt-4 flex h-28 items-end gap-1"
                role="img"
                aria-label={L(
                  `Tawaran job 30 hari terakhir ${formatCount(job30.sent, lang)}, diterima ${formatCount(job30.accepted, lang)}, ditolak ${formatCount(job30.rejected, lang)}`,
                  `Job offers in the last 30 days ${formatCount(job30.sent, lang)}, accepted ${formatCount(job30.accepted, lang)}, rejected ${formatCount(job30.rejected, lang)}`,
                )}
              >
                {jobSeries30.length === 0 ? (
                  <p className="aks-meta">{L("Belum ada tawaran job.", "No job offers yet.")}</p>
                ) : (
                  jobSeries30.map((pt) => (
                    <div
                      key={pt.date}
                      title={`${pt.date}: ${formatCount(pt.sent, lang)} ${L("tawaran", "offers")} · ${formatCount(pt.accepted, lang)} ${L("diterima", "accepted")} · ${formatCount(pt.rejected, lang)} ${L("ditolak", "rejected")}`}
                      className="min-w-0 flex-1 rounded-t-full bg-ice-calm/80 transition-all duration-500 dark:bg-ice/80"
                      style={{
                        height: `${Math.max(4, (pt.sent / jobSeriesMax) * 100)}%`,
                      }}
                    />
                  ))
                )}
              </div>
              <div className="aks-stagger aks-stagger-in mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  [L("Tawaran job", "Job offers"), formatCount(jobTotals.offers, lang)],
                  [L("Diterima", "Accepted"), formatCount(jobTotals.accepted, lang)],
                  [L("Ditolak", "Rejected"), formatCount(jobTotals.rejected, lang)],
                  [L("Menunggu keputusan", "Awaiting decision"), formatCount(jobTotals.pending, lang)],
                  [L("Tingkat penerimaan", "Acceptance rate"), jobRate === null ? "—" : `${jobRate}%`],
                  [L("Tawaran 30 hari", "Offers, 30 days"), formatCount(job30.sent, lang)],
                  [L("Kontrak aktif", "Active contracts"), formatCount(jobTotals.contractsActive, lang)],
                  [L("Kontrak selesai", "Completed contracts"), formatCount(jobTotals.contractsCompleted, lang)],
                ].map(([label, value]) => (
                  <div key={label} className="aks-card aks-card-pad-compact">
                    <p className="aks-stat-label">{label}</p>
                    <p className="aks-stat-num mt-1">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </StudioTabPanel>
          <StudioTabPanel idPrefix="editor-earnings" tabKey="analisis" active={effectiveEarningsTab}>
            <div className="aks-page-in mt-5">
              <h2 className="aks-section-title">{L("Analisis Pendapatan", "Earnings Analysis")}</h2>
              <p className="aks-meta mt-1 font-semibold">
                {L(
                  "Analisis berdasarkan karya: pendapatan dari tiap naskah kontrak.",
                  "Analysis by work: earnings from each contracted manuscript.",
                )}
              </p>
              <div className="aks-stagger aks-stagger-in mt-4 grid gap-3 md:grid-cols-2">
                {homeBooks.length === 0 ? (
                  <p className="aks-meta">{L("Belum ada naskah kontrak.", "No contracted manuscripts yet.")}</p>
                ) : (
                  homeBooks.map((b) => (
                    <button
                      key={b.contractId}
                      type="button"
                      onClick={() => {
                        setSelectedContract(b.contractId);
                        setSection("workspace");
                        setWorkspaceTab("chapters");
                      }}
                      className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
                    >
                      <span className="block truncate font-reader text-[18px] font-bold text-ink dark:text-white">
                        {b.novel.title}
                      </span>
                      <span className="aks-meta mt-1 block">
                        {`${t.mpWriter}: ${b.writer.displayName} · ${scopedQueueChapters(b).length} ${L("bab", "chapters")} · ${contractStatusLabel(t, b.status as ContractStatus)}`}
                      </span>
                      <span className="aks-meta mt-2 block tabular-nums">
                        {`${L("Pendapatan dari karya ini", "Earnings from this work")}: ${formatCount(b.earningsCoins, lang)} ${t.coins}`}
                      </span>
                    </button>
                  ))
                )}
              </div>

              <h2 className="aks-section-title mt-10">{L("Analisis Tawaran & Job", "Job Offer Analysis")}</h2>
              <p className="aks-meta mt-1 font-semibold">
                {L(
                  "Analisis berdasarkan karya: tawaran dan penerimaan job tiap karya.",
                  "Analysis by work: job offers and acceptance for each work.",
                )}
              </p>
              <div className="aks-stagger aks-stagger-in mt-4 grid gap-3 md:grid-cols-2">
                {jobByWork.length === 0 ? (
                  <p className="aks-meta">{L("Belum ada tawaran job.", "No job offers yet.")}</p>
                ) : (
                  jobByWork.map((w) => {
                    const rate = jobAcceptanceRate(w);
                    const match = homeBooks.find(
                      (b) => b.novel.id === w.novel.id && b.role === w.role,
                    );
                    const inner = (
                      <>
                        <span className="block truncate font-reader text-[18px] font-bold text-ink dark:text-white">
                          {w.novel.title}
                        </span>
                        <span className="aks-meta mt-2 block tabular-nums">
                          {`${L("Tawaran", "Offers")} ${formatCount(w.offers, lang)} · ${L("diterima", "accepted")} ${formatCount(w.accepted, lang)} · ${L("ditolak", "rejected")} ${formatCount(w.rejected, lang)} · ${L("menunggu", "pending")} ${formatCount(w.pending, lang)}${rate === null ? "" : ` · ${rate}% ${L("diterima", "accepted")}`}`}
                        </span>
                        <span className="aks-meta mt-1 block tabular-nums">
                          {`${L("Kontrak aktif", "Active contracts")} ${formatCount(w.contractsActive, lang)} · ${L("selesai", "completed")} ${formatCount(w.contractsCompleted, lang)}${w.lastOfferAt ? ` · ${L("tawaran terakhir", "last offer")} ${formatDate(w.lastOfferAt, lang)}` : ""}`}
                        </span>
                      </>
                    );
                    return match ? (
                      <button
                        key={`${w.role}-${w.novel.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedContract(match.contractId);
                          setSection("workspace");
                          setWorkspaceTab("chapters");
                        }}
                        className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
                      >
                        {inner}
                      </button>
                    ) : (
                      <div key={`${w.role}-${w.novel.id}`} className="aks-card aks-card-pad">
                        {inner}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </StudioTabPanel>

          </div>
          <div className={section === "queue" ? "" : "hidden"}>
            {roleFilter === "translator" && (
            <StudioSubTabs
              idPrefix="editor-queue"
              label={t["estudio.navQueue"]}
              tabs={[
                ...(roleFilter === "translator"
                  ? []
                  : [{ key: "home" as const, label: L("Beranda", "Home") }]),
                { key: "queue", label: t["estudio.navQueue"] },
                { key: "books", label: L("Naskah", "Manuscripts") },
                ...(awaiting.length > 0
                  ? [
                      {
                        key: "awaiting" as const,
                        label: L("Menunggu Tinjauan", "Awaiting Review"),
                      },
                    ]
                  : []),
              ]}
              active={effectiveQueueTab}
              onChange={setQueueTab}
            />
            )}
            {roleFilter !== "translator" && (
            <StudioTabPanel idPrefix="editor" tabKey="home" active={effectiveQueueTab}>
              <div className="aks-page-in mt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold text-ink dark:text-white">
                    {L(`Halo, ${user.displayName}`, `Hi, ${user.displayName}`)}
                  </h2>
                  <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                    {L("Mode tamu", "Guest mode")}
                  </span>
                </div>
                <p className="aks-meta mt-1 max-w-2xl">
                  {L(
                    "Lihat naskah, tandai kalimat, sarankan ubah atau komentar. Penulis yang menerima atau menolak — kamu tidak mengubah teks langsung.",
                    "Read the manuscript, highlight a sentence, suggest a change or comment. The writer accepts or rejects — you never edit the text directly.",
                  )}
                </p>
                <div className="aks-stagger aks-stagger-in mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {[
                    {
                      label: L("Antrean naskah", "Manuscript queue"),
                      value: formatCount(queueItems.length, lang),
                      hint: L("bab kontrak", "contract chapters"),
                      onClick: () => setQueueTab("queue"),
                    },
                    {
                      label: L("Kontrak aktif", "Active contracts"),
                      value: formatCount(activeContracts.length, lang),
                      hint: L("naskah", "manuscripts"),
                      onClick: () => setQueueTab("books"),
                    },
                    {
                      label: L("Saran diterima / ditolak", "Accepted / rejected"),
                      value: `${homeStats.accepted} / ${homeStats.rejected}`,
                      hint:
                        acceptanceRate === null
                          ? L("belum ada keputusan", "no decisions yet")
                          : `${acceptanceRate}% ${L("diterima", "accepted")}`,
                      onClick: () => {
                        setSection("earnings");
                        setEarningsTab("analisis");
                      },
                    },
                    {
                      label: L("Pendapatan bulan ini", "Earnings this month"),
                      value: formatCount(monthEarnings ?? 0, lang),
                      hint: t.coins,
                      onClick: () => {
                        setSection("earnings");
                        setEarningsTab("statistik");
                      },
                    },
                  ].map((card) => (
                    <button
                      key={card.label}
                      type="button"
                      onClick={card.onClick}
                      className="aks-card aks-card-pad-compact text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
                    >
                      <span className="aks-stat-label block">{card.label}</span>
                      <span className="aks-stat-num mt-1 block">{card.value}</span>
                      <span className="aks-meta mt-0.5 block">{card.hint}</span>
                    </button>
                  ))}
                </div>
                {awaitingChapters.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setQueueTab(awaiting.length > 0 ? "awaiting" : "queue")
                    }
                    className="aks-meta mt-4 block min-h-[44px] text-left font-semibold text-ice-deep underline-offset-4 transition hover:underline dark:text-ice-bright"
                  >
                    {L(
                      `${awaitingChapters.length} bab menunggu keputusan penulis atas saranmu.`,
                      `${awaitingChapters.length} chapter(s) awaiting the writer's decision on your suggestions.`,
                    )}
                  </button>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setQueueTab("books")} className={`${primaryButtonClass} min-h-[48px] flex-1 justify-center rounded-full sm:flex-none sm:px-8`}>
                    {L("Naskah Kontrak", "Contracted Manuscripts")}
                  </button>
                  <button type="button" onClick={() => setSection("jobs")} className={`${secondaryButtonClass} min-h-[48px] flex-1 justify-center rounded-full sm:flex-none sm:px-8`}>
                    {L("Pekerjaan", "Jobs")}
                  </button>
                  <PendingLink href="/contracts" className={`${secondaryButtonClass} min-h-[48px] flex-1 justify-center rounded-full sm:flex-none sm:px-8`}>
                    {L("Kontrak", "Contracts")}
                  </PendingLink>
                </div>
                {activeContracts.length > 0 && (
                  <div className="aks-stagger aks-stagger-in mt-6 grid gap-3 md:grid-cols-2">
                    {activeContracts.slice(0, 4).map((b) => (
                      <button
                        key={b.contractId}
                        type="button"
                        onClick={() => {
                          setSelectedContract(b.contractId);
                          setSection("workspace");
                          setWorkspaceTab("chapters");
                        }}
                        className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
                      >
                        <span className="block truncate font-reader text-[18px] font-bold text-ink dark:text-white">
                          {b.novel.title}
                        </span>
                        <span className="aks-meta mt-1 block">
                          {`${t.mpWriter}: ${b.writer.displayName} · ${scopedQueueChapters(b).length} ${L("bab", "chapters")}${b.pendingSuggestions > 0 ? ` · ${b.pendingSuggestions} ${t.editorPendingLabel}` : ""}`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </StudioTabPanel>
            )}
            <StudioTabPanel idPrefix="editor-queue" tabKey="queue" active={effectiveQueueTab}>
            {studioNotifications.length > 0 && (
              <StudioSection title={t["estudio.notificationsTitle"]}>
                <ul className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                  {studioNotifications.map((n) => (
                    <li key={n.id} className="py-2 text-sm">
                      <PendingLink
                        href={n.href || "/contracts"}
                        className={`font-semibold underline-offset-4 hover:underline ${
                          n.read
                            ? "text-ink/60 dark:text-white/60"
                            : "text-ice-deep dark:text-ice-bright"
                        }`}
                      >
                        {`${humanizeKey(n.kind, lang)} · ${formatDate(n.createdAt, lang)}`}
                      </PendingLink>
                    </li>
                  ))}
                </ul>
              </StudioSection>
            )}
            <StudioSection
              title={t["estudio.queueTitle"]}
              subtitle={t["estudio.queueSubtitle"]}
              hideTitle
              className="mt-5 !border-t-0 !pt-0"
            >
              <EditorQueue
                items={buildQueue(books, deadlines, new Date())}
                openingId={openingId}
                onOpen={(b, c) => (b.role === "editor" ? openGuestRoom(b, c) : void openWorkspace(b, c))}
                onSelectBook={(contractId) => {
                  setSelectedContract(contractId);
                  setSection("workspace");
                  setWorkspaceTab("chapters");
                }}
                onHandoverChanged={() => void load()}
              />
            </StudioSection>
            </StudioTabPanel>
            <StudioTabPanel idPrefix="editor-queue" tabKey="books" active={effectiveQueueTab}>
          {/* Contract books */}
          <StudioSection
            hideTitle
            className="mt-5 !border-t-0 !pt-0"
            title={L("Buku Kontrak", "Contract Books")}
            subtitle={L(
              "Pilih buku untuk antrean, pemeriksa, dan panduan gaya. Penerjemah bekerja di novel terjemahan.",
              "Pick a book for its queue, checkers, and style guide. Translators work on the translated novel.",
            )}
          >
            {books.length === 0 ? (
              <EmptyState
                title={
                  roleFilter === "translator"
                    ? L("Belum ada kontrak penerjemah", "No translator contracts yet")
                    : L("Belum ada buku kontrak", "No contract books yet")
                }
                hint={
                  roleFilter === "translator"
                    ? L(
                        "Kontrak muncul di sini setelah penulis menerima tawaranmu untuk lowongan terjemahan. Cari lowongan terjemahan di marketplace, ajukan tawaran, dan setelah diterima novel terjemahannya otomatis masuk ke studio ini. Peran penerjemah aktif dari aktivitas — tidak perlu aktivasi manual.",
                        "Contracts appear here after a writer accepts your bid on a translation job. Find translation jobs in the marketplace, place a bid, and once accepted the translated novel lands in this studio automatically. The translator role activates from activity — no manual activation needed.",
                      )
                    : L(
                        "Kontrak muncul di sini setelah penulis menerima tawaranmu untuk lowongan editor atau terjemahan. Cari lowongan di marketplace, ajukan tawaran, dan setelah diterima bukunya otomatis masuk ke studio ini. Peran editor/penerjemah aktif dari aktivitas — tidak perlu aktivasi manual.",
                        "Contracts appear here after a writer accepts your bid on an editor or translation job. Find jobs in the marketplace, place a bid, and once accepted the book lands in this studio automatically. Editor/translator roles activate from activity — no manual activation needed.",
                      )
                }
                action={
                  <>
                    <PendingLink href="/marketplace" className={primaryButtonClass}>
                      {L("Cari Lowongan", "Find Jobs")}
                    </PendingLink>
                    <PendingLink href="/contracts" className={secondaryButtonClass}>
                      {L("Lihat Kontrakku", "View My Contracts")}
                    </PendingLink>
                  </>
                }
              />
            ) : (
              <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                {books.map((b) => {
                  const progress = reviewProgress({
                    total: b.stats.proposed,
                    reviewed: b.stats.accepted + b.stats.rejected + b.stats.orphaned,
                  });
                  return (
                    <button
                      key={b.contractId}
                      type="button"
                      onClick={() => {
                        setSelectedContract(b.contractId);
                        setSection("workspace");
                        setWorkspaceTab("chapters");
                      }}
                      aria-pressed={book?.contractId === b.contractId}
                      className={`w-full border-l-[3px] py-4 pl-3 pr-1 text-left transition ${
                        book?.contractId === b.contractId
                          ? "border-ice-calm bg-ice-soft/50 dark:border-ice dark:bg-ice/10"
                          : "border-transparent hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]"
                      }`}
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={b.role === "translator" ? L("Penerjemah", "Translator") : "Editor"} tone="ice" />
                        <StatusBadge label={contractStatusLabel(t, b.status as ContractStatus)} tone={contractStatusTone(b.status as ContractStatus)} />
                        {b.pendingSuggestions > 0 && (
                          <span className="aks-badge bg-[#fde047] text-navy-deeper">
                            {`${b.pendingSuggestions} ${t.editorPendingLabel}`}
                          </span>
                        )}
                      </span>
                      <span className="mt-2 block font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
                        {b.novel.title}
                      </span>
                      {b.sourceNovel && (
                        <span className="aks-meta block font-semibold">
                          {`← ${b.sourceNovel.title} (${languageName(b.sourceNovel.language, lang)})`}
                        </span>
                      )}
                      <span className="aks-meta mt-1 block">
                        {`${t.mpWriter}: ${b.writer.displayName} · ${scopedQueueChapters(b).length} ${L("bab kontrak", "contract chapters")} · ${L("penghasilan", "earned")} ${formatCount(b.earningsCoins, lang)} ${t.coins}`}
                      </span>
                      <span className="aks-meta mt-1 block">{termsLine(b)}</span>
                      <span className="aks-meta mt-1 block tabular-nums">
                        {`Escrow: ${formatCount(b.terms.escrow.held, lang)} ${L("ditahan", "held")} / ${formatCount(b.terms.escrow.total, lang)} ${t.coins} · ${L("sejak", "since")} ${formatDate(b.terms.startedAt, lang)}${b.terms.endedAt ? ` – ${formatDate(b.terms.endedAt, lang)}` : ""} · ${t.editorReviewLabel} ${progress.percent}%`}
                        {b.deadlineAt
                          ? ` · ${t["estudio.deadline"]} ${formatDate(b.deadlineAt, lang)}`
                          : ""}
                        {` · ${t["estudio.revisions"]} ${b.revisionsUsed}/${b.revisionsIncluded}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </StudioSection>
            </StudioTabPanel>

          {/* Awaiting review across books */}
          {awaiting.length > 0 && (
            <StudioTabPanel idPrefix="editor-queue" tabKey="awaiting" active={effectiveQueueTab}>
            <StudioSection
              title={L("Bab Menunggu Tinjauan", "Chapters Awaiting Review")}
              subtitle={L("Bab dengan saran/komentar menunggu, terbanyak dulu.", "Chapters with pending suggestions/comments, most first.")}
            >
              <ul className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                {awaiting.slice(0, 20).map(({ book: b, chapter: c }, awaitingIndex) => (
                  <li key={`${b.contractId}-${c.id}`} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="min-w-0 w-full sm:w-auto sm:flex-1">
                      <span className="block truncate font-reader text-[16px] font-semibold text-ink dark:text-white">
                        {`${b.novel.title} · ${c.number}. ${c.title}`}
                      </span>
                      <span className="aks-meta block">
                        {`${c.pendingSuggestions} ${t.editorPendingLabel} (${c.myPendingSuggestions} ${L("dari kamu", "yours")}) · ${formatCount(c.wordCount, lang)} ${L("kata", "words")}`}
                      </span>
                    </span>
                    {b.role === "editor" ? (
                      <PendingLink href={guestRoomHref(b, c)} className={awaitingIndex === 0 ? primaryButtonClass : secondaryButtonClass}>
                        <span aria-hidden="true" className="mr-1.5 rounded-[3px] bg-[#fde047]/90 px-1 text-xs font-semibold text-navy-deeper">Aa</span>
                        {L("Masuk Ruang Editor", "Enter Editor Room")}
                      </PendingLink>
                    ) : (
                      <button type="button" disabled={openingId === c.id} onClick={() => void openSuggestionMode(b, c)} className={awaitingIndex === 0 ? primaryButtonClass : secondaryButtonClass}>
                        <span aria-hidden="true" className="mr-1.5 rounded-[3px] bg-[#fde047]/90 px-1 text-xs font-semibold text-navy-deeper">Aa</span>
                        {L("Mode Saran", "Suggestions")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </StudioSection>
            </StudioTabPanel>
          )}

          </div>
          {book && (
            <>
              {/* Chapters + deadline queue */}
              <div className={section === "workspace" ? "" : "hidden"}>
              {book.role === "editor" && (
                <p className="aks-page-in mt-4 rounded-full border border-ice-calm/40 bg-ice-soft/60 px-4 py-2 text-sm font-semibold text-ice-deep backdrop-blur dark:border-ice/30 dark:bg-ice/10 dark:text-ice-bright">
                  {L(
                    "Mode tamu — lihat + sarankan ubah/komentar saja. Tidak bisa edit langsung, terbit, atau ubah harga.",
                    "Guest mode — read + suggest/comment only. No direct editing, publishing, or pricing.",
                  )}
                </p>
              )}
              <StudioSubTabs
                idPrefix="editor-workspace"
                label={t["estudio.navWorkspace"]}
                tabs={[
                  {
                    key: "chapters",
                    label: L("Bab & Tenggat", "Chapters & Deadlines"),
                  },
                  { key: "work", label: t["estudio.wsTitle"] },
                  ...(checklist
                    ? [{ key: "checklist" as const, label: L("Daftar Periksa", "Checklist") }]
                    : []),
                  { key: "tools" as const, label: t["estudio.navTools"] },
                  {
                    key: "panel" as const,
                    label:
                      roleFilter === "translator"
                        ? L("Glosarium & Statistik", "Glossary & Stats")
                        : L("Catatan & Statistik", "Notes & Stats"),
                  },
                ]}
                active={effectiveWorkspaceTab}
                onChange={setWorkspaceTab}
              />
              <StudioTabPanel idPrefix="editor-workspace" tabKey="chapters" active={effectiveWorkspaceTab}>
              <StudioSection
                title={`${L("Bab & Antrean Tenggat", "Chapters & Deadline Queue")} — ${book.sourceNovel?.title ?? book.novel.title}`}
                subtitle={L(
                  "Tenggat lokal per bab (tersimpan di perangkat ini) mengurutkan antrean: lewat tenggat dulu. Jadwal terbit server dipakai bila ada.",
                  "A local per-chapter deadline (stored on this device) orders the queue: overdue first. Server publish schedules are used when present.",
                )}
                actions={
                  <button type="button" onClick={() => void loadBodies()} disabled={bodiesState === "loading"} className={secondaryButtonClass}>
                    {bodiesState === "loading"
                      ? L("Memuat teks…", "Loading text…")
                      : bodies.length > 0
                        ? L(`Teks termuat: ${bodies.length} bab — muat ulang`, `Text loaded: ${bodies.length} chapters — reload`)
                        : L("Muat teks bab untuk pemeriksa", "Load chapter text for checkers")}
                  </button>
                }
              >
                {scopedQueueChapters(book).length === 0 ? (
                  <EmptyState
                    title={L("Belum ada bab dalam kontrak ini", "No chapters in this contract yet")}
                    hint={L(
                      "Bab kontrak muncul setelah penulis menerbitkan bab sumber yang dikontrakkan.",
                      "Contract chapters appear once the writer publishes the contracted source chapters.",
                    )}
                  />
                ) : (
                  <ul className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                    {deadlineQueue.map(({ chapter: c, state, dueInDays }, chapterIndex) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
                        <span className="min-w-0 w-full sm:w-auto sm:flex-1">
                          <span className="block truncate font-reader text-[16px] font-semibold text-ink dark:text-white">
                            {`${c.number}. ${c.title} `}
                          </span>
                          <span className="aks-meta block">
                            {`${c.isPublished ? L("Terbit", "Published") : L("Draf", "Draft")}${c.isLocked ? ` · ${L("terkunci", "locked")}` : ""} · ${formatCount(c.wordCount, lang)} ${L("kata", "words")}${c.pendingSuggestions > 0 ? ` · ${c.pendingSuggestions} ${t.editorPendingLabel}` : ""}`}
                            {state === "overdue" && dueInDays !== null
                              ? ` · ${L(`lewat ${Math.abs(dueInDays)} hari`, `${Math.abs(dueInDays)}d overdue`)}`
                              : state === "due-soon" && dueInDays !== null
                                ? ` · ${L(`tenggat ${dueInDays} hari lagi`, `due in ${dueInDays}d`)}`
                                : ""}
                          </span>
                        </span>
                        <label className="aks-meta flex items-center gap-1 font-semibold">
                          {L("Tenggat", "Deadline")}
                          <input
                            type="date"
                            value={deadlines[c.id] ?? ""}
                            onChange={(e) => {
                              const next = { ...deadlines, [c.id]: e.target.value };
                              if (!e.target.value) delete next[c.id];
                              setDeadlines(next);
                              if (user) {
                                writeLocal(`novelovia:editorDeadlines:${user.id}`, next);
                                mirrorStudioTool("deadlines", next);
                              }
                            }}
                            className="min-h-[40px] rounded-lg border border-ink/15 bg-white px-2 text-sm font-semibold text-ink outline-none focus:border-ice-deep dark:border-white/20 dark:bg-graphite dark:text-white"
                          />
                        </label>
                        {book.role === "editor" && (
                          <button type="button" onClick={() => openChecklist(c.id)} className={ghostButtonClass}>
                            {L("Daftar Periksa", "Checklist")}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={openingId === c.id}
                          onClick={() => void openWorkspace(book, c)}
                          className={book.role === "translator" ? primaryButtonClass : secondaryButtonClass}
                        >
                          {book.role === "translator"
                            ? L("Terjemahkan Bab Ini", "Translate This Chapter")
                            : t["estudio.wsTitle"]}
                        </button>
                        {book.role === "editor" && (
                          <PendingLink href={guestRoomHref(book, c)} className={chapterIndex === 0 ? primaryButtonClass : secondaryButtonClass}>
                            <span aria-hidden="true" className="mr-1.5 rounded-[3px] bg-[#fde047]/90 px-1 text-xs font-semibold text-navy-deeper">Aa</span>
                            {L("Masuk Ruang Editor", "Enter Editor Room")}
                            {c.pendingSuggestions > 0 && (
                              <span className="aks-badge ml-1.5 bg-[#fde047] text-navy-deeper">{c.pendingSuggestions}</span>
                            )}
                          </PendingLink>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {scopedQueueChapters(book).length > MAX_BODY_CHAPTERS && (
                  <p className="aks-meta mt-3">
                    {L(
                      `Pemeriksa memuat maks ${MAX_BODY_CHAPTERS} bab pertama.`,
                      `Checkers load at most the first ${MAX_BODY_CHAPTERS} chapters.`,
                    )}
                  </p>
                )}
              </StudioSection>
              </StudioTabPanel>

              <StudioTabPanel idPrefix="editor-workspace" tabKey="work" active={effectiveWorkspaceTab}>
              {book.role === "translator" ? (
                <TranslatorWorkbench
                  contractId={book.contractId}
                  novelSlug={book.sourceNovel?.slug ?? book.novel.slug}
                  chaptersCount={book.terms.chaptersCount}
                  milestones={book.milestones}
                  deadlineAt={book.deadlineAt}
                  revisionsIncluded={book.revisionsIncluded}
                  revisionsUsed={book.revisionsUsed}
                  initialChapter={translatorChapter}
                  onDelivered={() => void load()}
                />
              ) : workChapter && workChapter.book.contractId === book.contractId ? (
                <StudioSection
                  title={`${t["estudio.wsTitle"]} — ${workChapter.chapter.number}. ${workChapter.chapter.title}`}
                >
                  <EditorWorkspace
                    book={workChapter.book}
                    chapter={workChapter.chapter}
                    currentUserId={user.id}
                    body={workChapter.body}
                    terms={bookTerms}
                    onSubmitted={() => void load()}
                    onOpenSuggestionMode={() =>
                      openGuestRoom(workChapter.book, workChapter.chapter)
                    }
                  />
                </StudioSection>
              ) : (
                <StudioSection title={t["estudio.wsTitle"]}>
                  <EmptyState
                    title={t["estudio.wsEmptyTitle"]}
                    hint={t["estudio.wsEmptyHint"]}
                    action={
                      <button
                        type="button"
                        className={primaryButtonClass}
                        onClick={() => setWorkspaceTab("chapters")}
                      >
                        {L("Pilih Bab", "Pick a Chapter")}
                      </button>
                    }
                  />
                </StudioSection>
              )}
              </StudioTabPanel>
              </div>
              <div className={section === "workspace" && effectiveWorkspaceTab === "tools" ? "" : "hidden"}>
              <StudioSubTabs
                idPrefix="editor-tools"
                label={t["estudio.navTools"]}
                tabs={[
                  { key: "checkers", label: L("Pemeriksa", "Checkers") },
                  {
                    key: "termbase",
                    label: L("Glosarium Istilah & Panduan Gaya", "Termbase & Style Guide"),
                  },
                  { key: "search", label: L("Cari & Kamus", "Search & Dictionary") },
                ]}
                active={toolsTab}
                onChange={setToolsTab}
              />
              </div>

              <div className={section === "earnings" ? "" : "hidden"}>
              <StudioTabPanel idPrefix="editor-earnings" tabKey="forecast" active={effectiveEarningsTab}>
              {/* Earnings forecast */}
              <StudioSection
                title={L("Proyeksi Penghasilan", "Earnings Forecast")}
                subtitle={L(
                  "Estimasi dari syarat kontrak buku terpilih + asumsimu — bukan janji pembayaran. Escrow ditahan dihitung sebagai pembayaran tetap.",
                  "An estimate from the selected book's terms + your assumptions — not a payout promise. Held escrow counts as a fixed payment.",
                )}
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      [L("Proyeksi pembukaan bab (dasar)", "Projected unlocks (base)"), forecastUnlocks, setForecastUnlocks],
                      [L("Harga buka bab (koin)", "Unlock price (coins)"), forecastPrice, setForecastPrice],
                      [L("Bulan retainer", "Retainer months"), forecastMonths, setForecastMonths],
                    ] as [string, number, (n: number) => void][]
                  ).map(([label, value, setter]) => (
                    <label key={label} className={labelClass}>
                      {label}
                      <input
                        type="number"
                        min={0}
                        value={value}
                        onChange={(e) => setter(Math.max(0, Number(e.target.value) || 0))}
                        className={inputClass}
                      />
                    </label>
                  ))}
                </div>
                {forecast && (
                  <div className="mt-4 flex flex-wrap gap-x-10 gap-y-4 border-y aks-divider py-4">
                    {(["low", "base", "high"] as const).map((name) => {
                      const scenario = forecast.scenarios[name];
                      return (
                        <div key={name} className="min-w-0">
                          <p className="aks-stat-label">
                            {`${name === "low" ? L("Rendah", "Low") : name === "base" ? L("Dasar", "Base") : L("Tinggi", "High")} · ${formatCount(scenario.projectedUnlocks, lang)} ${L("pembukaan bab", "unlocks")}`}
                          </p>
                          <p className="mt-1 aks-stat-num">
                            {`${formatCount(scenario.totalCoins, lang)} ${t.coins}`}
                          </p>
                          <p className="aks-meta mt-1 max-w-xs">
                            {`${L("bagi hasil", "share")} ${formatCount(scenario.shareCoins, lang)} · retainer ${formatCount(scenario.retainerCoins, lang)} · escrow ${formatCount(scenario.fixedCoins, lang)}`}
                            {scenario.monthlyAverageCoins !== null &&
                              ` · ±${formatCount(Math.round(scenario.monthlyAverageCoins), lang)}/${L("bulan", "month")}`}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </StudioSection>
              </StudioTabPanel>
              </div>
              <div className={section === "workspace" ? "" : "hidden"}>
              {/* Review checklist */}
              <StudioTabPanel idPrefix="editor-workspace" tabKey="checklist" active={effectiveWorkspaceTab}>
              {checklist && checklistChapterId && (
                <StudioSection
                  title={`${L("Daftar Periksa Tinjauan", "Review Checklist")} — ${book.chapters.find((c) => c.id === checklistChapterId)?.number ?? ""}. ${book.chapters.find((c) => c.id === checklistChapterId)?.title ?? ""}`}
                  subtitle={L(
                    "Tersimpan lokal per bab di perangkat ini.",
                    "Stored locally per chapter on this device.",
                  )}
                  actions={
                    <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      {`${checklistProgress?.done}/${checklistProgress?.total} · ${checklistProgress?.percent}%`}
                    </span>
                  }
                >
                  <div className="grid gap-4 md:grid-cols-2">
                    {REVIEW_CATEGORIES.map((category) => (
                      <div key={category}>
                        <h3 className="aks-h3">
                          {`${REVIEW_CATEGORY_LABELS[category][lang]} `}
                          <span className="aks-meta">
                            {checklistProgress?.byCategory[category].percent}%
                          </span>
                        </h3>
                        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                          {checklist.items
                            .filter((item) => item.category === category)
                            .map((item) => (
                              <li key={item.id} className="px-1 py-3">
                                <label className="flex cursor-pointer items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={item.done}
                                    onChange={() => persistChecklist(toggleReviewItem(checklist, item.id))}
                                    className="mt-1 h-5 w-5 shrink-0 accent-[#0369a1]"
                                  />
                                  <span className={`text-sm font-semibold leading-relaxed ${item.done ? "text-ink/45 line-through dark:text-white/45" : "text-ink/85 dark:text-white/85"}`}>
                                    {item.label[lang]}
                                  </span>
                                </label>
                                <input
                                  value={item.note}
                                  onChange={(e) => persistChecklist(setReviewItemNote(checklist, item.id, e.target.value))}
                                  placeholder={L("Catatan…", "Note…")}
                                  aria-label={L("Catatan checklist", "Checklist note")}
                                  className="aks-input mt-2"
                                />
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </StudioSection>
              )}
              </StudioTabPanel>
              </div>
              <div className={section === "workspace" && effectiveWorkspaceTab === "tools" ? "" : "hidden"}>
              <StudioTabPanel idPrefix="editor-tools" tabKey="checkers" active={toolsTab}>
              <ManuscriptCheck novelSlug={book.novel.slug} novelId={book.novel.id} novelTitle={book.novel.title} />
              {/* Checkers */}
              <StudioSection
                title={L("Pemeriksa Naskah", "Manuscript Checkers")}
                subtitle={
                  bodies.length === 0
                    ? L("Muat teks bab dulu dari antrean tenggat untuk menjalankan pemeriksa.", "Load the chapter text from the deadline queue first to run the checks.")
                    : L(`Konsistensi Kata/Tokoh, tanda baca dialog, keterbacaan, dan ejaan style guide di ${bodies.length} bab.`, `Kata/Tokoh consistency, dialogue punctuation, readability, and style-guide spelling across ${bodies.length} chapters.`)
                }
              >
                {bodies.length > 0 && (
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div>
                      <h3 className="aks-h3">
                        {L("Konsistensi", "Consistency")} ({consistency.length})
                      </h3>
                      {consistency.length === 0 ? (
                        <p className="aks-meta mt-2 font-semibold">{L("Tidak ada varian ejaan mencurigakan.", "No suspicious spelling variants.")}</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                          {consistency.slice(0, 25).map((issue, i) => (
                            <li key={i} className="px-1 py-2.5 font-medium text-ink/85 dark:text-white/85">
                              {`“${issue.variant}” → `}
                              <strong>{issue.suggestion}</strong>
                              {` · ${issue.totalCount}× · ${issue.chapters.map((c) => `${L("bab", "ch")} ${c.chapterNumber}`).join(", ")}`}
                            </li>
                          ))}
                        </ul>
                      )}
                      <h3 className="mt-5 aks-h3">
                        {L("Ejaan style guide", "Style-guide spelling")} ({spellingViolations.length})
                      </h3>
                      {spellingViolations.length === 0 ? (
                        <p className="aks-meta mt-2 font-semibold">{L("Tidak ada pelanggaran pilihan ejaan.", "No spelling-choice violations.")}</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                          {spellingViolations.map((v, i) => (
                            <li key={i} className="px-1 py-2.5 font-medium text-ink/85 dark:text-white/85">
                              “{v.found}” → <strong>{v.preferred}</strong> · {`${v.count}×`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="aks-h3">
                        {L("Tanda baca dialog", "Dialogue punctuation")} ({dialogueIssues.length})
                      </h3>
                      {dialogueIssues.length === 0 ? (
                        <p className="aks-meta mt-2 font-semibold">{L("Dialog rapi.", "Dialogue looks clean.")}</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                          {dialogueIssues.slice(0, 25).map((issue, i) => (
                            <li key={i} className="px-1 py-2.5 font-medium text-ink/85 dark:text-white/85">
                              <strong>{`${L("Bab", "Ch")} ${issue.chapterNumber} ¶${issue.paragraphIndex + 1}`}</strong>{` — ${issue.message[lang]}`}
                              <span className="aks-meta block truncate font-reader italic">{issue.excerpt}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <h3 className="mt-5 aks-h3">
                        {L("Keterbacaan per bab", "Readability per chapter")}
                      </h3>
                      <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                        {readability.map(({ chapterNumber, hint }) => (
                          <li key={chapterNumber} className="flex flex-wrap items-center gap-2 px-1 py-2.5 font-medium text-ink/85 dark:text-white/85">
                            <strong>{`${L("Bab", "Ch")} ${chapterNumber} `}</strong>
                            <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">{`${hint.score} · ${hint.label[lang]}`}</span>
                            <span className="aks-meta">
                              {`±${hint.avgSentenceLength} ${L("kata/kalimat", "words/sentence")} · dialog ${hint.dialoguePercent}%`}
                            </span>
                            <span className="aks-meta w-full">{hint.hint[lang]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </StudioSection>
              </StudioTabPanel>

              <StudioTabPanel idPrefix="editor-tools" tabKey="termbase" active={toolsTab}>
              <TermbaseManager novelSlug={book.novel.slug} novelTitle={book.novel.title} />
              {/* Style guide */}
              <StudioSection
                title={`Style Guide — ${book.novel.title}`}
                subtitle={
                  guideSource === "server"
                    ? L("Dokumen privat “Style Guide” (JSON) di novel ini; glosarium dicerminkan dari Kata, suara tokoh dari Tokoh.", "The private “Style Guide” document (JSON) on this novel; glossary mirrors Kata, voice notes come from Tokoh.")
                    : L("Belum ada dokumen server / akses tulis terbatas — salinan lokal di perangkat ini. Glosarium dicerminkan dari Kata, suara tokoh dari Tokoh.", "No server document yet / write access limited — a local copy on this device. Glossary mirrors Kata, voice notes come from Tokoh.")
                }
                actions={
                  <button type="button" disabled={!guide || guideBusy} onClick={() => void saveGuide()} className={primaryButtonClass}>
                    {L("Simpan Style Guide", "Save Style Guide")}
                  </button>
                }
              >
                {!guide ? (
                  <SkeletonLines label={L("Memuat…", "Loading…")} lines={3} />
                ) : (
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div>
                      <h3 className="aks-h3">{L("Pilihan ejaan", "Spelling choices")}</h3>
                      <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider text-sm dark:divide-white/10">
                        {guide.spellingChoices.map((choice) => (
                          <li key={choice.preferred} className="flex items-center gap-2 px-1 py-2.5 font-medium text-ink/85 dark:text-white/85">
                            <span className="min-w-0 flex-1">
                              <strong>{choice.preferred}</strong>
                              {choice.avoid.length > 0 && <> ≠ {choice.avoid.join(", ")}</>}
                              {choice.note && <span className="aks-meta block">{choice.note}</span>}
                            </span>
                            <button
                              type="button"
                              aria-label={L("Hapus", "Remove")}
                              onClick={() => setGuide({ ...guide, spellingChoices: guide.spellingChoices.filter((c) => c.preferred !== choice.preferred) })}
                              className="aks-btn-danger aks-btn-sm shrink-0"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                        {guide.spellingChoices.length === 0 && (
                          <li className="aks-meta px-1 py-2.5 font-semibold">{L("Belum ada — tambah di bawah, mis. “di mana” ≠ “dimana”.", "None yet — add below, e.g. “di mana” ≠ “dimana”.")}</li>
                        )}
                      </ul>
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        <input value={spellingForm.preferred} onChange={(e) => setSpellingForm({ ...spellingForm, preferred: e.target.value })} placeholder={L("Pilihan benar", "Preferred")} aria-label={L("Pilihan benar", "Preferred")} className={inputClass} />
                        <input value={spellingForm.avoid} onChange={(e) => setSpellingForm({ ...spellingForm, avoid: e.target.value })} placeholder={L("Hindari (pisah koma)", "Avoid (comma-separated)")} aria-label={L("Hindari", "Avoid")} className={inputClass} />
                        <button
                          type="button"
                          disabled={!spellingForm.preferred.trim()}
                          onClick={() => {
                            setGuide(upsertSpellingChoice(guide, {
                              preferred: spellingForm.preferred,
                              avoid: spellingForm.avoid.split(",").map((v) => v.trim()).filter(Boolean),
                              note: spellingForm.note,
                            }));
                            setSpellingForm({ preferred: "", avoid: "", note: "" });
                          }}
                          className={secondaryButtonClass}
                        >
                          {L("Tambah", "Add")}
                        </button>
                      </div>
                      <h3 className="mt-5 aks-h3">
                        {L("Glosarium (dari Kata)", "Glossary (from Kata)")} ({guide.glossary.length})
                      </h3>
                      <ul className="mt-2 max-h-64 divide-y divide-ink/10 overflow-y-auto border-y aks-divider text-sm dark:divide-white/10">
                        {guide.glossary.map((term) => (
                          <li key={term.term} className="px-1 py-2.5">
                            <strong className="font-reader text-[16px] font-semibold text-ink dark:text-white">{term.term}</strong>
                            <input
                              value={term.definition}
                              onChange={(e) =>
                                setGuide({
                                  ...guide,
                                  glossary: guide.glossary.map((g) =>
                                    g.term === term.term ? { ...g, definition: e.target.value } : g,
                                  ),
                                })
                              }
                              placeholder={L("Definisi…", "Definition…")}
                              aria-label={`${L("Definisi", "Definition")} ${term.term}`}
                              className="aks-input mt-1"
                            />
                          </li>
                        ))}
                        {guide.glossary.length === 0 && (
                          <li className="aks-meta px-1 py-2.5 font-semibold">{L("Belum ada kata untuk novel ini.", "No terms for this novel yet.")}</li>
                        )}
                      </ul>
                    </div>
                    <div>
                      <h3 className="aks-h3">{L("Catatan suara tokoh", "Character voice notes")}</h3>
                      <ul className="mt-2 max-h-80 divide-y divide-ink/10 overflow-y-auto border-y aks-divider dark:divide-white/10">
                        {guide.characterVoices.map((voice) => (
                          <li key={voice.characterId ?? voice.characterName} className="px-1 py-3">
                            <strong className="font-reader text-[16px] font-semibold text-ink dark:text-white">{voice.characterName}</strong>
                            <textarea
                              value={voice.voice}
                              onChange={(e) =>
                                setGuide(upsertCharacterVoice(guide, { ...voice, voice: e.target.value }))
                              }
                              rows={2}
                              placeholder={L("Suara tokoh: formal, kalimat pendek…", "Voice: formal, short sentences…")}
                              aria-label={`${L("Suara", "Voice")} ${voice.characterName}`}
                              className="aks-input mt-1"
                            />
                          </li>
                        ))}
                        {guide.characterVoices.length === 0 && (
                          <li className="aks-meta px-1 py-2.5 font-semibold">{L("Belum ada tokoh untuk novel ini.", "No characters for this novel yet.")}</li>
                        )}
                      </ul>
                      <label className={`${labelClass} mt-4`}>
                        {L("Catatan umum", "General notes")}
                        <textarea
                          value={guide.notes}
                          onChange={(e) => setGuide({ ...guide, notes: e.target.value })}
                          rows={3}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </StudioSection>
              </StudioTabPanel>

              <StudioTabPanel idPrefix="editor-tools" tabKey="search" active={toolsTab}>
              {/* Manuscript search + dictionary */}
              <div className="grid gap-6 lg:grid-cols-2">
                <StudioSection
                  title={L("Cari di Manuskrip", "Manuscript Search")}
                  subtitle={bodies.length === 0 ? L("Muat teks bab dulu.", "Load chapter text first.") : L(`Di ${bodies.length} bab termuat.`, `Across ${bodies.length} loaded chapters.`)}
                >
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={L("Kata / frasa…", "Word / phrase…")}
                    aria-label={L("Cari di manuskrip", "Manuscript search")}
                    className={inputClass}
                  />
                  {searchResult && (
                    <>
                      <p className="mt-3 text-sm font-semibold text-ink dark:text-white">
                        {`${searchResult.total} ${L("hasil", "hit(s)")}${searchResult.truncated ? ` (${L("ditampilkan", "showing")} ${searchResult.hits.length})` : ""}`}
                      </p>
                      <ul className="mt-2 max-h-80 divide-y divide-ink/10 overflow-y-auto border-y aks-divider text-sm dark:divide-white/10">
                        {searchResult.hits.slice(0, 50).map((hit, i) => {
                          const chapter = book.chapters.find((c) => c.id === hit.chapterId);
                          return (
                            <li key={i}>
                              <button
                                type="button"
                                disabled={!chapter}
                                onClick={() => chapter && (book.role === "editor" ? openGuestRoom(book, chapter) : void openSuggestionMode(book, chapter))}
                                className="w-full px-1 py-2.5 text-left font-medium text-ink/85 transition hover:bg-ink/[0.03] dark:text-white/85 dark:hover:bg-white/[0.04]"
                              >
                                <strong>{`${L("Bab", "Ch")} ${hit.chapterNumber} ¶${hit.paragraphIndex + 1}`}</strong>{` — ${hit.snippet}`}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </StudioSection>

                <StudioSection
                  title={L("Kamus Pribadi", "Personal Dictionary")}
                  subtitle={L(
                    "Kata yang kamu ajarkan (nama/istilah ciptaan), tersimpan lokal. Kandidat = kata sering muncul yang belum dikenal kamus/glosarium.",
                    "Words you teach it (names/invented terms), stored locally. Candidates = frequent words unknown to dictionary/glossary.",
                  )}
                >
                  <div className="flex gap-2">
                    <input
                      value={dictInput}
                      onChange={(e) => setDictInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && dictInput.trim()) {
                          persistDictionary(addDictionaryWords(dictionary, [dictInput], new Date().toISOString()));
                          setDictInput("");
                        }
                      }}
                      placeholder={L("Tambah kata…", "Add a word…")}
                      aria-label={L("Tambah kata kamus", "Add dictionary word")}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!dictInput.trim()}
                      onClick={() => {
                        persistDictionary(addDictionaryWords(dictionary, [dictInput], new Date().toISOString()));
                        setDictInput("");
                      }}
                      className={secondaryButtonClass}
                    >
                      {L("Tambah", "Add")}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {dictionary.words.map((word) => (
                      <button
                        key={word}
                        type="button"
                        title={L("Klik untuk hapus", "Click to remove")}
                        onClick={() => persistDictionary(removeDictionaryWords(dictionary, [word], new Date().toISOString()))}
                        className="min-h-[40px] rounded-md bg-ice-soft px-2.5 text-[13px] font-semibold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright"
                      >
                        {word} ×
                      </button>
                    ))}
                    {dictionary.words.length === 0 && (
                      <p className="aks-meta font-semibold">{L("Kamus masih kosong.", "Dictionary is empty.")}</p>
                    )}
                  </div>
                  {unknownWords.length > 0 && (
                    <>
                      <h3 className="mt-4 aks-h3">{L("Kandidat kata baru", "New-word candidates")}</h3>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {unknownWords.map((unknown) => (
                          <button
                            key={unknown.normalized}
                            type="button"
                            onClick={() => persistDictionary(addDictionaryWords(dictionary, [unknown.word], new Date().toISOString()))}
                            className="min-h-[40px] rounded-md border border-ink/15 px-2.5 text-[13px] font-semibold text-ink/75 transition hover:border-ink/35 hover:text-ink dark:border-white/20 dark:text-white/75 dark:hover:text-white"
                          >
                            + {unknown.word} · {`${unknown.count}×`}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </StudioSection>
              </div>
              </StudioTabPanel>
              </div>
            </>
          )}

          <div className={section === "earnings" ? "" : "hidden"}>
            <PayoutLinkCard />
          </div>
          <div className={section === "profile" ? "" : "hidden"}>
          <StudioTabPanel
            idPrefix="editor-profile"
            tabKey="portfolio"
            active="portfolio"
          >
          {/* Portfolio / sample edit (local cache, server-synced) */}
          <StudioSection
            title={
              roleFilter === "translator"
                ? L("Portofolio & Contoh Terjemahan", "Portfolio & Translation Sample")
                : L("Portofolio & Contoh Edit", "Portfolio & Sample Edit")
            }
            subtitle={L(
              "Tersimpan di akunmu dan tersinkron antar perangkat. Untuk tampil ke penulis, isi Profil Publik di bawah.",
              "Saved to your account and synced across devices. To appear to writers, fill in the Public Profile above.",
            )}
            actions={
              <button
                type="button"
                onClick={() => {
                  const text = [
                    portfolio.headline,
                    portfolio.specialties && `${L("Spesialisasi", "Specialties")}: ${portfolio.specialties}`,
                    portfolio.languages && `${L("Bahasa", "Languages")}: ${portfolio.languages}`,
                    portfolio.bio,
                    portfolio.sampleEdited && `${L("Contoh edit", "Sample edit")}:\n${portfolio.sampleEdited}`,
                  ]
                    .filter(Boolean)
                    .join("\n\n");
                  void navigator.clipboard?.writeText(text).then(
                    () => setNotice(L("Portofolio disalin.", "Portfolio copied.")),
                    () => setNotice(L("Gagal menyalin.", "Copy failed.")),
                  );
                }}
                className={secondaryButtonClass}
              >
                {L("Salin Portofolio", "Copy Portfolio")}
              </button>
            }
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["headline", L("Judul Profil", "Headline"), L("Editor fiksi fantasi, 5 tahun", "Fantasy fiction editor, 5 years")],
                  ["specialties", L("Spesialisasi", "Specialties"), L("alur, dialog, konsistensi", "plot, dialogue, consistency")],
                  ["languages", L("Bahasa", "Languages"), "ID → EN"],
                ] as [keyof typeof portfolio, string, string][]
              ).map(([field, label, placeholder]) => (
                <label key={field} className={labelClass}>
                  {label}
                  <input
                    value={portfolio[field]}
                    onChange={(e) => persistPortfolio({ ...portfolio, [field]: e.target.value })}
                    placeholder={placeholder}
                    className={inputClass}
                  />
                </label>
              ))}
            </div>
            <label className={`${labelClass} mt-3`}>
              Bio
              <textarea value={portfolio.bio} onChange={(e) => persistPortfolio({ ...portfolio, bio: e.target.value })} rows={3} className={inputClass} />
            </label>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className={labelClass}>
                {L("Contoh teks asli", "Sample original text")}
                <textarea value={portfolio.sampleOriginal} onChange={(e) => persistPortfolio({ ...portfolio, sampleOriginal: e.target.value })} rows={4} className={inputClass} />
              </label>
              <label className={labelClass}>
                {L("Hasil editmu", "Your edited version")}
                <textarea value={portfolio.sampleEdited} onChange={(e) => persistPortfolio({ ...portfolio, sampleEdited: e.target.value })} rows={4} className={inputClass} />
              </label>
            </div>
            {sampleDiff && (
              <div className="mt-3 border-l-[3px] border-ice-calm bg-ink/[0.02] px-4 py-3 dark:border-ice dark:bg-white/[0.03]">
                <p className="aks-stat-label">
                  {L("Perubahan", "Diff")} · +{sampleDiff.stats.addedWords} / −{sampleDiff.stats.removedWords} {L("kata", "words")}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap break-words font-reader text-[16px] leading-relaxed text-ink/90 dark:text-white/90">
                  {sampleDiff.segments.map((seg, i) =>
                    seg.kind === "equal" ? (
                      <span key={i}>{seg.text}</span>
                    ) : seg.kind === "removed" ? (
                      <del key={i} className="rounded-[3px] bg-danger/70 px-px text-danger line-through dark:bg-danger/25 dark:text-danger-bright">{seg.text}</del>
                    ) : (
                      <ins key={i} className="rounded-[3px] bg-success/80 px-px font-semibold text-success no-underline dark:bg-success/25 dark:text-success-bright">{seg.text}</ins>
                    ),
                  )}
                </p>
              </div>
            )}
          </StudioSection>
          </StudioTabPanel>
          </div>

          {/* Role panel (catatan/glosarium & statistik): a Ruang
              Kerja sub-tab now, not its own top-level section. */}
          <div
            className={
              section === "workspace" && effectiveWorkspaceTab === "panel"
                ? ""
                : "hidden"
            }
          >
            {roleFilter === "translator" ? (
              <TranslatorRolePanel className="mt-0 !border-t-0 !pt-0" />
            ) : (
              <EditorRolePanel className="mt-0 !border-t-0 !pt-0" />
            )}
          </div>
        </div>
      )}

      {/* Lowongan: find work / track contracts. Reachable even
          when the dashboard failed to load. */}
      <div className={section === "jobs" ? "" : "hidden"}>
        <h2 className="aks-section-title">
          {L("Lowongan & Kontrak", "Jobs & Contracts")}
        </h2>
        <p className="aks-meta mt-1 max-w-2xl">
          {roleFilter === "translator"
            ? L(
                "Lowongan terjemahan terbuka di Pekerjaan; kontrak yang kamu menangkan masuk ke Antrean.",
                "Open translation jobs are listed under Jobs; contracts you win appear in your queue.",
              )
            : L(
                "Lowongan editor terbuka di Pekerjaan; kontrak yang kamu menangkan masuk ke Antrean.",
                "Open editor jobs are listed under Jobs; contracts you win appear in your queue.",
              )}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <PendingLink href="/marketplace" className={primaryButtonClass}>
            {L("Cari Lowongan", "Find Jobs")}
          </PendingLink>
          <PendingLink href="/contracts" className={secondaryButtonClass}>
            {L("Semua Kontrak", "All Contracts")}
          </PendingLink>
        </div>
        {dashboard && activeContracts.length > 0 && (
          <div className="aks-stagger aks-stagger-in mt-6 grid gap-3 md:grid-cols-2">
            {activeContracts.map((b) => (
              <button
                key={b.contractId}
                type="button"
                onClick={() => {
                  setSelectedContract(b.contractId);
                  setSection("workspace");
                  setWorkspaceTab("chapters");
                }}
                className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge label={contractStatusLabel(t, b.status as ContractStatus)} tone={contractStatusTone(b.status as ContractStatus)} />
                  {b.deadlineAt && (
                    <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      {`${t["estudio.deadline"]} ${formatDate(b.deadlineAt, lang)}`}
                    </span>
                  )}
                </span>
                <span className="mt-2 block truncate font-reader text-[18px] font-bold text-ink dark:text-white">
                  {b.novel.title}
                </span>
                <span className="aks-meta mt-1 block">{termsLine(b)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Dashboard failed / still loading: the role panel stays
          reachable in Ruang Kerja. */}
      {!dashboard &&
        section === "workspace" &&
        (roleFilter === "translator" ? (
          <TranslatorRolePanel />
        ) : (
          <EditorRolePanel />
        ))}

      {/* Profil & Portofolio: worker profile stays reachable with
          no contracts (and even if the dashboard failed): setting
          it up is how a new editor/translator gets found. */}
      <div
        id="worker-profile"
        className={`scroll-mt-20 ${section === "profile" ? "" : "hidden"}`}
      >
        <WorkerProfileForm
          capability={roleFilter === "translator" ? "translator" : "editor"}
        />
      </div>
      {/* No contracts yet: standalone tools + role panel live in
          Ruang Kerja instead of stacking under every section. */}
      {dashboard && books.length === 0 && section === "workspace" && (
        <>
          <p className="aks-meta mt-6 max-w-2xl">
            {`${t.hubNoContractTools} `}
            <button
              type="button"
              onClick={() => setSection("earnings")}
              className="aks-link"
            >
              {t.hubEarningsLink}
            </button>
          </p>
          <ManuscriptCheck />
          <TermbaseManager />
          {roleFilter === "translator" ? (
            <TranslatorRolePanel />
          ) : (
            <EditorRolePanel />
          )}
        </>
      )}
    </EditorStudioFrame>

      {/* Suggestion mode overlay — same UI for editor/translator */}
      {openChapter && (
        <div
          className="aks-fade-in fixed inset-0 z-modal flex flex-col bg-white dark:bg-graphite"
          role="dialog"
          aria-modal="true"
          aria-label={L("Mode Saran", "Suggestion Mode")}
        >
          <SuggestionModePanel
            slug={openChapter.book.novel.slug}
            chapterId={openChapter.chapter.id}
            chapterTitle={`${openChapter.book.novel.title} · ${openChapter.chapter.number}. ${openChapter.chapter.title}`}
            initialBody={openChapter.body}
            currentUserId={user.id}
            isNovelAuthor={false}
            onClose={() => {
              setOpenChapter(null);
              void load();
            }}
            fetchBody={() => fetchBodyFor(openChapter.book, openChapter.chapter)}
          />
        </div>
      )}
    </>
  );
}
