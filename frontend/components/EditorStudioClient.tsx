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
// Chapters open the same SuggestionModePanel the author uses.

import { PendingLink } from "./PendingLink";
import { SkeletonLines } from "@/components/LogoLoader";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, fetchChapterContent, fetchNotifications } from "@/lib/api";
import {
  buildQueue,
  fetchEditorQueue,
  type EditorQueueData,
  type QueueBook,
  type QueueChapter,
} from "@/lib/editorQueue";
import { fetchTermbase, type TermbaseEntry } from "@/lib/marketplace";
import { EditorQueue } from "./EditorQueue";
import { EditorWorkspace } from "./EditorWorkspace";
import { TranslatorWorkbench } from "./TranslatorWorkbench";

type EditorDashboard = EditorQueueData;
type EditorDashboardBook = QueueBook;
type EditorDashboardChapter = QueueChapter;
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  createDocument,
  fetchBible,
  fetchDocument,
  fetchEarningsBreakdown,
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
  contractStatusLabel,
  contractStatusTone,
  languageName,
} from "./MarketplaceUi";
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
} from "./StudioUi";
import { SuggestionModePanel } from "./SuggestionModePanel";
import type { ContractStatus } from "@/lib/marketplace";
import { mirrorStudioTool, syncStudioTool } from "@/lib/studioToolsSync";
import { WorkerProfileForm } from "./WorkerProfileForm";
import { EditorRolePanel, TranslatorRolePanel } from "./StudioRolePanels";
import { ManuscriptCheck } from "./ManuscriptCheck";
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

export function EditorStudioClient({
  roleFilter = "all",
}: {
  roleFilter?: "all" | "editor" | "translator";
}) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const L = useCallback(
    (id: string, en: string) => (lang === "id" ? id : en),
    [lang],
  );
  const hubHref =
    roleFilter === "translator"
      ? "/studio?section=translator"
      : "/studio?section=editor";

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
  const [section, setSection] = useState<
    "queue" | "workspace" | "tools" | "earnings"
  >("queue");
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
  }, []);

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
    void (async () => {
      const [bibleRows, docs, metas] = await Promise.all([
        fetchBible(slug).catch(() => [] as BibleEntry[]),
        fetchDocuments(slug).catch(() => []),
        fetchStudioChapters(slug).catch(() => []),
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
        const parsed = local ? parseStyleGuide(local) : null;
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
    const targets = book.chapters.slice(0, MAX_BODY_CHAPTERS);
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

  const openSuggestionMode = async (
    target: EditorDashboardBook,
    chapter: EditorDashboardChapter,
  ) => {
    setOpeningId(chapter.id);
    const body =
      bodies.find((b) => b.id === chapter.id)?.body ??
      (await fetchBodyFor(target, chapter));
    setOpeningId(null);
    if (body === null) {
      setNotice(
        L(
          "Teks bab tidak bisa dimuat untuk peranmu (translator: bab terjemahan harus terbit & tidak terkunci, atau minta penulis membuka akses).",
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
    if (target.role === "translator") return; // workbench loads itself
    setOpeningId(chapter.id);
    const body =
      bodies.find((b) => b.id === chapter.id)?.body ??
      (await fetchBodyFor(target, chapter));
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
    const saved = user
      ? readLocal<{ doneIds: string[]; notes: Record<string, string> }>(
          `novelovia:reviewChecklist:${user.id}:${chapterId}`,
        )
      : null;
    let next = createReviewChecklist(chapterId, saved?.doneIds ?? []);
    for (const [itemId, note] of Object.entries(saved?.notes ?? {})) {
      next = setReviewItemNote(next, itemId, note);
    }
    setChecklist(next);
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

  if (authLoading) return <LoadingCards />;
  if (!user) {
    return (
      <LoginPrompt
        next={roleFilter === "translator" ? "/studio/translator" : "/studio/editor"}
      />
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
  const overallProgress = stats
    ? reviewProgress({
        total: stats.proposed,
        reviewed: stats.accepted + stats.rejected + stats.orphaned,
      })
    : null;
  const awaiting = books
    .flatMap((b) =>
      b.chapters
        .filter((c) => c.pendingSuggestions > 0)
        .map((c) => ({ book: b, chapter: c })),
    )
    .sort((a, b) => b.chapter.pendingSuggestions - a.chapter.pendingSuggestions);
  const deadlineQueue = book
    ? sortDeadlineQueue(
        book.chapters.map((c) => ({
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
  const sampleDiff =
    portfolio.sampleOriginal || portfolio.sampleEdited
      ? wordDiff(portfolio.sampleOriginal, portfolio.sampleEdited)
      : null;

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
    parts.push(`${L("fee platform", "platform fee")} ${b.terms.platformFeePercent}%`);
    return parts.join(" · ");
  };

  return (
    <div className="pb-16">
      <StudioHeader
        title={
          roleFilter === "translator"
            ? L("Studio Translator", "Translator Studio")
            : L("Studio Editor", "Editor Studio")
        }
        subtitle={
          roleFilter === "translator"
            ? L(
                "Novel terjemahan kontrakmu, antrian review, saran per kalimat (stabilo), dan penghasilan translator-mu.",
                "Your contracted translated novels, review queue, per-sentence suggestions (highlights), and translator earnings.",
              )
            : L(
                "Buku kontrak, antrian review, saran per kalimat (stabilo), pemeriksa naskah, dan penghasilanmu.",
                "Contract books, review queue, per-sentence suggestions (highlights), manuscript checkers, and your earnings.",
              )
        }
        actions={
          <>
            <PendingLink href={hubHref} className={secondaryButtonClass}>
              {t.studioBackToStudio}
            </PendingLink>
            <PendingLink href="/contracts" className={secondaryButtonClass}>
              {L("Semua Kontrak", "All Contracts")}
            </PendingLink>
          </>
        }
      />
      {error && (
        <>
          <ErrorBox message={error} onRetry={() => void load()} />
          <div className="mt-4 flex flex-wrap gap-2">
            <PendingLink href="/marketplace" className={primaryButtonClass}>
              {L("Cari Job di Marketplace", "Find Jobs in the Marketplace")}
            </PendingLink>
            <PendingLink href={hubHref} className={secondaryButtonClass}>
              {t.studioBackToStudio}
            </PendingLink>
          </div>
        </>
      )}
      {notice && (
        <p role="status" className="mt-6 rounded-3xl border border-ice/40 bg-ice-soft px-5 py-4 font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright">
          {notice}
        </p>
      )}
      {!dashboard && !error && <LoadingCards />}

      {dashboard && stats && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <nav
              aria-label={t["estudio.navLabel"]}
              className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible"
            >
              {(
                [
                  ["queue", t["estudio.navQueue"]],
                  ["workspace", t["estudio.navWorkspace"]],
                  ["tools", t["estudio.navTools"]],
                  ["earnings", t["estudio.navEarnings"]],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={section === key}
                  onClick={() => setSection(key)}
                  className={`min-h-[44px] shrink-0 rounded-xl px-4 text-left text-sm font-bold transition lg:w-full ${
                    section === key
                      ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      : "text-ink/70 hover:bg-ice-soft/60 dark:text-white/70 dark:hover:bg-white/5"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <dl className="mt-4 hidden space-y-2 border-t border-ice-deep/10 pt-4 text-sm dark:border-white/10 lg:block">
              <div>
                <dt className="font-semibold text-ink/55 dark:text-white/55">
                  {t["estudio.navEarnings"]}
                </dt>
                <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                  {formatCount(roleEarnings ?? dashboard.earnings.totalEarned, lang)}{" "}
                  {t.coins}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink/55 dark:text-white/55">
                  {t["estudio.pendingSuggestions"]}
                </dt>
                <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                  {formatCount(stats.pending, lang)}
                </dd>
              </div>
            </dl>
          </aside>
          <div className="min-w-0">
          {/* Stats + earnings */}
          <div className={section === "earnings" ? "" : "hidden"}>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [L("Saran pending", "Pending suggestions"), formatCount(stats.pending, lang)],
              [L("Diterima / ditolak", "Accepted / rejected"), `${stats.accepted} / ${stats.rejected}`],
              [L("Progress review", "Review progress"), `${overallProgress?.percent ?? 0}%`],
              [roleFilter === "translator" ? L("Penghasilan translator", "Translator earnings") : L("Penghasilan editor + translator", "Editor + translator earnings"), `${formatCount(roleEarnings ?? dashboard.earnings.totalEarned, lang)} ${t.coins}`],
            ].map(([label, value]) => (
              <div key={label} className="aks-card min-w-0 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">{label}</p>
                <p className="mt-1 break-words font-display text-2xl font-extrabold leading-tight text-navy dark:text-white">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm font-semibold text-ink/65 dark:text-white/65">
            {`${L("Rincian penghasilan", "Earnings breakdown")}: ${L("escrow cair", "escrow released")} ${formatCount(dashboard.earnings.byKind.escrowRelease, lang)} · ${L("bagi hasil", "revenue share")} ${formatCount(dashboard.earnings.byKind.revenueShare, lang)} · retainer ${formatCount(dashboard.earnings.byKind.retainer, lang)} ${t.coins}${stats.orphaned > 0 ? ` · ${stats.orphaned} orphaned` : ""} · `}
            <PendingLink
              href="/studio?section=earnings"
              className="font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
            >
              {t.hubEarningsLink}
            </PendingLink>
          </p>
          {overallProgress && (
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10" role="progressbar" aria-valuenow={Math.round(overallProgress.percent)} aria-valuemin={0} aria-valuemax={100} aria-label={L("Progress review", "Review progress")}>
              <div className="h-full rounded-full bg-ice transition-all" style={{ width: `${overallProgress.percent}%` }} />
            </div>
          )}

          </div>
          <div className={section === "queue" ? "" : "hidden"}>
            {studioNotifications.length > 0 && (
              <StudioSection title={t["estudio.notificationsTitle"]}>
                <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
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
                        {n.kind} · {formatDate(n.createdAt, lang)}
                      </PendingLink>
                    </li>
                  ))}
                </ul>
              </StudioSection>
            )}
            <StudioSection
              title={t["estudio.queueTitle"]}
              subtitle={t["estudio.queueSubtitle"]}
            >
              <EditorQueue
                items={buildQueue(books, deadlines, new Date())}
                openingId={openingId}
                onOpen={(b, c) => void openWorkspace(b, c)}
                onSelectBook={(contractId) => {
                  setSelectedContract(contractId);
                  setSection("workspace");
                }}
              />
            </StudioSection>
          {/* Contract books */}
          <StudioSection
            title={L("Buku Kontrak", "Contract Books")}
            subtitle={L(
              "Pilih buku untuk antrian, pemeriksa, dan style guide. Translator bekerja di novel terjemahan.",
              "Pick a book for its queue, checkers, and style guide. Translators work on the translated novel.",
            )}
          >
            {books.length === 0 ? (
              <EmptyState
                title={
                  roleFilter === "translator"
                    ? L("Belum ada kontrak translator", "No translator contracts yet")
                    : L("Belum ada buku kontrak", "No contract books yet")
                }
                hint={
                  roleFilter === "translator"
                    ? L(
                        "Kontrak muncul di sini setelah penulis menerima tawaranmu untuk job terjemahan. Cari lowongan terjemahan di marketplace, ajukan tawaran, dan setelah diterima novel terjemahannya otomatis masuk ke studio ini. Peran translator aktif dari aktivitas — tidak perlu aktivasi manual.",
                        "Contracts appear here after a writer accepts your bid on a translation job. Find translation jobs in the marketplace, place a bid, and once accepted the translated novel lands in this studio automatically. The translator role activates from activity — no manual activation needed.",
                      )
                    : L(
                        "Kontrak muncul di sini setelah penulis menerima tawaranmu untuk job editor atau terjemahan. Cari lowongan di marketplace, ajukan tawaran, dan setelah diterima bukunya otomatis masuk ke studio ini. Peran editor/translator aktif dari aktivitas — tidak perlu aktivasi manual.",
                        "Contracts appear here after a writer accepts your bid on an editor or translation job. Find jobs in the marketplace, place a bid, and once accepted the book lands in this studio automatically. Editor/translator roles activate from activity — no manual activation needed.",
                      )
                }
                action={
                  <>
                    <PendingLink href="/marketplace" className={primaryButtonClass}>
                      {L("Cari Job di Marketplace", "Find Jobs in the Marketplace")}
                    </PendingLink>
                    <PendingLink href="/contracts" className={secondaryButtonClass}>
                      {L("Lihat Kontrakku", "View My Contracts")}
                    </PendingLink>
                    <PendingLink href={hubHref} className={secondaryButtonClass}>
                      {t.studioBackToStudio}
                    </PendingLink>
                  </>
                }
              />
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {books.map((b) => {
                  const progress = reviewProgress({
                    total: b.stats.proposed,
                    reviewed: b.stats.accepted + b.stats.rejected + b.stats.orphaned,
                  });
                  return (
                    <button
                      key={b.contractId}
                      type="button"
                      onClick={() => setSelectedContract(b.contractId)}
                      aria-pressed={book?.contractId === b.contractId}
                      className={`rounded-3xl border p-4 text-left transition ${
                        book?.contractId === b.contractId
                          ? "border-ice bg-ice-soft/60 ring-1 ring-ice dark:bg-ice/10"
                          : "border-ice-deep/15 hover:border-ice/60 dark:border-white/10"
                      }`}
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={b.role === "translator" ? "Translator" : "Editor"} tone="ice" />
                        <StatusBadge label={contractStatusLabel(t, b.status as ContractStatus)} tone={contractStatusTone(b.status as ContractStatus)} />
                        {b.pendingSuggestions > 0 && (
                          <span className="rounded-full bg-[#fde047] px-2 py-0.5 text-xs font-extrabold text-navy-deeper">
                            {`${b.pendingSuggestions} ${t.editorPendingLabel}`}
                          </span>
                        )}
                      </span>
                      <span className="mt-2 block font-display text-lg font-extrabold leading-snug text-navy dark:text-white">
                        {b.novel.title}
                      </span>
                      {b.sourceNovel && (
                        <span className="block text-sm font-semibold text-ink/60 dark:text-white/60">
                          ← {b.sourceNovel.title} ({languageName(b.sourceNovel.language, lang)})
                        </span>
                      )}
                      <span className="mt-1 block text-sm font-medium text-ink/70 dark:text-white/70">
                        {`${t.mpWriter}: ${b.writer.displayName} · ${b.chapters.length} ${L("bab", "chapters")} · ${L("penghasilan", "earned")} ${formatCount(b.earningsCoins, lang)} ${t.coins}`}
                      </span>
                      <span className="mt-1 block text-sm font-medium text-ink/70 dark:text-white/70">{termsLine(b)}</span>
                      <span className="mt-1 block text-xs font-semibold text-ink/55 dark:text-white/55">
                        Escrow: {formatCount(b.terms.escrow.held, lang)} {L("ditahan", "held")} / {`${formatCount(b.terms.escrow.total, lang)} ${t.coins}}`}
                        {" · "}{L("sejak", "since")} {formatDate(b.terms.startedAt, lang)}
                        {b.terms.endedAt ? ` – ${formatDate(b.terms.endedAt, lang)}` : ""}
                        {" · "}{t.editorReviewLabel} {progress.percent}%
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

          {/* Awaiting review across books */}
          {awaiting.length > 0 && (
            <StudioSection
              title={L("Bab Menunggu Review", "Chapters Awaiting Review")}
              subtitle={L("Bab dengan saran/komentar pending, terbanyak dulu.", "Chapters with pending suggestions/comments, most first.")}
            >
              <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
                {awaiting.slice(0, 20).map(({ book: b, chapter: c }) => (
                  <li key={`${b.contractId}-${c.id}`} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-navy dark:text-white">
                        {b.novel.title} · {c.number}. {c.title}
                      </span>
                      <span className="block text-xs font-semibold text-ink/55 dark:text-white/55">
                        {`${c.pendingSuggestions} ${t.editorPendingLabel} (${c.myPendingSuggestions} ${L("dari kamu", "yours")}) · ${formatCount(c.wordCount, lang)} ${L("kata", "words")}`}
                      </span>
                    </span>
                    <button type="button" disabled={openingId === c.id} onClick={() => void openSuggestionMode(b, c)} className={primaryButtonClass}>
                      <span aria-hidden="true" className="mr-1.5 rounded-[3px] bg-[#fde047]/90 px-1 text-xs font-extrabold text-navy-deeper">Aa</span>
                      {L("Mode Saran", "Suggestions")}
                    </button>
                  </li>
                ))}
              </ul>
            </StudioSection>
          )}

          </div>
          {book && (
            <>
              {/* Chapters + deadline queue */}
              <div className={section === "workspace" ? "" : "hidden"}>
              <StudioSection
                title={`${L("Bab & Antrian Deadline", "Chapters & Deadline Queue")} — ${book.novel.title}`}
                subtitle={L(
                  "Deadline lokal per bab (tersimpan di perangkat ini) mengurutkan antrian: lewat tenggat dulu. Jadwal terbit server dipakai bila ada.",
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
                {book.chapters.length === 0 ? (
                  <EmptyState title={L("Belum ada bab", "No chapters yet")} />
                ) : (
                  <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
                    {deadlineQueue.map(({ chapter: c, state, dueInDays }) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold text-navy dark:text-white">
                            {c.number}. {c.title}
                          </span>
                          <span className="block text-xs font-semibold text-ink/55 dark:text-white/55">
                            {c.isPublished ? L("Terbit", "Published") : L("Draf", "Draft")}
                            {c.isLocked ? ` · ${L("terkunci", "locked")}` : ""} · {formatCount(c.wordCount, lang)} {L("kata", "words")}
                            {c.pendingSuggestions > 0 ? ` · ${c.pendingSuggestions} ${t.editorPendingLabel}` : ""}
                            {state === "overdue" && dueInDays !== null
                              ? ` · ${L(`lewat ${Math.abs(dueInDays)} hari`, `${Math.abs(dueInDays)}d overdue`)}`
                              : state === "due-soon" && dueInDays !== null
                                ? ` · ${L(`tenggat ${dueInDays} hari lagi`, `due in ${dueInDays}d`)}`
                                : ""}
                          </span>
                        </span>
                        <label className="flex items-center gap-1 text-xs font-bold text-ink/60 dark:text-white/60">
                          {L("Deadline", "Deadline")}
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
                            className="min-h-[44px] rounded-xl border border-ice-deep/25 bg-white px-2 text-sm font-semibold text-ink outline-none focus:border-ice dark:border-white/20 dark:bg-graphite dark:text-white"
                          />
                        </label>
                        <button type="button" onClick={() => openChecklist(c.id)} className={secondaryButtonClass}>
                          Checklist
                        </button>
                        <button
                          type="button"
                          disabled={openingId === c.id}
                          onClick={() => void openWorkspace(book, c)}
                          className={secondaryButtonClass}
                        >
                          {t["estudio.wsTitle"]}
                        </button>
                        <button type="button" disabled={openingId === c.id} onClick={() => void openSuggestionMode(book, c)} className={primaryButtonClass}>
                          <span aria-hidden="true" className="mr-1.5 rounded-[3px] bg-[#fde047]/90 px-1 text-xs font-extrabold text-navy-deeper">Aa</span>
                          {L("Mode Saran", "Suggestions")}
                          {c.pendingSuggestions > 0 && (
                            <span className="ml-1.5 rounded-full bg-[#fde047] px-2 py-0.5 text-xs font-extrabold text-navy-deeper">{c.pendingSuggestions}</span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {book.chapters.length > MAX_BODY_CHAPTERS && (
                  <p className="mt-3 text-xs font-semibold text-ink/55 dark:text-white/55">
                    {L(
                      `Pemeriksa memuat maks ${MAX_BODY_CHAPTERS} bab pertama.`,
                      `Checkers load at most the first ${MAX_BODY_CHAPTERS} chapters.`,
                    )}
                  </p>
                )}
              </StudioSection>

              {book.role === "translator" ? (
                <TranslatorWorkbench
                  contractId={book.contractId}
                  novelSlug={book.sourceNovel?.slug ?? book.novel.slug}
                  chaptersCount={book.terms.chaptersCount}
                  milestones={book.milestones}
                  deadlineAt={book.deadlineAt}
                  revisionsIncluded={book.revisionsIncluded}
                  revisionsUsed={book.revisionsUsed}
                  onDelivered={() => void load()}
                />
              ) : workChapter && workChapter.book.contractId === book.contractId ? (
                <StudioSection
                  title={`${t["estudio.wsTitle"]} — ${workChapter.chapter.number}. ${workChapter.chapter.title}`}
                >
                  <EditorWorkspace
                    book={workChapter.book}
                    chapter={workChapter.chapter}
                    body={workChapter.body}
                    terms={bookTerms}
                    onSubmitted={() => void load()}
                    onOpenSuggestionMode={() =>
                      void openSuggestionMode(workChapter.book, workChapter.chapter)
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
                        onClick={() => setSection("queue")}
                      >
                        {t["estudio.navQueue"]}
                      </button>
                    }
                  />
                </StudioSection>
              )}
              </div>
              {/* Server manuscript checker + termbase for the contracted book */}
              <div className={section === "tools" ? "" : "hidden"}>
              <ManuscriptCheck novelSlug={book.novel.slug} novelTitle={book.novel.title} />
              <TermbaseManager novelSlug={book.novel.slug} novelTitle={book.novel.title} />
              </div>

              <div className={section === "earnings" ? "" : "hidden"}>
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
                      [L("Proyeksi unlock (base)", "Projected unlocks (base)"), forecastUnlocks, setForecastUnlocks],
                      [L("Harga unlock (koin)", "Unlock price (coins)"), forecastPrice, setForecastPrice],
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
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {(["low", "base", "high"] as const).map((name) => {
                      const scenario = forecast.scenarios[name];
                      return (
                        <div key={name} className="rounded-2xl border border-ice-deep/15 p-4 dark:border-white/10">
                          <p className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                            {name === "low" ? L("Rendah", "Low") : name === "base" ? L("Dasar", "Base") : L("Tinggi", "High")} · {formatCount(scenario.projectedUnlocks, lang)} unlock
                          </p>
                          <p className="mt-1 font-display text-2xl font-extrabold text-navy dark:text-white">
                            {`${formatCount(scenario.totalCoins, lang)} ${t.coins}}`}
                          </p>
                          <p className="mt-1 text-xs font-semibold leading-relaxed text-ink/60 dark:text-white/60">
                            {L("bagi hasil", "share")} {formatCount(scenario.shareCoins, lang)} · retainer {formatCount(scenario.retainerCoins, lang)} · escrow {formatCount(scenario.fixedCoins, lang)}
                            {scenario.monthlyAverageCoins !== null &&
                              ` · ±${formatCount(Math.round(scenario.monthlyAverageCoins), lang)}/${L("bulan", "month")}`}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </StudioSection>

              </div>
              <div className={section === "workspace" ? "" : "hidden"}>
              {/* Review checklist */}
              {checklist && checklistChapterId && (
                <StudioSection
                  title={`${L("Checklist Review", "Review Checklist")} — ${book.chapters.find((c) => c.id === checklistChapterId)?.number ?? ""}. ${book.chapters.find((c) => c.id === checklistChapterId)?.title ?? ""}`}
                  subtitle={L(
                    "Tersimpan lokal per bab di perangkat ini.",
                    "Stored locally per chapter on this device.",
                  )}
                  actions={
                    <span className="rounded-full bg-ice-soft px-3 py-1.5 text-sm font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      {checklistProgress?.done}/{checklistProgress?.total} · {checklistProgress?.percent}%
                    </span>
                  }
                >
                  <div className="grid gap-4 md:grid-cols-2">
                    {REVIEW_CATEGORIES.map((category) => (
                      <div key={category}>
                        <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
                          {`${REVIEW_CATEGORY_LABELS[category][lang]} `}
                          <span className="text-sm text-ink/55 dark:text-white/55">
                            {checklistProgress?.byCategory[category].percent}%
                          </span>
                        </h3>
                        <ul className="mt-2 space-y-2">
                          {checklist.items
                            .filter((item) => item.category === category)
                            .map((item) => (
                              <li key={item.id} className="rounded-2xl border border-ice-deep/12 p-3 dark:border-white/10">
                                <label className="flex cursor-pointer items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={item.done}
                                    onChange={() => persistChecklist(toggleReviewItem(checklist, item.id))}
                                    className="mt-1 h-5 w-5 shrink-0 accent-[#0284c7]"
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
                                  className="mt-2 min-h-[44px] w-full rounded-xl border border-ice-deep/20 bg-white px-3 text-sm font-medium text-ink outline-none focus:border-ice dark:border-white/15 dark:bg-graphite dark:text-white"
                                />
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </StudioSection>
              )}

              </div>
              <div className={section === "tools" ? "" : "hidden"}>
              {/* Checkers */}
              <StudioSection
                title={L("Pemeriksa Naskah", "Manuscript Checkers")}
                subtitle={
                  bodies.length === 0
                    ? L("Muat teks bab dulu (tombol di antrian deadline) untuk menjalankan pemeriksa.", "Load chapter text first (button in the deadline queue) to run the checkers.")
                    : L(`Konsistensi Kata/Tokoh, tanda baca dialog, keterbacaan, dan ejaan style guide di ${bodies.length} bab.`, `Kata/Tokoh consistency, dialogue punctuation, readability, and style-guide spelling across ${bodies.length} chapters.`)
                }
              >
                {bodies.length > 0 && (
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div>
                      <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
                        {L("Konsistensi", "Consistency")} ({consistency.length})
                      </h3>
                      {consistency.length === 0 ? (
                        <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">{L("Tidak ada varian ejaan mencurigakan.", "No suspicious spelling variants.")}</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-sm">
                          {consistency.slice(0, 25).map((issue, i) => (
                            <li key={i} className="rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                              {`“${issue.variant}” → `}
                              <strong>{issue.suggestion}</strong>
                              {` · ${issue.totalCount}× · ${issue.chapters.map((c) => `${L("bab", "ch")} ${c.chapterNumber}`).join(", ")}`}
                            </li>
                          ))}
                        </ul>
                      )}
                      <h3 className="mt-5 font-display text-base font-extrabold text-navy dark:text-white">
                        {L("Ejaan style guide", "Style-guide spelling")} ({spellingViolations.length})
                      </h3>
                      {spellingViolations.length === 0 ? (
                        <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">{L("Tidak ada pelanggaran pilihan ejaan.", "No spelling-choice violations.")}</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-sm">
                          {spellingViolations.map((v, i) => (
                            <li key={i} className="rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                              “{v.found}” → <strong>{v.preferred}</strong> · {v.count}×
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
                        {L("Tanda baca dialog", "Dialogue punctuation")} ({dialogueIssues.length})
                      </h3>
                      {dialogueIssues.length === 0 ? (
                        <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">{L("Dialog rapi.", "Dialogue looks clean.")}</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-sm">
                          {dialogueIssues.slice(0, 25).map((issue, i) => (
                            <li key={i} className="rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                              <strong>{L("Bab", "Ch")} {issue.chapterNumber} ¶{issue.paragraphIndex + 1}</strong> — {issue.message[lang]}
                              <span className="block truncate text-xs text-ink/55 dark:text-white/55">{issue.excerpt}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <h3 className="mt-5 font-display text-base font-extrabold text-navy dark:text-white">
                        {L("Keterbacaan per bab", "Readability per chapter")}
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {readability.map(({ chapterNumber, hint }) => (
                          <li key={chapterNumber} className="flex flex-wrap items-center gap-2 rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                            <strong>{L("Bab", "Ch")} {chapterNumber}</strong>
                            <span className="rounded-full bg-ice px-2 py-0.5 text-xs font-extrabold text-navy-deeper">{hint.score} · {hint.label[lang]}</span>
                            <span className="text-xs text-ink/60 dark:text-white/60">
                              ±{hint.avgSentenceLength} {L("kata/kalimat", "words/sentence")} · dialog {hint.dialoguePercent}%
                            </span>
                            <span className="w-full text-xs text-ink/55 dark:text-white/55">{hint.hint[lang]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </StudioSection>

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
                      <h3 className="font-display text-base font-extrabold text-navy dark:text-white">{L("Pilihan ejaan", "Spelling choices")}</h3>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {guide.spellingChoices.map((choice) => (
                          <li key={choice.preferred} className="flex items-center gap-2 rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                            <span className="min-w-0 flex-1">
                              <strong>{choice.preferred}</strong>
                              {choice.avoid.length > 0 && <> ≠ {choice.avoid.join(", ")}</>}
                              {choice.note && <span className="block text-xs text-ink/55 dark:text-white/55">{choice.note}</span>}
                            </span>
                            <button
                              type="button"
                              aria-label={L("Hapus", "Remove")}
                              onClick={() => setGuide({ ...guide, spellingChoices: guide.spellingChoices.filter((c) => c.preferred !== choice.preferred) })}
                              className="min-h-[44px] shrink-0 rounded-full px-2.5 font-extrabold text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                        {guide.spellingChoices.length === 0 && (
                          <li className="text-sm font-semibold text-ink/60 dark:text-white/60">{L("Belum ada — tambah di bawah, mis. “di mana” ≠ “dimana”.", "None yet — add below, e.g. “di mana” ≠ “dimana”.")}</li>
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
                      <h3 className="mt-5 font-display text-base font-extrabold text-navy dark:text-white">
                        {L("Glosarium (dari Kata)", "Glossary (from Kata)")} ({guide.glossary.length})
                      </h3>
                      <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto text-sm">
                        {guide.glossary.map((term) => (
                          <li key={term.term} className="rounded-xl bg-ice-soft/60 px-3 py-2 dark:bg-white/5">
                            <strong className="text-navy dark:text-white">{term.term}</strong>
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
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-ice-deep/20 bg-white px-2.5 text-sm font-medium text-ink outline-none focus:border-ice dark:border-white/15 dark:bg-graphite dark:text-white"
                            />
                          </li>
                        ))}
                        {guide.glossary.length === 0 && (
                          <li className="text-sm font-semibold text-ink/60 dark:text-white/60">{L("Kata panel novel ini masih kosong.", "This novel's Kata panel is empty.")}</li>
                        )}
                      </ul>
                    </div>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-navy dark:text-white">{L("Catatan suara tokoh", "Character voice notes")}</h3>
                      <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                        {guide.characterVoices.map((voice) => (
                          <li key={voice.characterId ?? voice.characterName} className="rounded-xl bg-ice-soft/60 px-3 py-2.5 dark:bg-white/5">
                            <strong className="text-navy dark:text-white">{voice.characterName}</strong>
                            <textarea
                              value={voice.voice}
                              onChange={(e) =>
                                setGuide(upsertCharacterVoice(guide, { ...voice, voice: e.target.value }))
                              }
                              rows={2}
                              placeholder={L("Suara tokoh: formal, kalimat pendek…", "Voice: formal, short sentences…")}
                              aria-label={`${L("Suara", "Voice")} ${voice.characterName}`}
                              className="mt-1 w-full rounded-lg border border-ice-deep/20 bg-white px-2.5 py-2 text-sm font-medium text-ink outline-none focus:border-ice dark:border-white/15 dark:bg-graphite dark:text-white"
                            />
                          </li>
                        ))}
                        {guide.characterVoices.length === 0 && (
                          <li className="text-sm font-semibold text-ink/60 dark:text-white/60">{L("Tokoh panel novel ini masih kosong.", "This novel's Tokoh panel is empty.")}</li>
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
                      <p className="mt-3 text-sm font-bold text-navy dark:text-white">
                        {searchResult.total} {L("hasil", "hit(s)")}
                        {searchResult.truncated ? ` (${L("ditampilkan", "showing")} ${searchResult.hits.length})` : ""}
                      </p>
                      <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto text-sm">
                        {searchResult.hits.slice(0, 50).map((hit, i) => {
                          const chapter = book.chapters.find((c) => c.id === hit.chapterId);
                          return (
                            <li key={i}>
                              <button
                                type="button"
                                disabled={!chapter}
                                onClick={() => chapter && void openSuggestionMode(book, chapter)}
                                className="w-full rounded-xl bg-ice-soft/60 px-3 py-2 text-left font-medium text-ink/85 transition hover:bg-ice-soft dark:bg-white/5 dark:text-white/85 dark:hover:bg-ice/10"
                              >
                                <strong>{L("Bab", "Ch")} {hit.chapterNumber} ¶{hit.paragraphIndex + 1}</strong> — {hit.snippet}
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
                        className="min-h-[44px] rounded-full bg-ice-soft px-2.5 text-[13px] font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      >
                        {word} ×
                      </button>
                    ))}
                    {dictionary.words.length === 0 && (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">{L("Kamus masih kosong.", "Dictionary is empty.")}</p>
                    )}
                  </div>
                  {unknownWords.length > 0 && (
                    <>
                      <h3 className="mt-4 font-display text-base font-extrabold text-navy dark:text-white">{L("Kandidat kata baru", "New-word candidates")}</h3>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {unknownWords.map((unknown) => (
                          <button
                            key={unknown.normalized}
                            type="button"
                            onClick={() => persistDictionary(addDictionaryWords(dictionary, [unknown.word], new Date().toISOString()))}
                            className="min-h-[44px] rounded-full border border-ice-deep/25 px-2.5 text-[13px] font-bold text-ink/75 transition hover:border-ice hover:text-ice-deep dark:border-white/20 dark:text-white/75 dark:hover:text-ice-bright"
                          >
                            + {unknown.word} · {unknown.count}×
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </StudioSection>
              </div>
              </div>
            </>
          )}

          <div className={section === "earnings" ? "" : "hidden"}>
          {/* Portfolio / sample edit (local cache, server-synced) */}
          <StudioSection
            title={
              roleFilter === "translator"
                ? L("Portofolio & Contoh Terjemahan", "Portfolio & Translation Sample")
                : L("Portofolio & Contoh Edit", "Portfolio & Sample Edit")
            }
            subtitle={L(
              "Tersimpan di akunmu dan tersinkron antar perangkat. Untuk tampil ke penulis, isi Profil Publik di atas.",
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
                  ["headline", L("Headline", "Headline"), L("Editor fiksi fantasi, 5 tahun", "Fantasy fiction editor, 5 years")],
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
              <div className="mt-3 rounded-2xl border border-ice-deep/15 p-4 dark:border-white/10">
                <p className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                  Diff · +{sampleDiff.stats.addedWords} / −{sampleDiff.stats.removedWords} {L("kata", "words")}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap break-words leading-relaxed text-ink/90 dark:text-white/90">
                  {sampleDiff.segments.map((seg, i) =>
                    seg.kind === "equal" ? (
                      <span key={i}>{seg.text}</span>
                    ) : seg.kind === "removed" ? (
                      <del key={i} className="rounded-[3px] bg-red-200/70 px-px text-red-800 line-through dark:bg-red-500/25 dark:text-red-200">{seg.text}</del>
                    ) : (
                      <ins key={i} className="rounded-[3px] bg-emerald-200/80 px-px font-semibold text-emerald-900 no-underline dark:bg-emerald-400/25 dark:text-emerald-100">{seg.text}</ins>
                    ),
                  )}
                </p>
              </div>
            )}
          </StudioSection>
          </div>
          </div>
        </div>
      )}

      {/* Role extras: editor queue/notes/stats, or translator
          stats/glossary on the translator-filtered studio. */}
      {roleFilter === "translator" ? (
        <TranslatorRolePanel />
      ) : (
        <EditorRolePanel />
      )}

      {/* Worker profile + tools stay reachable with no contracts
          (and even if the dashboard failed to load): setting the
          profile up is how a new editor/translator gets found. */}
      <div
        id="worker-profile"
        className={`mt-10 scroll-mt-20 ${
          section === "earnings" || books.length === 0 ? "" : "hidden"
        }`}
      >
        <WorkerProfileForm
          capability={roleFilter === "translator" ? "translator" : "editor"}
        />
      </div>
      {dashboard && books.length === 0 && (
        <>
          <p className="mt-6 max-w-2xl text-sm leading-relaxed text-ink/70 dark:text-white/70">
            {t.hubNoContractTools}{" "}
            <PendingLink
              href="/studio?section=earnings"
              className="font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
            >
              {t.hubEarningsLink}
            </PendingLink>
          </p>
          <ManuscriptCheck />
          <TermbaseManager />
        </>
      )}

      {/* Suggestion mode overlay — same UI for editor/translator */}
      {openChapter && (
        <div
          className="aks-fade-in fixed inset-0 z-[85] flex flex-col bg-white dark:bg-graphite"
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
    </div>
  );
}
