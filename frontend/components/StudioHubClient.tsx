"use client";

// Studio hub (/studio) + Writer studio (/studio/writer) — UI
// consistency audit 2026-12-16. The Hub contains ONLY (Maulana,
// 2026-12-17): (1) Masuk Studio cards for each job studio and
// (2) the universal earnings chart. Nothing else. Writer-specific
// blocks (today's stats, novel performance, writer contracts) live
// in /studio/writer (Maulana, 2026-12-17). It has NO section sidebar
// and no embedded writer/worker dashboards anymore; old
// ?section=writer|editor|... links redirect to that role's studio.
// The writer gets a studio sejajar with the other four roles,
// rendered through the shared StudioShell with the canonical
// taxonomy (Antrean · Ruang Kerja · Lowongan · Profil & Portofolio ·
// Penghasilan); every writer feature that lived in the old Hub
// writer section lives in one of those sections here.

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  downloadNovelExport,
  fetchAuthorComments,
  fetchAuthorStats,
  markAuthorCommentRead,
  replyToAuthorComment,
  type AuthorInboxComment,
  type AuthorStats,
  type NovelExportFormat,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { chapterStockpile } from "@/lib/authorHelpers";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, useI18n } from "@/lib/i18n";
import type { ImportedChapter } from "@/lib/manuscriptImport";
import {
  createChapter,
  fetchDocuments,
  fetchMyAudiobookProjects,
  fetchMyCapabilities,
  fetchMyCoverContracts,
  fetchEarningsBreakdown,
  fetchEarningsSeries,
  fetchMyNovels,
  fetchStudioChapters,
  type EarningsBreakdown,
  type EarningsRange,
  type EarningsSeries,
  type NovelDocument,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import { fetchMyContracts, type Contract } from "@/lib/marketplace";
import {
  EARNINGS_CATEGORIES,
  EARNINGS_CATEGORY_COLORS,
  earningsPointValue,
  earningsRangeTotal,
  earningsSegments,
  earningsTodayValue,
  type EarningsCategoryFilter,
} from "@/lib/earningsChart";
import {
  activeContracts,
  deadlineDays,
  novelTotals,
  topNovels,
} from "@/lib/studioSummary";
import type {
  AudiobookProject,
  CoverContract,
} from "@/lib/studio";
import { CommentsInbox, type StudioInboxComment } from "./CommentsInbox";
import { AuthorTodayQueue } from "./AuthorTodayQueue";
import { useHub2Text } from "./StudioQueue";
import {
  activeHubSections,
  hubQueueCounts,
  type HubQueues,
} from "./StudioQueueLogic";
import { ImportManuscriptModal } from "./ImportManuscriptModal";
import { ErrorBox, LoginPrompt, filterSelectClass } from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import { FanficOffersInbox } from "./FanficUi";
import {
  StudioDashboard,
  type StudioDashboardDocument,
} from "./StudioDashboard";
import { StudioAnalytics } from "./StudioAnalytics";
import { StudioReleaseCalendar } from "./StudioReleaseCalendar";
import { ManuscriptCheck } from "./ManuscriptCheck";
import { TermbaseManager } from "./TermbaseManager";
import { StudioEmptyState, useStudio2Text } from "./StudioEmptyState";
import { PayoutLinkCard } from "./PayoutPanel";
import { StudioShell } from "./StudioShell";
import {
  hubLegacyRedirect,
  resolveStudioSection,
  type StudioRole,
  type StudioSectionKey,
} from "@/lib/studioShell";
import {
  LoadingCards,
  StudioHeader,
  formatDate,
  kindLabel,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  studioPageClass,
} from "./StudioUi";

interface HubRole {
  section: StudioRole;
  title: string;
  description: string;
  activateHint: string;
  active: boolean;
  studioHref: string;
  openLabel: string;
}

// Masuk Studio card icons — same flat stroke language as AppShell
// nav icons (24 viewBox, 1.75 stroke, currentColor).
function HubRoleIcon({ section }: { section: StudioRole | "marketplace" }) {
  const paths: Record<StudioRole | "marketplace", ReactNode> = {
    writer: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />,
    editor: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />
        <path d="m9 15 2 2 4-4" />
      </>
    ),
    translator: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.9 5.7 3.9 9S14.5 18.4 12 21c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3z" />
      </>
    ),
    illustrator: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="9" cy="10" r="2" />
        <path d="m4 18 5-5 3 3 3.5-3.5L20 17" />
      </>
    ),
    voice: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </>
    ),
    marketplace: (
      <path d="M4 7h16l-1.2 12.2a1 1 0 0 1-1 .8H6.2a1 1 0 0 1-1-.8L4 7zM8 10V6a4 4 0 0 1 8 0v4" />
    ),
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-12 w-12 shrink-0 sm:h-16 sm:w-16 lg:h-11 lg:w-11 xl:h-14 xl:w-14"
    >
      {paths[section]}
    </svg>
  );
}

interface NovelChapters {
  novel: StudioNovel;
  chapters: StudioChapterMeta[];
}

const DAILY_TARGET_KEY = "novelovia:dailyWordTarget";

function toInboxComment(comment: AuthorInboxComment): StudioInboxComment {
  return {
    id: comment.id,
    authorName: comment.author.displayName,
    body: comment.body,
    createdAt: comment.createdAt,
    isRead: comment.isRead,
    novelTitle: comment.novelTitle || undefined,
    chapterLabel:
      comment.chapterNumber !== null
        ? `${comment.chapterLabel} ${comment.chapterNumber}`
        : undefined,
    chapterTitle: comment.chapterTitle || undefined,
    replyCount: comment.replyCount,
    replies: comment.replies.map((r) => ({
      id: r.id, authorName: r.author.displayName, body: r.body, createdAt: r.createdAt,
    })),
    href:
      comment.novelSlug && comment.chapterNumber !== null
        ? `/novel/${encodeURIComponent(comment.novelSlug)}/chapter/${comment.chapterNumber}?comment=${encodeURIComponent(comment.id)}${comment.paragraphIndex !== null ? `&paragraph=${comment.paragraphIndex}` : ""}#comment-${encodeURIComponent(comment.id)}`
        : undefined,
  };
}

/** Last-edited novel/chapter for THIS account (editor writes
 *  novelovia:lastWrite:<userId>; the old unscoped key is ignored so
 *  another account on this device is never routed into it). Used
 *  only for the explicit "continue writing" action. */
function readLastWrite(userId: string | undefined): {
  slug: string | null;
  chapter: string | null;
} {
  if (!userId) return { slug: null, chapter: null };
  try {
    const raw = localStorage.getItem(`novelovia:lastWrite:${userId}`);
    if (!raw) return { slug: null, chapter: null };
    const parsed = JSON.parse(raw) as { slug?: string; chapter?: string };
    return {
      slug: parsed.slug ?? null,
      chapter: parsed.chapter ?? null,
    };
  } catch {
    return { slug: null, chapter: null };
  }
}

/** Writer-studio section (+ comments inbox) from the URL. Legacy
 *  ?view=dashboard|comments links map onto their section. */
function writerSectionFromUrl(): {
  section: StudioSectionKey;
  comments: boolean;
} {
  const query = new URLSearchParams(window.location.search);
  const view = query.get("view");
  if (view === "comments") return { section: "queue", comments: true };
  if (view === "dashboard") return { section: "workspace", comments: false };
  return {
    section: resolveStudioSection("writer", query.get("section")),
    comments: false,
  };
}

/**
 * Secondary writer tools: on mobile/tablet (<xl) each tool folds
 * into a one-open accordion so the writer page is not a wall of
 * stacked sections; on desktop (xl, two-column grids) everything
 * is expanded as before. The inner section title is hidden below
 * xl (hideTitleOnMobile) so it is not duplicated by the header.
 */
function WriterTool({
  id,
  title,
  summary,
  openTool,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  openTool: string | null;
  onToggle: (id: string) => void;
  children: ReactNode;
}) {
  const open = openTool === id;
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onToggle(id)}
        className="mt-3 flex min-h-[52px] w-full items-center gap-3 border-t aks-divider py-3 text-left xl:hidden"
      >
        <span className="min-w-0 flex-1">
          <span className="aks-h3 block truncate">
            {title}
          </span>
          {summary && (
            <span className="block truncate aks-meta font-semibold">
              {summary}
            </span>
          )}
        </span>
        <span
          aria-hidden="true"
          className={`shrink-0 text-ice-deep transition-transform dark:text-ice-bright ${open ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </button>
      <div className={open ? "block" : "hidden xl:block"}>{children}</div>
    </div>
  );
}

export function StudioHubClient({
  mode = "hub",
}: {
  mode?: "hub" | "writer";
}) {
  const isWriterStudio = mode === "writer";
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const h2 = useHub2Text();
  const { user, loading: authLoading, setBalance } = useAuth();
  const router = useRouter();
  const [section, setSection] = useState<StudioSectionKey>("queue");
  const [commentsOpen, setCommentsOpen] = useState(false);
  // Mobile writer tools accordion: one open at a time, all closed
  // by default so Lanjut Menulis/stats/quick actions lead.
  const [openWriterTool, setOpenWriterTool] = useState<string | null>(null);
  const toggleWriterTool = (id: string) =>
    setOpenWriterTool((prev) => (prev === id ? null : id));
  const [novels, setNovels] = useState<StudioNovel[] | null>(null);
  const [novelChapters, setNovelChapters] = useState<NovelChapters[]>([]);
  const [documents, setDocuments] = useState<
    { novel: StudioNovel; doc: NovelDocument }[]
  >([]);
  const [stats, setStats] = useState<AuthorStats | null>(null);
  const [dailyTarget, setDailyTarget] = useState(500);
  const [comments, setComments] = useState<AuthorInboxComment[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentsError, setCommentsError] = useState(false);
  const [unreadComments, setUnreadComments] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [importSlug, setImportSlug] = useState<string>("");
  const [importBusy, setImportBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<
    Record<string, { kind: "success" | "error"; message: string }>
  >({});
  const [draftTarget, setDraftTarget] = useState("500");
  const [targetSaved, setTargetSaved] = useState(false);
  const [earnings, setEarnings] = useState<EarningsBreakdown | null>(null);
  const [earningsError, setEarningsError] = useState<string | null>(null);
  // Universal earnings chart: range 7/14/30/90/365/all, category
  // filter defaulting to Total (all categories stacked).
  const [seriesRange, setSeriesRange] = useState<EarningsRange>(30);
  const [categoryFilter, setCategoryFilter] =
    useState<EarningsCategoryFilter>("total");
  const [series, setSeries] = useState<EarningsSeries | null>(null);
  const [seriesError, setSeriesError] = useState(false);
  const earningsBlockRef = useRef<HTMLElement>(null);
  const scrollToEarnings = useCallback(() => {
    earningsBlockRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);
  const [needsLogin, setNeedsLogin] = useState(false);
  // Capability status + worker queues, fetched by the hub itself:
  // the stored user object right after login carries no roles yet,
  // so trusting it alone marked active profiles "Belum aktif".
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const [queues, setQueues] = useState<HubQueues | null | "error">(null);
  // Raw contract lists for the Ringkasan dashboard (active
  // contracts block); counts above derive from the same fetch.
  const [dashContracts, setDashContracts] = useState<Contract[] | null>(null);
  const [dashCoverContracts, setDashCoverContracts] = useState<
    CoverContract[] | null
  >(null);
  const [dashAudiobooks, setDashAudiobooks] = useState<
    AudiobookProject[] | null
  >(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Writer-studio section selection (the Hub has no sections).
  const selectSection = useCallback(
    (next: StudioSectionKey, comments = false) => {
      setSection(next);
      setCommentsOpen(comments);
      window.history.pushState(
        null,
        "",
        `/studio/writer?section=${next}${comments ? "&view=comments" : ""}`,
      );
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [],
  );

  // Initial routing: Hub redirects legacy role sections to that
  // role's studio; writer studio reads its section from the URL.
  // Back/forward support via popstate in both modes.
  useEffect(() => {
    const apply = () => {
      const query = new URLSearchParams(window.location.search);
      if (!isWriterStudio) {
        const redirect = hubLegacyRedirect(
          query.get("section"),
          query.get("view"),
        );
        if (redirect) {
          router.replace(redirect);
          return;
        }
        if (
          query.get("section") === "earnings" ||
          query.get("view") === "earnings"
        ) {
          window.setTimeout(() => scrollToEarnings(), 350);
        }
        return;
      }
      const { section: next, comments } = writerSectionFromUrl();
      setSection(next);
      setCommentsOpen(comments);
    };
    apply();
    window.addEventListener("popstate", apply);
    try {
      const saved = Number.parseInt(
        localStorage.getItem(DAILY_TARGET_KEY) ?? "",
        10,
      );
      if (Number.isFinite(saved) && saved > 0) {
        setDailyTarget(saved);
        setDraftTarget(String(saved));
      }
    } catch {
      // Default target stays.
    }
    return () => window.removeEventListener("popstate", apply);
  }, [isWriterStudio, router, scrollToEarnings]);

  const loadEarnings = useCallback(async () => {
    setEarningsError(null);
    setNeedsLogin(false);
    try {
      const value = await fetchEarningsBreakdown();
      setEarnings(value);
      setBalance(value.balance);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setNeedsLogin(true);
      } else {
        setEarningsError(studioErrorMessage(t, err));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, setBalance]);

  // Keyed by user id, not the user object: a /me roles refresh for
  // the same account must not refetch the whole hub.
  const userId = user?.id ?? null;
  useEffect(() => {
    // Hub shows the earnings chart only; the breakdown (balance,
    // by-role, entries) renders in the writer studio Penghasilan.
    if (userId && isWriterStudio) void loadEarnings();
  }, [userId, isWriterStudio, loadEarnings]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setSeriesError(false);
    fetchEarningsSeries(seriesRange)
      .then((value) => {
        if (!cancelled) setSeries(value);
      })
      .catch(() => {
        if (!cancelled) setSeriesError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, seriesRange, reloadKey]);

  const loadDashboard = useCallback(async () => {
    // Writer stats + comment inbox only render in /studio/writer;
    // the general hub does not fetch them.
    if (isWriterStudio) {
      fetchAuthorStats()
        .then(setStats)
        .catch(() => setStats(null));
      setCommentsError(false);
      fetchAuthorComments({ limit: 100 })
        .then(({ comments: rows, unreadCount }) => {
          setComments(rows);
          setUnreadComments(unreadCount);
          setCommentsLoaded(true);
        })
        .catch(() => {
          setCommentsLoaded(true);
          setCommentsError(true);
        });
    }
    try {
      const mine = await fetchMyNovels();
      setNovels(mine);
      const recent = [...mine].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      );
      if (recent.length > 0) {
        setImportSlug((prev) => prev || recent[0].slug);
      }
      // Hub only needs the novel list (writer-card active status);
      // chapters/documents feed writer-studio blocks only.
      if (!isWriterStudio) return;
      const [chapterResults, docResults] = await Promise.all([
        Promise.allSettled(mine.map((novel) => fetchStudioChapters(novel.slug))),
        Promise.allSettled(
          recent.slice(0, 3).map((novel) => fetchDocuments(novel.slug)),
        ),
      ]);
      setNovelChapters(
        mine.map((novel, i) => ({
          novel,
          chapters:
            chapterResults[i].status === "fulfilled"
              ? chapterResults[i].value
              : [],
        })),
      );
      setDocuments(
        recent.slice(0, 3).flatMap((novel, i) =>
          docResults[i].status === "fulfilled"
            ? docResults[i].value.map((doc) => ({ novel, doc }))
            : [],
        ),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setNeedsLogin(true);
      setNovels([]);
    }
  }, [isWriterStudio, reloadKey]);

  useEffect(() => {
    if (userId) void loadDashboard();
  }, [userId, loadDashboard]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setQueues(null);
    fetchMyCapabilities()
      .then((caps) => {
        if (!cancelled) setCapabilities(caps.map((c) => c.capability));
      })
      .catch(() => {
        // Roles from /me still apply; never blank the hub for this.
      });
    Promise.all([
      fetchMyContracts(),
      fetchMyCoverContracts(),
      fetchMyAudiobookProjects(),
    ])
      .then(([contracts, coverContracts, audiobookProjects]) => {
        if (cancelled) return;
        setDashContracts(contracts);
        setDashCoverContracts(coverContracts);
        setDashAudiobooks(audiobookProjects);
        setQueues(
          hubQueueCounts({
            userId,
            contracts,
            coverContracts,
            audiobookProjects,
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setQueues("error");
      });
    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const continueTarget = useMemo(() => {
    if (!novels || novels.length === 0) return null;
    let slug: string | null = null;
    let chapter: string | null = null;
    const last = readLastWrite(user?.id);
    if (last.slug && novels.some((n) => n.slug === last.slug)) {
      slug = last.slug;
      chapter = last.chapter || null;
    }
    const novel =
      novels.find((n) => n.slug === slug) ??
      [...novels].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      )[0];
    const chapters =
      novelChapters.find((entry) => entry.novel.slug === novel.slug)
        ?.chapters ?? [];
    const chapterNumber =
      chapter && /^\d+$/.test(chapter)
        ? Number.parseInt(chapter, 10)
        : (novel.latestChapterNumber ?? null);
    const meta =
      chapters.find((c) => c.number === chapterNumber) ??
      chapters[chapters.length - 1] ??
      null;
    return { novel, meta, chapter: chapter ?? (meta ? String(meta.number) : "new") };
  }, [novels, novelChapters, user?.id]);

  const recentDocuments = useMemo<StudioDashboardDocument[]>(() => {
    const chapterDocs: (StudioDashboardDocument & { slug: string; num: number })[] =
      novelChapters.flatMap(({ novel, chapters }) =>
        chapters.map((chapter) => ({
          id: `chapter-${chapter.id}`,
          title: formatChapterTitle(
            chapter.chapterLabel,
            chapter.number,
            chapter.title,
          ),
          kind: "chapter",
          novelTitle: novel.title,
          wordCount: chapter.wordCount,
          updatedAt: chapter.updatedAt || novel.updatedAt,
          status:
            chapter.scheduledAt &&
            new Date(chapter.scheduledAt).getTime() > Date.now()
              ? "scheduled"
              : chapter.isPublished
                ? "published"
                : "draft",
          slug: novel.slug,
          num: chapter.number,
        })),
      );
    const privateDocs: (StudioDashboardDocument & { slug: string; num: number })[] =
      documents.map(({ novel, doc }) => ({
        id: `doc-${doc.id}`,
        title: doc.title,
        kind: doc.kind,
        novelTitle: novel.title,
        updatedAt: doc.updatedAt,
        slug: novel.slug,
        num: -1,
      }));
    return [...chapterDocs, ...privateDocs]
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
      .slice(0, 8);
  }, [novelChapters, documents]);

  // Scheduled chapters are is_published=true with a future
  // scheduled_at server-side; chapterStockpile counts unpublished
  // scheduled rows, so map future-scheduled chapters to unpublished.
  const stockpile = useMemo(() => {
    const now = Date.now();
    return chapterStockpile(
      novelChapters.flatMap(({ chapters }) =>
        chapters.map((chapter) => ({
          scheduledAt: chapter.scheduledAt,
          isPublished:
            chapter.isPublished &&
            !(
              chapter.scheduledAt &&
              new Date(chapter.scheduledAt).getTime() > now
            ),
        })),
      ),
    );
  }, [novelChapters]);

  const importNovel = novels?.find((n) => n.slug === importSlug) ?? null;

  async function handleImport(
    imported: ImportedChapter[],
    _fileName: string,
  ) {
    if (!importNovel) return;
    setImportBusy(true);
    setNotice(null);
    let created = 0;
    try {
      const existing = await fetchStudioChapters(importNovel.slug);
      let nextNumber =
        existing.length > 0
          ? Math.max(...existing.map((c) => c.number)) + 1
          : 1;
      let skipped = 0;
      let firstCreated: number | null = null;
      for (const chapter of imported) {
        if (!chapter.body.trim()) {
          skipped += 1;
          continue;
        }
        const saved = await createChapter(importNovel.slug, {
          number: nextNumber,
          chapterLabel: chapter.label || "Bab",
          title: chapter.title.trim() || t.wrUntitled,
          body: chapter.body,
          isLocked: false,
          isPublished: false,
        });
        if (firstCreated === null) firstCreated = saved.number;
        nextNumber = saved.number + 1;
        created += 1;
      }
      setImportOpen(false);
      setNotice(
        s2(
          "importDone",
          "{count} bab terimpor ke {novel} sebagai draf.{skipped}",
          "{count} chapters imported into {novel} as drafts.{skipped}",
          {
            count: created,
            novel: importNovel.title,
            skipped:
              skipped > 0
                ? s2(
                    "importSkipped",
                    " {count} bab kosong dilewati.",
                    " {count} empty chapters skipped.",
                    { count: skipped },
                  )
                : "",
          },
        ),
      );
      setReloadKey((k) => k + 1);
      if (firstCreated !== null) {
        router.push(`/studio/write/${importNovel.slug}/${firstCreated}`);
      }
    } catch (err) {
      // Partial import: chapters before the failure exist. Refresh
      // and report the count so the modal can warn against
      // re-importing (duplicates) instead of guessing.
      if (created > 0) setReloadKey((k) => k + 1);
      throw Object.assign(
        err instanceof Error ? err : new Error("import failed"),
        { createdCount: created },
      );
    } finally {
      setImportBusy(false);
    }
  }

  async function handleExport(novel: StudioNovel, format: NovelExportFormat) {
    setExporting(`${novel.slug}-${format}`);
    setExportStatus((prev) => {
      const next = { ...prev };
      delete next[novel.slug];
      return next;
    });
    try {
      const { blob, filename } = await downloadNovelExport(novel.slug, format);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportStatus((prev) => ({
        ...prev,
        [novel.slug]: {
          kind: "success",
          message: s2(
            "exportDone",
            "Terunduh: {file}",
            "Downloaded: {file}",
            { file: filename },
          ),
        },
      }));
    } catch {
      setExportStatus((prev) => ({
        ...prev,
        [novel.slug]: {
          kind: "error",
          message: s2(
            "exportError",
            "Ekspor gagal. Coba lagi sebentar lagi.",
            "Export failed. Please try again in a moment.",
          ),
        },
      }));
    } finally {
      setExporting(null);
    }
  }

  function saveDailyTarget() {
    const next = Math.max(
      0,
      Math.min(100000, Math.round(Number.parseInt(draftTarget, 10) || 0)),
    );
    setDailyTarget(next);
    setDraftTarget(String(next));
    try {
      localStorage.setItem(DAILY_TARGET_KEY, String(next));
    } catch {
      // Session-only target.
    }
    setTargetSaved(true);
  }

  const pageTitle = isWriterStudio
    ? s2("writerStudioTitle", "Studio Penulis", "Writer Studio")
    : t.studioTitle;
  const pageSubtitle = isWriterStudio
    ? s2(
        "writerStudioSubtitle",
        "Novel, antrean hari ini, komentar pembaca, dan penghasilan menulismu.",
        "Your novels, today's queue, reader comments, and writing earnings.",
      )
    : t.studioSubtitle;

  if (authLoading) {
    return (
      <div className={studioPageClass}>
        <StudioHeader
          title={pageTitle}
          subtitle={isWriterStudio ? pageSubtitle : undefined}
        />
        <LoadingCards />
      </div>
    );
  }

  if (!user || needsLogin) {
    return (
      <div className={studioPageClass}>
        <StudioHeader title={pageTitle} subtitle={t.studioLoginBody} />
        <LoginPrompt next={isWriterStudio ? "/studio/writer" : "/studio"} />
      </div>
    );
  }

  const hasNovels = (novels?.length ?? 0) > 0;
  const chaptersPublished = (novels ?? []).reduce(
    (sum, novel) => sum + novel.publishedChapters,
    0,
  );
  // Activity-derived roles from /me UNION capabilities fetched
  // above (same server derivation); writer also counts once a
  // novel exists even if neither list has refreshed yet.
  const roles = user.roles ?? [user.role];
  const activeSections = activeHubSections({
    roles,
    capabilities,
    hasNovels,
  });
  const hubRoles: HubRole[] = [
    {
      section: "writer",
      title: t.studioRoleWriter,
      description: t.studioRoleWriterDesc,
      activateHint: t.hubActivateWriter,
      active: activeSections.writer,
      studioHref: "/studio/writer",
      openLabel: s2("openWriterStudio", "Buka Studio Penulis", "Open Writer Studio"),
    },
    {
      section: "editor",
      title: t.mpTypeEditor,
      description: t.studioRoleEditorDesc,
      activateHint: t.hubActivateEditor,
      active: activeSections.editor,
      studioHref: "/studio/editor",
      openLabel: t.studioOpenEditor,
    },
    {
      section: "translator",
      title: t.mpTranslator,
      description: t.studioRoleTranslatorDesc,
      activateHint: t.hubActivateTranslator,
      active: activeSections.translator,
      studioHref: "/studio/translator",
      openLabel: t.studioOpenTranslator,
    },
    {
      section: "illustrator",
      title: t.studioRoleIllustrator,
      description: t.studioRoleIllustratorDesc,
      activateHint: t.hubActivateIllustrator,
      active: activeSections.illustrator,
      studioHref: "/studio/illustrator",
      openLabel: t.studioOpenIllustrator,
    },
    {
      section: "voice",
      title: t.studioRoleVoice,
      description: t.studioRoleVoiceDesc,
      activateHint: t.hubActivateVoice,
      active: activeSections.voice,
      studioHref: "/studio/voice",
      openLabel: t.studioOpenVoice,
    },
  ];
  const byRole = earnings
    ? [
        { label: t.studioRoleWriter, value: earnings.byRole.writer },
        { label: t.mpTranslator, value: earnings.byRole.translator },
        { label: t.mpTypeEditor, value: earnings.byRole.editor },
        { label: t.studioRoleVoice, value: earnings.byRole.voiceOver },
        { label: t.studioRoleIllustrator, value: earnings.byRole.illustrator },
        { label: t.hubEarningsCategoryGift, value: earnings.byRole.gift },
        { label: t.fanficOriginalAuthor, value: earnings.byRole.originalAuthor },
        { label: t.studioRoleOther, value: earnings.byRole.other },
      ]
    : [];

  // Penghasilan lives on the Ringkasan dashboard now (Maulana,
  // 2026-12-15). Layout: header (title + range + CSV export),
  // chart beside balance/by-role, recent entries beside payout —
  // two balanced columns on desktop, stacked on phone. In the Hub
  // it is one subsection among peers (aks-h2, ruled top); in the
  // Writer studio Penghasilan section it is the page heading.
  const rangeOptions: { value: EarningsRange; label: string }[] = [
    { value: 7, label: t.hubEarningsRange7 },
    { value: 14, label: t.hubEarningsRange14 },
    { value: 30, label: t.hubEarningsRange30 },
    { value: 90, label: t.hubEarningsRange90 },
    { value: 365, label: t.hubEarningsRange365 },
    { value: "all", label: t.hubEarningsRangeAll },
  ];
  const earningsRangeToggle = (
        <div
          role="group"
          aria-label={t.hubEarningsRangeLabel}
          className="ml-auto flex flex-wrap overflow-hidden rounded-lg border border-ink/15 dark:border-white/15"
        >
          {rangeOptions.map((option) => (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={seriesRange === option.value}
              onClick={() => setSeriesRange(option.value)}
              className={`min-h-[44px] px-3 text-sm font-semibold transition ${
                seriesRange === option.value
                  ? "bg-ice-calm text-white"
                  : "text-ink/70 hover:bg-ink/[0.03] hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
  );

  const categoryLabels: Record<EarningsCategoryFilter, string> = {
    total: t.hubEarningsCategoryTotal,
    writer: t.studioRoleWriter,
    editor: t.mpTypeEditor,
    translator: t.mpTranslator,
    illustrator: t.studioRoleIllustrator,
    voice_over: t.studioRoleVoice,
    gift: t.hubEarningsCategoryGift,
    original_author: t.fanficOriginalAuthor,
    other: t.studioRoleOther,
  };
  const rangeTotalLabel =
    seriesRange === "all"
      ? t.hubEarningsRangeTotalAll
      : seriesRange === 365
        ? t.hubEarningsRangeTotalYear
        : t.hubEarningsRangeTotal.replace("{days}", String(seriesRange));

  const earningsChart = (
    <>
      {seriesError ? (
        <div>
          <ErrorBox
            message={t.hubEarningsChartError}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </div>
      ) : series === null ? (
        <div
          aria-hidden="true"
          className="h-36 animate-pulse rounded-lg bg-ink/[0.03] dark:bg-white/5"
        />
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="aks-stat-label">
                {t.hubEarningsToday}
              </dt>
              <dd className="aks-stat-num mt-1">
                {`+${formatCount(earningsTodayValue(series, categoryFilter), lang)} `}
                <span className="aks-meta font-semibold">
                  {t.coins}
                </span>
              </dd>
            </div>
            <div>
              <dt className="aks-stat-label">
                {rangeTotalLabel}
              </dt>
              <dd className="aks-stat-num mt-1">
                {`${formatCount(earningsRangeTotal(series, categoryFilter), lang)} `}
                <span className="aks-meta font-semibold">
                  {t.coins}
                </span>
              </dd>
            </div>
          </dl>

          {/* Category legend + filter. Total (default) stacks every
              category; picking one isolates that source. */}
          <div
            role="group"
            aria-label={t.hubEarningsCategoryLabel}
            className="mt-4 flex flex-wrap gap-1.5"
          >
            {(["total", ...EARNINGS_CATEGORIES] as EarningsCategoryFilter[]).map(
              (cat) => {
                const active = categoryFilter === cat;
                const value =
                  cat === "total" ? series.total : series.categoryTotals[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition ${
                      active
                        ? "border-ice-calm bg-ice-calm text-white"
                        : "border-ink/15 text-ink/70 hover:border-ice-calm hover:text-ice-deep dark:border-white/15 dark:text-white/70 dark:hover:text-ice-bright"
                    }`}
                  >
                    {cat !== "total" && (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                        style={{ backgroundColor: EARNINGS_CATEGORY_COLORS[cat] }}
                      />
                    )}
                    {categoryLabels[cat]}
                    <span className="tabular-nums opacity-75">
                      {formatCount(value, lang)}
                    </span>
                  </button>
                );
              },
            )}
          </div>

          <div
            role="img"
            aria-label={`${t.hubEarningsChartTitle} (${categoryLabels[categoryFilter]}): ${rangeTotalLabel} ${formatCount(earningsRangeTotal(series, categoryFilter), lang)} ${t.coins}, ${t.hubEarningsToday} +${formatCount(earningsTodayValue(series, categoryFilter), lang)} ${t.coins}`}
            className={`mt-5 flex h-36 items-end border-b aks-divider ${
              series.points.length > 60 ? "gap-[2px]" : "gap-[3px]"
            }`}
          >
            {series.points.map((point) => {
              const max = Math.max(
                1,
                ...series.points.map((p) =>
                  earningsPointValue(p, categoryFilter),
                ),
              );
              const value = earningsPointValue(point, categoryFilter);
              const segments = earningsSegments(point, categoryFilter);
              const dateLabel = new Date(
                `${point.date}T00:00:00`,
              ).toLocaleDateString(lang === "id" ? "id-ID" : "en-US", {
                day: "numeric",
                month: "short",
                ...(series.granularity === "month"
                  ? { year: "numeric" }
                  : {}),
              });
              const label = [
                t.hubEarningsDayCoins
                  .replace("{date}", dateLabel)
                  .replace("{coins}", formatCount(value, lang)),
                ...(categoryFilter === "total"
                  ? segments.map(
                      (seg) =>
                        `${categoryLabels[seg.category]}: ${formatCount(seg.coins, lang)}`,
                    )
                  : []),
              ].join("\n");
              return (
                <div
                  key={point.date}
                  title={label}
                  className="flex h-full min-w-0 flex-1 items-end"
                >
                  {value === 0 ? (
                    <div className="w-full rounded-t-[3px] bg-ink/10 dark:bg-white/10" style={{ height: "3px" }} />
                  ) : (
                    <div
                      className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]"
                      style={{
                        height: `${Math.max(6, (value / max) * 100)}%`,
                      }}
                    >
                      {segments.map((seg) => (
                        <div
                          key={seg.category}
                          style={{
                            height: `${(seg.coins / value) * 100}%`,
                            backgroundColor:
                              EARNINGS_CATEGORY_COLORS[seg.category],
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="aks-meta mt-1.5 flex justify-between font-semibold tabular-nums"
          >
            {[series.points[0], series.points[series.points.length - 1]]
              .filter(Boolean)
              .map((point) => (
                <span key={point.date}>
                  {new Date(`${point.date}T00:00:00`).toLocaleDateString(
                    lang === "id" ? "id-ID" : "en-US",
                    series.granularity === "month"
                      ? { month: "short", year: "numeric" }
                      : { day: "numeric", month: "short" },
                  )}
                </span>
              ))}
          </div>
          {series.total === 0 && (
            <p className="aks-meta mt-3 max-w-2xl">
              {t.hubEarningsChartEmpty}
            </p>
          )}
        </>
      )}
    </>
  );

  const earningsBlockFor = (hubLayout: boolean) => {
    if (hubLayout) {
      // Hub earnings: universal chart only — no balance, by-role,
      // recent entries, payout card, or CSV export (those live in
      // the writer studio Penghasilan section).
      return (
        <section
          ref={earningsBlockRef}
          id="studio-earnings"
          aria-label={t.studioEarningsTitle}
          className="mt-10 scroll-mt-24 border-t aks-divider pt-6"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="aks-h2">{t.studioEarningsTitle}</h2>
            <span className="aks-stat-label">{t.hubEarningsChartTitle}</span>
            {earningsRangeToggle}
          </div>
          <div className="mt-5 min-w-0">{earningsChart}</div>
        </section>
      );
    }
    return (
    <section
      ref={earningsBlockRef}
      id="studio-earnings"
      aria-label={t.studioEarningsTitle}
      className={
        hubLayout
          ? "mt-10 scroll-mt-24 border-t aks-divider pt-6"
          : "scroll-mt-24"
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className={hubLayout ? "aks-h2" : "aks-section-title"}>
          {t.studioEarningsTitle}
        </h2>
        <span className="aks-stat-label">
          {t.hubEarningsChartTitle}
        </span>
        {earningsRangeToggle}
        <button
          type="button"
          onClick={async () => {
            const { API_URL, getAccessToken } = await import("@/lib/api");
            const token = getAccessToken();
            const res = await fetch(
              `${API_URL}/api/v1/me/earnings/export.csv`,
              { headers: token ? { Authorization: `Bearer ${token}` } : {} },
            );
            if (!res.ok) return;
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "novelovia-earnings.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}
          className="aks-btn-secondary"
        >
          {t.studioExportEarnings}
        </button>
      </div>

      <div className="mt-5 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
      {earningsChart}
        </div>
        <div className="min-w-0">
        {earningsError ? (
          <div>
            <ErrorBox
              message={earningsError}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          </div>
        ) : earnings === null ? (
          <LoadingCards count={3} />
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3 border-y aks-divider py-4">
              {[
                { label: t.yourBalance, value: earnings.balance },
                { label: t.ctTotalEarned, value: earnings.totalEarned },
                { label: t.ctTotalSpent, value: earnings.totalSpent },
              ].map((stat) => (
                <div key={stat.label} className="min-w-0">
                  <dt className="aks-stat-label">
                    {stat.label}
                  </dt>
                  <dd className="aks-stat-num mt-1 break-words !text-[17px] leading-tight">
                    {`${formatCount(stat.value, lang)} `}
                    <span className="aks-meta block font-semibold">
                      {t.coins}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>

            {earnings.totalEarned === 0 && earnings.totalSpent === 0 ? (
              <details className="group mt-4">
                <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center text-sm font-semibold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright [&::-webkit-details-marker]:hidden">
                  {lang === "id"
                    ? "Belum ada penghasilan — lihat cara koin masuk"
                    : "No earnings yet — see how coins come in"}
                  <span aria-hidden="true" className="ml-1.5 transition group-open:rotate-180">{" ↓"}</span>
                </summary>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink/70 dark:text-white/70">
                  {lang === "id"
                    ? "Penghasilan berasal dari bab berbayar yang dibuka pembaca dan dari kontrak Pasar Kerja (terjemahan, penyuntingan, cover, pengisi suara). Biaya platform 30% dipotong dari setiap transaksi; sisanya dibagi sesuai kesepakatan. Dana kontrak ditahan (escrow) sampai pekerjaan diterima."
                    : "Earnings come from paid chapters readers unlock and from Marketplace contracts (translation, editing, covers, voice work). A 30% platform fee is deducted from each transaction; the rest is split as agreed. Contract funds are held in escrow until the work is accepted."}
                </p>
              </details>
            ) : (
              <>
                <h3 className="aks-h3 mt-6">
                  {t.studioByRole}
                </h3>
                <dl className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
                  {byRole
                    .filter((row) => row.value !== 0)
                    .map((row) => (
                      <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
                        <dt className="min-w-0 break-words text-sm font-semibold text-ink/70 dark:text-white/70">
                          {row.label}
                        </dt>
                        <dd className="aks-stat-num shrink-0 !text-lg">
                          {`${formatCount(row.value, lang)} `}
                          <span className="aks-meta font-semibold">{t.coins}</span>
                        </dd>
                      </div>
                    ))}
                </dl>
              </>
            )}

            <p className="aks-meta mt-3 max-w-2xl">
              {lang === "id"
                ? "Penghasilan kreator hanya menghitung koin dari karya dan kontrak. Aktivitas di bawah mencakup semua koin (absen harian, imbalan membaca, buka bab), sehingga totalnya berbeda."
                : "Creator earnings count only coins from your work and contracts. The activity below covers all coins (daily check-ins, reading rewards, chapter unlocks), so the totals differ."}
            </p>
          </>
        )}
        </div>
      </div>

      <div
        className={`mt-8 grid items-start gap-x-10 gap-y-8 ${
          earnings && !earningsError ? "lg:grid-cols-2" : ""
        }`}
      >
        {earnings && !earningsError && (
          <div className="min-w-0">
            <h3 className="aks-h3">{t.ctRecentEntries}</h3>
            {earnings.entries.length === 0 ? (
              <div className="mt-3">
                <StudioEmptyState
                  compact
                  title={t.studioNoEntries}
                  hint={s2(
                    "earningsEmptyHint",
                    "Koin dari bab berbayar dan kontrak akan muncul di sini.",
                    "Coins from paid chapters and contracts will show up here.",
                  )}
                />
              </div>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="aks-table [&_td:first-child]:pl-0 [&_td:last-child]:pr-0">
                  <tbody>
                    {earnings.entries.slice(0, 15).map((entry) => (
                      <tr key={entry.id}>
                        <td className="font-semibold text-ink/85 dark:text-white/85">
                          {kindLabel(t, entry.kind, lang)}
                        </td>
                        <td className="aks-meta hidden whitespace-nowrap min-[480px]:table-cell">
                          {formatDate(entry.createdAt, lang)}
                        </td>
                        <td
                          className={`whitespace-nowrap text-right font-semibold tabular-nums ${
                            entry.amount >= 0
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-red-700 dark:text-red-300"
                          }`}
                        >
                          {entry.amount >= 0 ? "+" : "−"}
                          {`${formatCount(Math.abs(entry.amount), lang)} ${t.coins}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        <PayoutLinkCard embedded />
      </div>
    </section>
    );
  };

  // --- Ringkasan dashboard blocks (Maulana, 2026-12-15) ---
  // Real data only: author stats, own novels, own contracts.
  const totals = novelTotals(novels ?? []);
  const top = topNovels(novels ?? [], 5);
  const openContracts = activeContracts(dashContracts ?? [], 6);
  const openCover = (dashCoverContracts ?? []).filter((c) =>
    ["active", "disputed", "delivered"].includes(c.status),
  );
  const openAudio = (dashAudiobooks ?? []).filter((c) =>
    ["active", "disputed"].includes(c.status),
  );
  const contractsLoading =
    dashContracts === null && queues !== "error";
  const contractStatusLabel = (status: string) =>
    status === "disputed"
      ? t.ctStatusDisputed
      : status === "delivered"
        ? t.ctStatusActive
        : t.ctStatusActive;
  const deadlineLabel = (deadlineAt: string | null) => {
    const days = deadlineDays(deadlineAt);
    if (days === null) return t.hubDashNoDeadline;
    if (days === 0) return t.hubDashDeadlineToday;
    if (days < 0)
      return t.hubDashDeadlineOverdue.replace("{days}", String(-days));
    return t.hubDashDeadlineIn.replace("{days}", String(days));
  };

  const todayBlock = activeSections.writer ? (
    <section aria-label={t.hubDashTodayTitle} className="mt-8">
      <h3 className="aks-h2">{t.hubDashTodayTitle}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 border-y aks-divider py-4 lg:grid-cols-4">
        {[
          {
            label: t.hubDashWordsToday,
            value: formatCount(stats?.wordsToday ?? 0, lang),
          },
          {
            label: t.hubDashDailyTarget,
            value: formatCount(dailyTarget, lang),
          },
          {
            label: t.hubDashStreak,
            value: t.hubDashStreakDays.replace(
              "{count}",
              String(stats?.currentStreak ?? 0),
            ),
          },
          {
            label: t.hubDashUnreadComments,
            value: formatCount(unreadComments, lang),
          },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0">
            <dt className="aks-stat-label">{stat.label}</dt>
            <dd className="aks-stat-num mt-1 tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      {dailyTarget > 0 && (
        <div
          role="progressbar"
          aria-label={t.hubDashDailyTarget}
          aria-valuemin={0}
          aria-valuemax={dailyTarget}
          aria-valuenow={Math.min(stats?.wordsToday ?? 0, dailyTarget)}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10"
        >
          <div
            className="h-full rounded-full bg-ice-calm transition-[width]"
            style={{
              width: `${Math.min(100, ((stats?.wordsToday ?? 0) / dailyTarget) * 100)}%`,
            }}
          />
        </div>
      )}
    </section>
  ) : null;

  const novelPerfBlock = activeSections.writer ? (
    <section aria-label={t.hubDashNovelsTitle} className="mt-10">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="aks-h2">{t.hubDashNovelsTitle}</h3>
        <PendingLink
          href="/studio/novels"
          className="aks-link ml-auto text-sm font-semibold"
        >
          {t.studioManageNovelsTitle}
        </PendingLink>
      </div>
      <p className="aks-meta mt-1 max-w-2xl">{t.hubDashNovelsHint}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-y aks-divider py-4 min-[480px]:grid-cols-3 xl:grid-cols-5">
        {[
          { label: t.hubDashReaders, value: totals.readers },
          { label: t.hubDashLikes, value: totals.likes },
          { label: t.hubDashChaptersPublished, value: totals.publishedChapters },
          { label: t.hubDashChaptersDraft, value: totals.draftChapters },
          { label: t.hubDashNovelEarnings, value: totals.earningsCoins },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0">
            <dt className="aks-stat-label">{stat.label}</dt>
            <dd className="aks-stat-num mt-1 tabular-nums">
              {formatCount(stat.value, lang)}
            </dd>
          </div>
        ))}
      </dl>
      {novels === null ? (
        <LoadingCards count={2} />
      ) : top.length === 0 ? (
        <p className="aks-empty mt-4 py-5">
          <span className="aks-empty-title">{t.hubDashNoNovels}</span>
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="aks-table [&_td:first-child]:pl-0 [&_td:last-child]:pr-0">
            <thead>
              <tr>
                <th className="text-left">{t.hubDashNovelsTitle}</th>
                <th className="text-right">{t.hubDashReaders}</th>
                <th className="hidden text-right min-[480px]:table-cell">{t.hubDashLikes}</th>
                <th className="hidden text-right sm:table-cell">{t.hubDashRating}</th>
                <th className="text-right">{t.chapters}</th>
              </tr>
            </thead>
            <tbody>
              {top.map((novel) => (
                <tr key={novel.id}>
                  <td className="min-w-0">
                    <PendingLink
                      href={`/studio/novels/${novel.slug}`}
                      className="aks-link font-semibold"
                    >
                      {novel.title}
                    </PendingLink>
                  </td>
                  <td className="text-right tabular-nums">{formatCount(novel.readsCount, lang)}</td>
                  <td className="hidden text-right tabular-nums min-[480px]:table-cell">{formatCount(novel.likesCount, lang)}</td>
                  <td className="hidden text-right tabular-nums sm:table-cell">
                    {novel.likeRating !== null
                      ? novel.likeRating.toFixed(1)
                      : t.hubDashNoRating}
                  </td>
                  <td className="text-right tabular-nums">
                    {formatCount(novel.publishedChapters, lang)}
                    {novel.draftChapters > 0
                      ? ` (+${formatCount(novel.draftChapters, lang)})`
                      : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  ) : null;

  const contractsBlock = (
    <section aria-label={t.hubDashContractsTitle} className="mt-10">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="aks-h2">{t.hubDashContractsTitle}</h3>
        <PendingLink
          href="/contracts"
          className="aks-link ml-auto text-sm font-semibold"
        >
          {t.hubDashViewAllContracts}
        </PendingLink>
      </div>
      <p className="aks-meta mt-1 max-w-2xl">{t.hubDashContractsHint}</p>
      {queues === "error" ? (
        <div className="mt-4">
          <ErrorBox
            message={t.hubEarningsChartError}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </div>
      ) : contractsLoading ? (
        <LoadingCards count={2} />
      ) : openContracts.length === 0 &&
        openCover.length === 0 &&
        openAudio.length === 0 ? (
        <p className="aks-empty mt-4 py-5">
          <span className="aks-empty-title">{t.hubDashNoContracts}</span>
        </p>
      ) : (
        <ul className="mt-4 grid gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {openContracts.map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href={`/contracts/${contract.id}`}
                className="flex min-h-[52px] items-center gap-x-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {contract.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {contract.type === "editor"
                      ? t.mpTypeEditor
                      : t.mpTranslator}
                    {" · "}
                    {contract.writer.id === user.id
                      ? t.hubDashAsWriter
                      : t.hubDashAsWorker}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="aks-badge">{contractStatusLabel(contract.status)}</span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    (deadlineDays(contract.deadlineAt) ?? 1) < 0
                      ? "text-danger dark:text-danger-bright"
                      : "text-ink/70 dark:text-white/70"
                  }`}
                >
                  {deadlineLabel(contract.deadlineAt)}
                </span>
                </span>
              </PendingLink>
            </li>
          ))}
          {openCover.map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href="/studio/illustrator"
                className="flex min-h-[52px] items-center gap-x-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {contract.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {t.hubDashCoverContract}
                    {" · "}
                    {contract.writer.id === user.id
                      ? t.hubDashAsWriter
                      : t.hubDashAsWorker}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="aks-badge">{contractStatusLabel(contract.status)}</span>
                <span className="text-sm font-semibold text-ink/70 dark:text-white/70">
                  {t.hubDashNoDeadline}
                </span>
                </span>
              </PendingLink>
            </li>
          ))}
          {openAudio.map((project) => (
            <li key={project.id}>
              <PendingLink
                href="/studio/voice"
                className="flex min-h-[52px] items-center gap-x-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {project.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {t.hubDashAudiobook}
                    {" · "}
                    {project.writer.id === user.id
                      ? t.hubDashAsWriter
                      : t.hubDashAsWorker}
                    {" · "}
                    {`${formatCount(project.deliveredChapters, lang)}/${formatCount(project.chaptersCount, lang)} ${t.chapters}`}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="aks-badge">{contractStatusLabel(project.status)}</span>
                <span className="text-sm font-semibold text-ink/70 dark:text-white/70">
                  {t.hubDashNoDeadline}
                </span>
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  // Hub = ONLY Masuk Studio cards + universal earnings chart
  // (Maulana, 2026-12-17). No greeting, no other blocks; writer
  // stats/performance/contracts live in /studio/writer.
  const summaryContent = (
    <div>
      <section aria-label={t.studioRolesTitle}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
          {hubRoles.map((role) => {
            const queue =
              role.section !== "writer" &&
              queues !== null &&
              queues !== "error"
                ? queues[role.section]
                : null;
            return (
              <li key={role.section} className="min-w-0">
                <PendingLink
                  href={role.studioHref}
                  aria-label={`${role.openLabel} — ${role.active ? t.studioActive : t.studioInactive}`}
                  className={`aks-card relative flex aspect-[4/3] min-w-0 flex-col items-center justify-center gap-2 px-2 py-3 text-center transition hover:border-ice/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 sm:gap-3 sm:px-3 sm:py-4 lg:gap-2 lg:px-2 lg:py-3 ${
                    role.active
                      ? "border-t-2 border-t-ice-calm dark:border-t-ice"
                      : ""
                  }`}
                >
                  {queue && queue.open > 0 && (
                    <span className="aks-badge absolute right-2.5 top-2.5 tabular-nums">
                      {formatCount(queue.open, lang)}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={`flex items-center justify-center ${
                      role.active
                        ? "text-ice-deep dark:text-ice-bright"
                        : "text-ink/45 dark:text-white/45"
                    }`}
                  >
                    <HubRoleIcon section={role.section} />
                  </span>
                  <span className="min-w-0">
                    <span className="aks-h3 block truncate leading-tight">
                      {role.title}
                    </span>
                    <span
                      className={`mt-1 flex items-center justify-center gap-1.5 text-[13px] font-semibold ${
                        role.active
                          ? "text-ice-deep dark:text-ice-bright"
                          : "text-ink/50 dark:text-white/50"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${
                          role.active
                            ? "bg-ice-calm dark:bg-ice"
                            : "bg-ink/25 dark:bg-white/25"
                        }`}
                      />
                      {role.active ? t.studioActive : t.studioInactive}
                    </span>
                  </span>
                </PendingLink>
              </li>
            );
          })}
          <li className="min-w-0">
            <PendingLink
              href="/marketplace"
              aria-label={t.studioViewMarketplace}
              className="aks-card relative flex aspect-[4/3] min-w-0 flex-col items-center justify-center gap-2 px-2 py-3 text-center transition hover:border-ice/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 sm:gap-3 sm:px-3 sm:py-4 lg:gap-2 lg:px-2 lg:py-3"
            >
              <span
                aria-hidden="true"
                className="flex items-center justify-center text-ice-deep dark:text-ice-bright"
              >
                <HubRoleIcon section="marketplace" />
              </span>
              <span className="aks-h3 block max-w-full truncate leading-tight">
                {t.navMarketplace}
              </span>
            </PendingLink>
          </li>
        </ul>
      </section>

      {earningsBlockFor(true)}
    </div>
  );

  const commentsContent = (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title">
            {s2("quickComments", "Komentar Pembaca", "Reader Comments")}
          </h2>
          <p className="aks-meta mt-1 max-w-2xl">
            {s2(
              "commentsInboxHint",
              "Komentar di bab-babmu, terbaru di atas. Balasanmu tampil di bab yang sama.",
              "Comments on your chapters, newest first. Your reply lands on the same chapter.",
            )}
          </p>
        </div>
        {commentsOpen && (
          <button
            type="button"
            onClick={() => selectSection("queue")}
            className={secondaryButtonClass}
          >
            {s2("backToQueue", "← Antrean", "← Queue")}
          </button>
        )}
      </div>
      <div className="mt-6">
        {!commentsLoaded ? (
          <LoadingCards count={2} />
        ) : commentsError && comments.length === 0 ? (
          <ErrorBox
            message={s2(
              "commentsLoadError",
              "Komentar gagal dimuat. Coba lagi sebentar lagi.",
              "Comments failed to load. Please try again in a moment.",
            )}
            onRetry={() => {
              setCommentsLoaded(false);
              setReloadKey((k) => k + 1);
            }}
          />
        ) : (
          <CommentsInbox
            hideTitle
            comments={comments.map(toInboxComment)}
            onReply={async (comment, text) => {
              const reply = await replyToAuthorComment(comment.id, text);
              setComments((prev) =>
                prev.map((c) =>
                  c.id === comment.id
                    ? { ...c, isRead: true, replies: [...c.replies, reply], replyCount: c.replyCount + 1 }
                    : c,
                ),
              );
              setUnreadComments((n) => Math.max(0, n - 1));
            }}
            onMarkRead={async (comment) => {
              await markAuthorCommentRead(comment.id);
              setComments((prev) =>
                prev.map((c) =>
                  c.id === comment.id ? { ...c, isRead: true } : c,
                ),
              );
              setUnreadComments((n) => Math.max(0, n - 1));
            }}
            onMarkAllRead={async () => {
              const unread = comments.filter((c) => !c.isRead);
              await Promise.all(
                unread.map((c) => markAuthorCommentRead(c.id)),
              );
              setComments((prev) => prev.map((c) => ({ ...c, isRead: true })));
              setUnreadComments(0);
            }}
            onOpenComment={(comment) => {
              const full = comments.find((c) => c.id === comment.id);
              if (full?.novelSlug && full.chapterNumber !== null) {
                router.push(
                  comment.href ??
                    `/novel/${full.novelSlug}/chapter/${full.chapterNumber}`,
                );
              }
            }}
          />
        )}
      </div>
    </div>
  );

  const workspaceContent = (
    <div>
      <StudioDashboard
        embedded
        quickActions={[
          ...(hasNovels
            ? [
                {
                  id: "import-manuscript",
                  label: s2("quickImport", "Impor Naskah", "Import Manuscript"),
                  hint: s2(
                    "quickImportHint",
                    "Dari file .txt atau .md",
                    "From a .txt or .md file",
                  ),
                },
              ]
            : []),
          {
            id: "comments",
            label: s2("quickComments", "Komentar Pembaca", "Reader Comments"),
            hint:
              unreadComments > 0
                ? s2(
                    "quickCommentsUnread",
                    "{count} belum dibaca",
                    "{count} unread",
                    { count: unreadComments },
                  )
                : s2(
                    "quickCommentsHint",
                    "Balas komentar terbaru",
                    "Reply to the latest comments",
                  ),
          },
        ]}
        authorName={user.displayName}
        continueWriting={
          continueTarget
            ? {
                novelId: continueTarget.novel.id,
                novelTitle: continueTarget.novel.title,
                chapterLabel: continueTarget.meta
                  ? `${continueTarget.meta.chapterLabel} ${continueTarget.meta.number}`
                  : undefined,
                chapterTitle: continueTarget.meta?.title,
                wordCount: continueTarget.meta?.wordCount,
                updatedAt:
                  continueTarget.meta?.updatedAt ||
                  continueTarget.novel.updatedAt,
                coverUrl: continueTarget.novel.coverUrl,
                progressPercent:
                  continueTarget.meta && continueTarget.meta.wordTarget > 0
                    ? Math.min(
                        100,
                        (continueTarget.meta.wordCount /
                          continueTarget.meta.wordTarget) *
                          100,
                      )
                    : undefined,
              }
            : null
        }
        stats={{
          wordsToday: stats?.wordsToday ?? 0,
          dailyTarget,
          streakDays: stats?.currentStreak ?? 0,
          totalWords: stats?.totalWords,
          chaptersPublished,
        }}
        recentDocuments={recentDocuments}
        unreadComments={unreadComments}
        onContinue={() => {
          if (continueTarget) {
            router.push(
              `/studio/write/${continueTarget.novel.slug}/${continueTarget.chapter}`,
            );
          }
        }}
        onOpenDocument={(doc) => {
          const chapterDoc = novelChapters
            .flatMap(({ novel, chapters }) =>
              chapters.map((chapter) => ({ novel, chapter })),
            )
            .find(({ chapter }) => `chapter-${chapter.id}` === doc.id);
          if (chapterDoc) {
            router.push(
              `/studio/write/${chapterDoc.novel.slug}/${chapterDoc.chapter.number}`,
            );
            return;
          }
          const privateDoc = documents.find(
            ({ doc: entry }) => `doc-${entry.id}` === doc.id,
          );
          if (privateDoc) {
            router.push(
              `/studio/write/${privateDoc.novel.slug}/doc-${privateDoc.doc.id}`,
            );
          }
        }}
        onCreateNovel={() => router.push("/studio/novels/new")}
        onImportManuscript={
          hasNovels ? () => setImportOpen(true) : undefined
        }
        onOpenComments={() => selectSection("queue", true)}
      />

      {notice && (
        <p
          role="status"
          className="mt-4 border-l-[3px] border-ice-calm bg-ice-soft/60 px-4 py-3 text-sm font-semibold text-ice-deep dark:border-ice dark:bg-ice/10 dark:text-ice-bright"
        >
          {notice}
        </p>
      )}

      {/* Stock/target/export beside the release calendar on desktop */}
      <div
        className={
          hasNovels
            ? "grid items-start gap-x-10 xl:grid-cols-2"
            : undefined
        }
      >
      {hasNovels && (
        <WriterTool
          id="stock"
          title={s2("stockTargetTitle", "Stok Bab & Target", "Chapter Stock & Target")}
          summary={
            stockpile.status === "empty"
              ? s2("insightsStockEmpty", "Stok bab kosong", "No chapter stock")
              : stockpile.status === "low"
                ? s2("insightsStockLow", "Stok bab menipis", "Chapter stock low")
                : s2("insightsStockHealthy", "Stok bab aman", "Chapter stock healthy")
          }
          openTool={openWriterTool}
          onToggle={toggleWriterTool}
        >
        <section className="min-w-0 pt-1 xl:mt-8 xl:border-t aks-divider xl:pt-5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="aks-h2 hidden xl:block">
              {s2("stockTargetTitle", "Stok Bab & Target", "Chapter Stock & Target")}
            </h2>
            <span className="aks-stat-label">
              {stockpile.status === "empty"
                ? s2("insightsStockEmpty", "Stok bab kosong", "No chapter stock")
                : stockpile.status === "low"
                  ? s2("insightsStockLow", "Stok bab menipis", "Chapter stock low")
                  : s2(
                      "insightsStockHealthy",
                      "Stok bab aman",
                      "Chapter stock healthy",
                    )}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink/75 dark:text-white/75">
              {stockpile.scheduledCount === 0
                ? s2(
                    "insightsStockNone",
                    "Belum ada bab terjadwal. Bab terjadwal terbit otomatis pada waktunya.",
                    "No scheduled chapters yet. Scheduled chapters publish automatically at their set time.",
                  )
                : s2(
                    "insightsStockSummary",
                    "{count} bab terjadwal, cukup untuk sekitar {days} hari rilis.",
                    "{count} scheduled chapters, enough for about {days} days of releases.",
                    {
                      count: stockpile.scheduledCount,
                      days: Math.round(stockpile.bufferDays),
                    },
                  )}
              {stockpile.nextScheduledAt &&
                ` ${s2("stockpileNext", "Berikutnya {date}.", "Next {date}.", {
                  date: new Date(stockpile.nextScheduledAt).toLocaleString(
                    lang === "id" ? "id-ID" : "en-US",
                  ),
                })}`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="aks-h3 flex items-center gap-2">
                {s2("dailyTarget", "Target harian (kata)", "Daily target (words)")}
                <input
                  type="number"
                  min={0}
                  step={100}
                  inputMode="numeric"
                  value={draftTarget}
                  onChange={(e) => {
                    setDraftTarget(e.target.value);
                    setTargetSaved(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveDailyTarget();
                  }}
                  className="min-h-[40px] w-24 rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-base font-semibold tabular-nums text-ink outline-none focus:border-ice-deep dark:border-white/15 dark:bg-graphite dark:text-white"
                />
              </label>
              <button
                type="button"
                onClick={saveDailyTarget}
                disabled={draftTarget.trim() === String(dailyTarget)}
                className="aks-btn-primary aks-btn-sm min-h-[44px]"
              >
                {s2("saveTarget", "Simpan Target", "Save Target")}
              </button>
              <span role="status" className="text-sm font-semibold text-ice-deep dark:text-ice-bright">
                {targetSaved
                  ? s2("targetSaved", "✓ Tersimpan", "✓ Saved")
                  : draftTarget.trim() !== String(dailyTarget)
                    ? s2("targetUnsaved", "Belum disimpan", "Not saved yet")
                    : ""}
            </span>
          </div>

          <h3 className="aks-h3 mt-6">
            {s2("exportTitle", "Ekspor Naskah", "Export Manuscript")}
          </h3>
          <ul className="mt-2 divide-y divide-ink/10 dark:divide-white/10">
            {(novels ?? []).map((novel) => (
              <li
                key={novel.id}
                className="flex flex-wrap items-center gap-2 py-2.5"
              >
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink dark:text-white">
                  {novel.title}
                </span>
                {(["txt", "md"] as NovelExportFormat[]).map((format) => (
                  <button
                    key={format}
                    type="button"
                    disabled={exporting !== null}
                    aria-busy={exporting === `${novel.slug}-${format}`}
                    onClick={() => void handleExport(novel, format)}
                    className="aks-btn-secondary aks-btn-sm min-h-[44px]"
                  >
                    {exporting === `${novel.slug}-${format}` ? (
                      <>
                        <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        {s2("exporting", "Mengunduh…", "Downloading…")}
                      </>
                    ) : (
                      `.${format}`
                    )}
                  </button>
                ))}
                <PendingLink
                  href={`/studio/write/${novel.slug}/${novel.latestChapterNumber ?? "new"}`}
                  className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ice-deep underline-offset-4 transition hover:underline dark:text-ice-bright"
                >
                  {s2("openInEditor", "Buka di Editor", "Open in Editor")}
                </PendingLink>
                {exportStatus[novel.slug] && (
                  <span
                    role={exportStatus[novel.slug].kind === "error" ? "alert" : "status"}
                    className={`basis-full text-sm font-semibold ${
                      exportStatus[novel.slug].kind === "error"
                        ? "text-red-700 dark:text-red-300"
                        : "text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {exportStatus[novel.slug].kind === "success" ? "✓ " : ""}
                    {exportStatus[novel.slug].message}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
        </WriterTool>
      )}

        <WriterTool
          id="calendar"
          title={t.studioCalendarTitle}
          openTool={openWriterTool}
          onToggle={toggleWriterTool}
        >
          <StudioReleaseCalendar sectionClassName="mt-1 xl:mt-8" hideTitleOnMobile />
        </WriterTool>
      </div>

      {/* Reader analytics spans the full width (charts + tables) */}
      <WriterTool
        id="analytics"
        title={t.studioAnalyticsTitle}
        openTool={openWriterTool}
        onToggle={toggleWriterTool}
      >
        <StudioAnalytics sectionClassName="mt-1 xl:mt-8" hideTitleOnMobile />
      </WriterTool>

      {/* Manuscript tools side by side on desktop */}
      <div className="grid items-start gap-x-10 xl:grid-cols-2">
        <WriterTool
          id="checker"
          title={t.checkTitle}
          openTool={openWriterTool}
          onToggle={toggleWriterTool}
        >
          <ManuscriptCheck sectionClassName="mt-1 xl:mt-8" hideTitleOnMobile />
        </WriterTool>
        <WriterTool
          id="termbase"
          title={lang === "id" ? "Glosarium Istilah" : "Termbase"}
          openTool={openWriterTool}
          onToggle={toggleWriterTool}
        >
          <TermbaseManager sectionClassName="mt-1 xl:mt-8" hideTitleOnMobile />
        </WriterTool>
      </div>

    </div>
  );

  // Writer taxonomy sections (canonical order via StudioShell):
  // Antrean = today's queue + reader comments; Ruang Kerja =
  // dashboard/tools above; Lowongan = hiring + fanfic offers;
  // Profil & Portofolio = public profile + novel performance;
  // Penghasilan = the earnings block (chart, ledger, payout).
  const queueContent = commentsOpen ? (
    commentsContent
  ) : (
    <div>
      <h2 className="aks-section-title">
        {s2("writerQueueTitle", "Antrean Hari Ini", "Today's Queue")}
      </h2>
      {todayBlock}
      <div className="mt-8 min-h-[16rem]">
        <AuthorTodayQueue userId={user.id} hideTitle />
      </div>
      <div className="mt-8">{commentsContent}</div>
    </div>
  );

  const jobsContent = (
    <div>
      <h2 className="aks-section-title">
        {s2("writerJobsTitle", "Lowongan & Kontrak", "Jobs & Contracts")}
      </h2>
      <p className="aks-meta mt-1 max-w-2xl">
        {s2(
          "writerJobsHint",
          "Rekrut editor, penerjemah, ilustrator, atau pengisi suara untuk novelmu, dan pantau kontrak yang berjalan.",
          "Hire an editor, translator, illustrator, or voice actor for your novels, and track running contracts.",
        )}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <PendingLink href="/marketplace/new" className={primaryButtonClass}>
          {s2("writerPostJob", "Pasang Lowongan", "Post a Job")}
        </PendingLink>
        <PendingLink href="/marketplace" className={secondaryButtonClass}>
          {t.studioViewMarketplace}
        </PendingLink>
        <PendingLink href="/contracts" className={secondaryButtonClass}>
          {t.studioMyContracts}
        </PendingLink>
      </div>
      {contractsBlock}
      <div className="mt-10">
        <FanficOffersInbox />
      </div>
    </div>
  );

  const profileContent = (
    <div>
      <h2 className="aks-section-title">
        {s2(
          "writerProfileTitle",
          "Profil & Portofolio",
          "Profile & Portfolio",
        )}
      </h2>
      <p className="aks-meta mt-1 max-w-2xl">
        {s2(
          "writerProfileHint",
          "Profil publik dan karya yang tampil ke pembaca. Nama pena, bio, dan tautan sosial diatur di Pengaturan Akun.",
          "Your public profile and the work readers see. Pen name, bio, and social links live in Account Settings.",
        )}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <PendingLink
          href={`/users/${user.id}`}
          className={secondaryButtonClass}
        >
          {s2("writerPublicProfile", "Lihat Profil Publik", "View Public Profile")}
        </PendingLink>
        <PendingLink href="/pengaturan" className={secondaryButtonClass}>
          {s2("writerAccountSettings", "Pengaturan Akun", "Account Settings")}
        </PendingLink>
        <PendingLink href="/studio/novels" className={secondaryButtonClass}>
          {t.studioManageNovelsTitle}
        </PendingLink>
      </div>
      {novelPerfBlock ?? (
        <p className="aks-empty mt-8">
          <span className="aks-empty-title">{t.hubDashNoNovels}</span>
        </p>
      )}
    </div>
  );

  const writerSectionContent =
    novels === null ? (
      <LoadingCards />
    ) : section === "queue" ? (
      queueContent
    ) : section === "workspace" ? (
      workspaceContent
    ) : section === "jobs" ? (
      jobsContent
    ) : section === "profile" ? (
      profileContent
    ) : (
      <div>{earningsBlockFor(false)}</div>
    );

  const importModal = hasNovels ? (
    <>
      {importOpen && (novels?.length ?? 0) > 1 && (
        <div className="fixed inset-x-0 top-3 z-[90] mx-auto w-fit max-w-[92vw] rounded-lg bg-white px-4 py-2 shadow-card ring-1 ring-ink/10 dark:bg-graphite-surface dark:ring-white/15">
          <label className="aks-h3 flex items-center gap-2">
            {s2("importInto", "Impor ke novel", "Import into novel")}
            <select
              value={importSlug}
              onChange={(e) => setImportSlug(e.target.value)}
              className={`${filterSelectClass} !mt-0 !w-auto max-w-[220px] truncate text-sm`}
            >
              {(novels ?? []).map((novel) => (
                <option key={novel.id} value={novel.slug}>
                  {novel.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <ImportManuscriptModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onConfirmImport={handleImport}
        novelTitle={importNovel?.title}
        busy={importBusy}
      />
    </>
  ) : null;

  if (isWriterStudio) {
    return (
      <>
        <StudioShell
          title={pageTitle}
          subtitle={pageSubtitle}
          primaryAction={
            continueTarget
              ? {
                  label: `${t.hubContinueWriting}: ${continueTarget.novel.title}`,
                  href: `/studio/write/${continueTarget.novel.slug}/${continueTarget.chapter}`,
                }
              : {
                  label: t.studioWriteNew,
                  href: "/studio/novels/new",
                }
          }
          secondaryAction={
            continueTarget
              ? {
                  label: t.studioWriteNew,
                  href: "/studio/novels/new",
                }
              : {
                  label: t.studioManageNovelsTitle,
                  href: "/studio/novels",
                }
          }
          tertiaryAction={
            continueTarget
              ? {
                  label: t.studioManageNovelsTitle,
                  href: "/studio/novels",
                }
              : undefined
          }
          activeSection={section}
          onSelectSection={(next) => selectSection(next)}
          sectionBadges={{ queue: unreadComments }}
        >
          {writerSectionContent}
        </StudioShell>
        {importModal}
      </>
    );
  }

  // Hub: cards + earnings chart only, no sidebar, no subtitle,
  // no writer actions (Maulana, 2026-12-17).
  return (
    <div className={studioPageClass}>
      <StudioHeader title={pageTitle} />
      <div className="mt-6">
        {novels === null ? <LoadingCards /> : summaryContent}
      </div>
    </div>
  );
}
