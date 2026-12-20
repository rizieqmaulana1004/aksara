"use client";

// Studio hub (/studio, studio.<domain>/ ) + Writer studio
// (/studio/writer, studio.<domain>/writer). The hub is the
// creator gateway (Rizieq, 2026-12-19 rombak total): greeting +
// balance/month earnings + primary action, role doors (active
// first), attention blocks that only render with real content
// (contracts, incoming applications, fanfic offers, scheduled
// releases), and the universal earnings chart. Writer-specific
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
  fetchMyFanficOffers,
  fetchMyNovels,
  fetchScheduledChapters,
  fetchStudioChapters,
  type EarningsBreakdown,
  type EarningsRange,
  type EarningsSeries,
  type FanficOffer,
  type NovelDocument,
  type ScheduledChapter,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import { fetchJobs, fetchMyContracts, type Contract, type Job } from "@/lib/marketplace";
import { useStudioHost } from "@/components/useStudioHost";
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
import { WriterStudio } from "./WriterStudio";
import {
  legacyFanshubChatUrl,
  resolveWriterLocation,
  writerLocationUrl,
  type WriterLocation,
} from "@/lib/writerStudio";
import { hubLegacyRedirect, type StudioRole } from "@/lib/studioShell";
import {
  LoadingCards,
  StudioHeader,
  formatDate,
  kindLabel,
  primaryButtonClass,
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
function HubRoleIcon({
  section,
  className = "h-12 w-12 shrink-0 sm:h-16 sm:w-16 lg:h-11 lg:w-11 xl:h-14 xl:w-14",
}: {
  section: StudioRole | "marketplace";
  className?: string;
}) {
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
      className={className}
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
      (comment.novelId || comment.novelSlug) && comment.chapterNumber !== null
        ? `/novel/${encodeURIComponent(comment.novelId || comment.novelSlug)}/chapter/${comment.chapterNumber}?comment=${encodeURIComponent(comment.id)}${comment.paragraphIndex !== null ? `&paragraph=${comment.paragraphIndex}` : ""}#comment-${encodeURIComponent(comment.id)}`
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

/** Writer tab/part from the URL; legacy ?section=/?view= links
 *  map onto Beranda|Karya|Statistik (Maulana, 2026-12-17). */
function writerLocationFromUrl(): WriterLocation {
  const query = new URLSearchParams(window.location.search);
  return resolveWriterLocation(
    query.get("tab"),
    query.get("part"),
    query.get("section"),
    query.get("view"),
  );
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
  const { user, loading: authLoading, balance, setBalance } = useAuth();
  const { href: creatorHrefForHost } = useStudioHost();
  const router = useRouter();
  const [writerLoc, setWriterLoc] = useState<WriterLocation>({
    tab: "home",
    part: null,
  });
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
  // Creator-gateway attention data (hub only): incoming job
  // applications, fanfic offers, scheduled releases, and this
  // calendar month's earnings. Each block renders only when it
  // has real content; failures hide the block, never fake it.
  const [incomingJobs, setIncomingJobs] = useState<Job[]>([]);
  const [fanficOffers, setFanficOffers] = useState<FanficOffer[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledChapter[]>([]);
  const [monthEarnings, setMonthEarnings] = useState<number | null>(null);
  const [openJobsCount, setOpenJobsCount] = useState<number | null>(null);
  const [showOtherRoles, setShowOtherRoles] = useState(false);
  const navigateWriter = useCallback((loc: WriterLocation) => {
    setWriterLoc(loc);
    window.history.pushState(null, "", writerLocationUrl(loc));
    if (!loc.part) window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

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
      const fanshubUrl = legacyFanshubChatUrl(
        query.get("part"),
        query.get("section"),
        query.get("view"),
      );
      if (fanshubUrl) {
        router.replace(fanshubUrl);
        return;
      }
      setWriterLoc(writerLocationFromUrl());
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

  useEffect(() => {
    if (!userId || isWriterStudio) return;
    let cancelled = false;
    fetchJobs()
      .then((jobs) => {
        if (!cancelled) {
          setIncomingJobs(
            jobs.filter((j) => j.writer.id === userId && j.bidCount > 0),
          );
          setOpenJobsCount(
            jobs.filter((j) => j.writer.id !== userId).length,
          );
        }
      })
      .catch(() => undefined);
    fetchMyFanficOffers()
      .then((offers) => {
        if (!cancelled) {
          setFanficOffers(
            offers.filter(
              (o) =>
                o.direction === "incoming" &&
                (o.status === "pending" || o.status === "countered"),
            ),
          );
        }
      })
      .catch(() => undefined);
    fetchScheduledChapters(3)
      .then((rows) => {
        if (!cancelled) setScheduled(rows);
      })
      .catch(() => undefined);
    fetchEarningsSeries(30)
      .then((value) => {
        if (cancelled) return;
        // Calendar month in Asia/Jakarta, matching series dates.
        const key = `${new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
        }).format(new Date())}-`;
        setMonthEarnings(
          value.points
            .filter((point) => point.date.startsWith(key))
            .reduce((sum, point) => sum + point.coins, 0),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, isWriterStudio, reloadKey]);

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
  if (authLoading) {
    return (
      <div className={studioPageClass}>
        <StudioHeader title={pageTitle} />
        <LoadingCards />
      </div>
    );
  }

  if (!user || needsLogin) {
    return (
      <div className={studioPageClass}>
        <StudioHeader title={pageTitle} subtitle={t.studioLoginBody} />
        <LoginPrompt next={isWriterStudio ? "/studio/writer" : "/studio"} title={t.gateStudioTitle} description={t.gateStudioBody} />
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
  // Range + category are dropdowns, not chip rows (Maulana,
  // 2026-12-17: chips wrapped into a mess on phone).
  const earningsRangeToggle = (
    <select
      aria-label={t.hubEarningsRangeLabel}
      value={String(seriesRange)}
      onChange={(e) =>
        setSeriesRange(
          e.target.value === "all"
            ? "all"
            : (Number(e.target.value) as EarningsRange),
        )
      }
      className="aks-input ml-auto min-h-[44px] w-auto shrink-0 px-3 text-sm font-semibold"
    >
      {rangeOptions.map((option) => (
        <option key={String(option.value)} value={String(option.value)}>
          {option.label}
        </option>
      ))}
    </select>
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

  const visiblePoints =
    series && typeof seriesRange === "number" && series.granularity !== "month"
      ? series.points.slice(-seriesRange)
      : (series?.points ?? []);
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

          {/* Category filter dropdown. Total (default) stacks every
              category; picking one isolates that source. */}
          <div className="mt-4">
            <select
              aria-label={t.hubEarningsCategoryLabel}
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as EarningsCategoryFilter)
              }
              className="aks-input min-h-[44px] w-full px-3 text-sm font-semibold sm:w-72"
            >
              {(["total", ...EARNINGS_CATEGORIES] as EarningsCategoryFilter[]).map(
                (cat) => {
                  const value =
                    cat === "total" ? series.total : series.categoryTotals[cat];
                  return (
                    <option key={cat} value={cat}>
                      {`${categoryLabels[cat]} · ${formatCount(value, lang)} ${t.coins}`}
                    </option>
                  );
                },
              )}
            </select>
          </div>

          <div
            role="img"
            aria-label={`${t.hubEarningsChartTitle} (${categoryLabels[categoryFilter]}): ${rangeTotalLabel} ${formatCount(earningsRangeTotal(series, categoryFilter), lang)} ${t.coins}, ${t.hubEarningsToday} +${formatCount(earningsTodayValue(series, categoryFilter), lang)} ${t.coins}`}
            className={`mt-5 flex h-36 items-end border-b aks-divider ${
              visiblePoints.length > 60 ? "gap-[2px]" : "gap-[3px]"
            }`}
          >
            {visiblePoints.map((point) => {
              const max = Math.max(
                1,
                ...visiblePoints.map((p) =>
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
            {(visiblePoints.length > 1
              ? [visiblePoints[0], visiblePoints[visiblePoints.length - 1]]
              : visiblePoints.slice(0, 1)
            )
              .filter(Boolean)
              .map((point, i) => (
                <span key={`${point.date}-${i}`}>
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
          className="mt-14 scroll-mt-24 border-t aks-divider pt-8"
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
            const { API_URL, fetchSessionResponse } = await import("@/lib/api");
            const res = await fetchSessionResponse(
              `${API_URL}/api/v1/me/earnings/export.csv`,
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
                    ? "Penghasilan berasal dari bab berbayar yang dibuka pembaca dan dari kontrak Pekerjaan (terjemahan, penyuntingan, cover, pengisi suara). Biaya platform 30% dipotong dari setiap transaksi; sisanya dibagi sesuai kesepakatan. Dana kontrak ditahan (escrow) sampai pekerjaan diterima."
                    : "Earnings come from paid chapters readers unlock and from job contracts (translation, editing, covers, voice work). A 30% platform fee is deducted from each transaction; the rest is split as agreed. Contract funds are held in escrow until the work is accepted."}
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
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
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
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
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
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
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

  // Creator gateway A+B+C (Rizieq, 2026-12-20): greeting, month
  // earnings card + Tarik, continue writing, active role boxes
  // only + Peran lain + Pekerjaan (writer-only = 3 boxes),
  // attention blocks only with real content, earnings chart.
  // Desktop sidebar left; phone 2-column cards.
  const penName = user.penName?.trim() || user.displayName;
  const roleStat = (role: HubRole): string | null => {
    if (!role.active) return null;
    if (role.section === "writer") {
      return s2("hubWorksCount", "{count} karya", "{count} works", {
        count: formatCount(novels?.length ?? 0, lang),
      });
    }
    const queue =
      queues !== null && queues !== "error" ? queues[role.section] : null;
    if (queue && queue.open > 0) {
      return s2(
        "hubContractsRunning",
        "{count} kontrak jalan",
        "{count} running contracts",
        { count: formatCount(queue.open, lang) },
      );
    }
    return null;
  };
  const incomingBidCount = incomingJobs.reduce(
    (sum, job) => sum + job.bidCount,
    0,
  );
  const attentionBlocks: ReactNode[] = [];
  if (openContracts.length + openCover.length + openAudio.length > 0) {
    attentionBlocks.push(
      <section
        key="contracts"
        aria-label={t.hubDashContractsTitle}
        className="min-w-0"
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="aks-h2">{t.hubDashContractsTitle}</h2>
          <PendingLink
            href="/contracts"
            className="aks-link ml-auto text-sm font-semibold"
          >
            {t.hubDashViewAllContracts}
          </PendingLink>
        </div>
        <ul className="mt-3 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
          {openContracts.slice(0, 4).map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href={`/contracts/${contract.id}`}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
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
                <span
                  className={`shrink-0 text-sm font-semibold tabular-nums ${
                    (deadlineDays(contract.deadlineAt) ?? 1) < 0
                      ? "text-danger dark:text-danger-bright"
                      : "text-ink/70 dark:text-white/70"
                  }`}
                >
                  {deadlineLabel(contract.deadlineAt)}
                </span>
              </PendingLink>
            </li>
          ))}
          {openCover.slice(0, 2).map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href={creatorHrefForHost("/studio/illustrator")}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {contract.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {t.hubDashCoverContract}
                  </span>
                </span>
                <span className="aks-badge shrink-0">
                  {contractStatusLabel(contract.status)}
                </span>
              </PendingLink>
            </li>
          ))}
          {openAudio.slice(0, 2).map((project) => (
            <li key={project.id}>
              <PendingLink
                href={creatorHrefForHost("/studio/voice")}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {project.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {t.hubDashAudiobook}
                    {" · "}
                    {`${formatCount(project.deliveredChapters, lang)}/${formatCount(project.chaptersCount, lang)} ${t.chapters}`}
                  </span>
                </span>
                <span className="aks-badge shrink-0">
                  {contractStatusLabel(project.status)}
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </section>,
    );
  }
  if (incomingJobs.length > 0) {
    attentionBlocks.push(
      <section
        key="applications"
        aria-label={s2(
          "hubIncomingApplications",
          "Lamaran masuk",
          "Incoming applications",
        )}
        className="min-w-0"
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="aks-h2">
            {s2("hubIncomingApplications", "Lamaran masuk", "Incoming applications")}
          </h2>
          <span className="aks-badge ml-auto tabular-nums">
            {formatCount(incomingBidCount, lang)}
          </span>
        </div>
        <ul className="mt-3 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
          {incomingJobs.slice(0, 4).map((job) => (
            <li key={job.id}>
              <PendingLink
                href={creatorHrefForHost(`/marketplace/jobs/${job.id}`)}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {job.novel.title}
                  </span>
                  <span className="aks-meta block truncate">
                    {job.type === "editor" ? t.mpTypeEditor : t.mpTranslator}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-ink/70 dark:text-white/70">
                  {s2(
                    "hubApplicationsCount",
                    "{count} lamaran",
                    "{count} applications",
                    { count: formatCount(job.bidCount, lang) },
                  )}
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </section>,
    );
  }
  if (fanficOffers.length > 0) {
    attentionBlocks.push(
      <section
        key="fanfic"
        aria-label={s2("hubFanficOffers", "Tawaran fanfic", "Fanfic offers")}
        className="min-w-0"
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="aks-h2">
            {s2("hubFanficOffers", "Tawaran fanfic", "Fanfic offers")}
          </h2>
          <span className="aks-badge ml-auto tabular-nums">
            {formatCount(fanficOffers.length, lang)}
          </span>
        </div>
        <ul className="mt-3 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
          {fanficOffers.slice(0, 4).map((offer) => (
            <li key={offer.id}>
              <PendingLink
                href={creatorHrefForHost("/studio/writer?tab=works&part=fanfic")}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {offer.fanficTitle}
                  </span>
                  <span className="aks-meta block truncate">
                    {offer.fanficAuthorName}
                    {" · "}
                    {offer.originalTitle}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-ink/70 dark:text-white/70">
                  {`${offer.proposedAuthorSharePercent}%`}
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </section>,
    );
  }
  if (scheduled.length > 0) {
    attentionBlocks.push(
      <section
        key="scheduled"
        aria-label={s2(
          "hubScheduledSoon",
          "Jadwal rilis terdekat",
          "Upcoming releases",
        )}
        className="min-w-0"
      >
        <h2 className="aks-h2">
          {s2("hubScheduledSoon", "Jadwal rilis terdekat", "Upcoming releases")}
        </h2>
        <ul className="mt-3 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
          {scheduled.slice(0, 3).map((row) => (
            <li key={row.chapterId}>
              <PendingLink
                href={creatorHrefForHost("/studio/writer?tab=works")}
                className="flex min-h-[52px] items-center gap-x-3 px-1 py-2.5 transition hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink/90 dark:text-white/90">
                    {row.novelTitle}
                  </span>
                  <span className="aks-meta block truncate">
                    {formatChapterTitle(row.chapterLabel, row.number, row.title)}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-ink/70 dark:text-white/70">
                  {new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
                    timeZone: "Asia/Jakarta",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(row.scheduledAt))}
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </section>,
    );
  }

  const activeRoles = hubRoles.filter((role) => role.active);
  const inactiveRoles = hubRoles.filter((role) => !role.active);
  const sidebarLinkClass =
    "flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-ink/75 transition hover:bg-ice-soft/50 hover:text-ink dark:text-white/75 dark:hover:bg-white/[0.05] dark:hover:text-white";
  const summaryContent = (
    <div className="lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:items-start lg:gap-12">
      {/* Desktop sidebar (C): roles + menu; HP uses the cards. */}
      <aside className="sticky top-28 mt-10 hidden lg:block">
        <nav aria-label={t.navStudio} className="aks-card p-2">
          <span
            aria-current="page"
            className="flex min-h-[44px] items-center gap-3 rounded-xl bg-ice-soft px-3 py-2 text-sm font-bold text-ice-deep dark:bg-white/[0.07] dark:text-ice-bright"
          >
            {t.navStudio}
          </span>
          {activeRoles.map((role) => (
            <PendingLink
              key={role.section}
              href={creatorHrefForHost(role.studioHref)}
              className={sidebarLinkClass}
            >
              <HubRoleIcon section={role.section} className="h-5 w-5 shrink-0" />
              {role.title}
            </PendingLink>
          ))}
          <PendingLink href={creatorHrefForHost("/jobs")} className={sidebarLinkClass}>
            <HubRoleIcon section="marketplace" className="h-5 w-5 shrink-0" />
            {t.navMarketplace}
          </PendingLink>
          <PendingLink href="/contracts" className={sidebarLinkClass}>
            {t.hubDashContractsTitle}
          </PendingLink>
          <button
            type="button"
            onClick={scrollToEarnings}
            className={`${sidebarLinkClass} w-full text-left`}
          >
            {t.studioEarningsTitle}
          </button>
          <PendingLink href="/coins?section=payout" className={sidebarLinkClass}>
            {s2("hubWithdraw", "Tarik", "Withdraw")}
          </PendingLink>
        </nav>
      </aside>

      <div className="min-w-0">
        {/* A: greeting */}
        <header className="mt-6 sm:mt-8 lg:mt-10">
          <h1 className="aks-page-title break-words">
            {s2("hubGreeting", "Halo, {name}", "Hi, {name}", { name: penName })}
          </h1>
          <p className="aks-meta mt-2">
            {s2(
              "hubGreetingSub",
              "Mau lanjut berkarya apa hari ini?",
              "What would you like to work on today?",
            )}
          </p>
        </header>

        <div className="mt-8 grid items-stretch gap-4 sm:gap-5 xl:grid-cols-2">
          {/* A: month earnings card, flat navy + ice accent */}
          <section
            aria-label={s2("hubEarningsThisMonth", "Penghasilan bulan ini", "Earnings this month")}
            className="relative overflow-hidden rounded-[20px] bg-[#1b425f] p-5 text-white sm:p-6"
          >
            <span
              aria-hidden="true"
              className="absolute -right-10 -top-14 h-44 w-44 rounded-full bg-ice/25 blur-2xl"
            />
            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ice-bright">
                  {s2("hubEarningsThisMonth", "Penghasilan bulan ini", "Earnings this month")}
                </p>
                <p className="mt-1 text-[32px] font-extrabold leading-none tabular-nums">
                  {monthEarnings === null
                    ? "…"
                    : formatCount(monthEarnings, lang)}
                  <span className="ml-2 text-base font-semibold text-white/75">
                    {t.coins}
                  </span>
                </p>
                <p className="mt-2.5 text-[13px] text-white/75">
                  {t.yourBalance}{" "}
                  <b className="text-white">
                    {balance === null
                      ? "…"
                      : `${formatCount(balance, lang)} ${t.coins}`}
                  </b>
                </p>
              </div>
              <PendingLink
                href="/coins?section=payout"
                className="shrink-0 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-[#12314a] transition hover:bg-ice-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {s2("hubWithdraw", "Tarik", "Withdraw")}
              </PendingLink>
            </div>
          </section>

          {/* B: continue writing, only when there is a work */}
          {continueTarget ? (
            <section
              aria-label={t.wr2Continue}
              className="aks-card flex items-center gap-3.5 p-4 sm:p-5"
            >
              {continueTarget.novel.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={continueTarget.novel.coverUrl}
                  alt=""
                  className="aspect-[2/3] w-[52px] shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex aspect-[2/3] w-[52px] shrink-0 items-center justify-center rounded-lg bg-ice-soft text-lg font-extrabold text-ice-deep dark:bg-white/[0.07] dark:text-ice-bright"
                >
                  {continueTarget.novel.title.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-ice-deep dark:text-ice-bright">
                  {s2("hubContinueLabel", "Lanjutkan Menulis", "Continue Writing")}
                </p>
                <p className="aks-h3 mt-0.5 truncate">{continueTarget.novel.title}</p>
                <p className="aks-meta mt-0.5 truncate">
                  {continueTarget.chapter !== "new"
                    ? `${continueTarget.novel.latestChapterLabel || s2("hubChapterWord", "Bab", "Chapter")} ${continueTarget.chapter}`
                    : s2("hubNewChapter", "Bab baru", "New chapter")}
                  {continueTarget.novel.draftChapters > 0 &&
                    ` · ${s2("hubDraftCount", "{count} draf", "{count} drafts", {
                      count: formatCount(continueTarget.novel.draftChapters, lang),
                    })}`}
                </p>
              </div>
              <PendingLink
                href={creatorHrefForHost(
                  `/studio/write/${continueTarget.novel.slug}/${continueTarget.chapter}`,
                )}
                className="aks-btn-primary min-h-[44px] shrink-0 px-5"
              >
                {s2("hubContinueShort", "Lanjut", "Continue")}
              </PendingLink>
            </section>
          ) : (
            <section
              aria-label={t.wr2Create}
              className="aks-card flex items-center gap-3.5 p-4 sm:p-5"
            >
              <div className="min-w-0 flex-1">
                <p className="aks-h3">
                  {s2("hubFirstWork", "Mulai karya pertamamu", "Start your first work")}
                </p>
                <p className="aks-meta mt-0.5">
                  {s2(
                    "hubFirstWorkSub",
                    "Tulis novel pertamamu di Studio Penulis.",
                    "Write your first novel in Writer Studio.",
                  )}
                </p>
              </div>
              <PendingLink
                href={creatorHrefForHost("/studio/novels/new")}
                className="aks-btn-primary min-h-[44px] shrink-0 px-5"
              >
                {t.wr2Create}
              </PendingLink>
            </section>
          )}
        </div>

        {/* A: active role boxes only + Peran lain + Pekerjaan.
            Writer-only = exactly 3 boxes. */}
        <section aria-label={t.studioRolesTitle} className="mt-12">
          <h2 className="aks-h2">{t.studioRolesTitle}</h2>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
            {activeRoles.map((role) => {
              const queue =
                role.section !== "writer" &&
                queues !== null &&
                queues !== "error"
                  ? queues[role.section]
                  : null;
              const stat =
                role.section === "writer"
                  ? `${s2("hubWorksCount", "{count} karya", "{count} works", {
                      count: formatCount(novels?.length ?? 0, lang),
                    })} · ${s2("hubChaptersPublished", "{count} bab terbit", "{count} published chapters", {
                      count: formatCount(chaptersPublished, lang),
                    })}`
                  : roleStat(role);
              return (
                <li key={role.section} className="min-w-0">
                  <PendingLink
                    href={creatorHrefForHost(role.studioHref)}
                    aria-label={role.openLabel}
                    className="aks-card relative flex aspect-[16/10] min-w-0 flex-col items-center justify-center gap-2 border-2 border-ice-calm px-4 py-4 text-center transition hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:border-ice dark:hover:bg-white/[0.04]"
                  >
                    {queue && queue.open > 0 && (
                      <span className="aks-badge absolute right-2.5 top-2.5 tabular-nums">
                        {formatCount(queue.open, lang)}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-ice-deep dark:text-ice-bright">
                      <HubRoleIcon
                        section={role.section}
                        className="h-8 w-8 shrink-0"
                      />
                    </span>
                    <span className="w-full min-w-0">
                      <span className="aks-h3 block truncate leading-tight">
                        {role.title}
                      </span>
                      {stat && (
                        <span className="aks-meta mt-1 block truncate">{stat}</span>
                      )}
                    </span>
                  </PendingLink>
                </li>
              );
            })}
            {inactiveRoles.length > 0 && (
              <li className="min-w-0">
                <button
                  type="button"
                  aria-expanded={showOtherRoles}
                  onClick={() => setShowOtherRoles((v) => !v)}
                  className="flex aspect-[16/10] w-full min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-ink/25 px-4 py-4 text-center text-ink/60 transition hover:border-ice-calm hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:border-white/25 dark:text-white/60 dark:hover:text-white"
                >
                  <span aria-hidden="true" className="text-[28px] font-light leading-none">
                    +
                  </span>
                  <span className="w-full min-w-0">
                    <span className="aks-h3 block truncate leading-tight">
                      {s2("hubOtherRoles", "Peran lain", "Other roles")}
                    </span>
                    <span className="aks-meta mt-1 block truncate">
                      {inactiveRoles.map((role) => role.title).join(", ")}
                    </span>
                  </span>
                </button>
              </li>
            )}
            <li className="min-w-0">
              <PendingLink
                href={creatorHrefForHost("/jobs")}
                aria-label={t.navMarketplace}
                className="aks-card relative flex aspect-[16/10] min-w-0 flex-col items-center justify-center gap-2 px-4 py-4 text-center transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]"
              >
                {incomingBidCount > 0 && (
                  <span className="aks-badge absolute right-2.5 top-2.5 tabular-nums">
                    {formatCount(incomingBidCount, lang)}
                  </span>
                )}
                <span aria-hidden="true" className="text-ice-deep dark:text-ice-bright">
                  <HubRoleIcon section="marketplace" className="h-8 w-8 shrink-0" />
                </span>
                <span className="w-full min-w-0">
                  <span className="aks-h3 block truncate leading-tight">
                    {t.navMarketplace}
                  </span>
                  <span className="aks-meta mt-1 block truncate">
                    {incomingBidCount > 0
                      ? s2("hubApplicationsCount", "{count} lamaran", "{count} applications", {
                          count: formatCount(incomingBidCount, lang),
                        })
                      : openJobsCount !== null
                        ? s2("hubOpenJobs", "{count} lowongan terbuka", "{count} open jobs", {
                            count: formatCount(openJobsCount, lang),
                          })
                        : s2("hubJobsSub", "Lowongan kreator", "Creator jobs")}
                  </span>
                </span>
              </PendingLink>
            </li>
          </ul>

          {showOtherRoles && inactiveRoles.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {inactiveRoles.map((role) => (
                <li key={role.section} className="min-w-0">
                  <PendingLink
                    href={creatorHrefForHost(role.studioHref)}
                    aria-label={role.openLabel}
                    className="aks-card flex min-h-[56px] items-center gap-3 px-4 py-3 transition hover:border-ice-calm/70 hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]"
                  >
                    <span aria-hidden="true" className="text-ink/45 dark:text-white/45">
                      <HubRoleIcon section={role.section} className="h-6 w-6 shrink-0" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{role.title}</span>
                      <span className="aks-meta block truncate">{role.activateHint}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-ink/40 dark:text-white/40">
                      ›
                    </span>
                  </PendingLink>
                </li>
              ))}
            </ul>
          )}
        </section>

        {attentionBlocks.length > 0 && (
          <div className="mt-14 grid items-start gap-x-12 gap-y-12 xl:grid-cols-2">
            {attentionBlocks}
          </div>
        )}

        {earningsBlockFor(true)}
      </div>
    </div>
  );

  const commentsContent = (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title">
            {s2("quickComments", "Komentar Pembaca", "Reader Comments")}
          </h2>
        </div>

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
              if ((full?.novelId || full?.novelSlug) && full.chapterNumber !== null) {
                router.push(
                  comment.href ??
                    `/novel/${full.novelId || full.novelSlug}/chapter/${full.chapterNumber}`,
                );
              }
            }}
          />
        )}
      </div>
    </div>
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
        {novels === null ? (
          <div className={studioPageClass}>
            <LoadingCards />
          </div>
        ) : (
          <WriterStudio
            title={pageTitle}
            novels={novels}
            continueHref={
              continueTarget
                ? `/studio/write/${continueTarget.novel.slug}/${continueTarget.chapter}`
                : null
            }
            location={writerLoc}
            onNavigate={navigateWriter}
            onNovelsChanged={() => setReloadKey((k) => k + 1)}
            onImport={() => setImportOpen(true)}
            blocks={{
              performance: novelPerfBlock ?? (
                <p className="aks-empty mt-8">
                  <span className="aks-empty-title">{t.hubDashNoNovels}</span>
                </p>
              ),
            }}
          />
        )}
        {importModal}
      </>
    );
  }

  // Hub: creator gateway (greeting, role doors, attention,
  // earnings chart) — Rizieq, 2026-12-19.
  return (
    <div className={studioPageClass}>
      {novels === null ? (
        <>
          <StudioHeader title={pageTitle} />
          <div className="mt-6">
            <LoadingCards />
          </div>
        </>
      ) : (
        summaryContent
      )}
    </div>
  );
}
