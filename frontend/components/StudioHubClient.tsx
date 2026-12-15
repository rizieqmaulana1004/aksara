"use client";

// Studio hub (/studio): the landing for EVERY signed-in account —
// writer, editor, translator, illustrator, voice over, and pure
// readers alike. It never redirects into the editor or the
// create-novel form; those open only from explicit actions
// ("Lanjutkan menulis", "Buat Novel"). Layout is a side panel:
// section navigation pinned left, one section at a time on the
// right (horizontal scroll bar on mobile). The active section
// lives in the URL (?section=writer|editor|...) so refresh and
// the back button land where the user left off. Legacy
// ?view=dashboard|earnings|comments links still resolve.
// Roles are automatic from activity — sections show what is
// active and, for the rest, the first action that activates it.

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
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
  type EarningsSeries,
  type NovelDocument,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import { fetchMyContracts, type Contract } from "@/lib/marketplace";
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
import {
  StudioQueueSummary,
  useHub2Text,
} from "./StudioQueue";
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
import { PayoutPanel } from "./PayoutPanel";
import {
  LoadingCards,
  StudioHeader,
  formatDate,
  kindLabel,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
} from "./StudioUi";

type HubSection =
  | "summary"
  | "writer"
  | "editor"
  | "translator"
  | "illustrator"
  | "voice";

const HUB_SECTIONS: HubSection[] = [
  "summary",
  "writer",
  "editor",
  "translator",
  "illustrator",
  "voice",
];

/* Flat stroke icons per section (same style as AppShell NavIcon).
   The collapsed panel used to show label initials, which collided
   (Penulis/Penerjemah all "P") and meant nothing. */
const SECTION_ICONS: Record<HubSection, ReactNode> = {
  // Ringkasan: dashboard grid
  summary: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </>
  ),
  // Penulis: pen (same path as AppShell studio icon)
  writer: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />,
  // Editor: document with check
  editor: (
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 15l2 2 4-4" />
  ),
  // Penerjemah: globe
  translator: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z" />
    </>
  ),
  // Ilustrator: image/palette frame
  illustrator: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m4 18 5-5 3 3 4-4 4 4" />
    </>
  ),
  // Voice Over: microphone
  voice: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
};

interface HubRole {
  section: Exclude<HubSection, "summary">;
  title: string;
  description: string;
  activateHint: string;
  active: boolean;
  studioHref: string;
  openLabel: string;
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

/** Section (+ comments inbox) from the URL. Legacy ?view= links
 *  map onto their section so old bookmarks keep working. */
function sectionFromUrl(): {
  section: HubSection;
  comments: boolean;
  earnings: boolean;
} {
  const query = new URLSearchParams(window.location.search);
  const section = query.get("section");
  // Penghasilan merged into the Ringkasan dashboard (Maulana,
  // 2026-12-15): old ?section=earnings / ?view=earnings links land
  // on the summary, scrolled to the earnings block.
  if (section === "earnings" || query.get("view") === "earnings") {
    return { section: "summary", comments: false, earnings: true };
  }
  if (section && HUB_SECTIONS.includes(section as HubSection)) {
    return {
      section: section as HubSection,
      comments: query.get("view") === "comments",
      earnings: false,
    };
  }
  switch (query.get("view")) {
    case "comments":
      return { section: "writer", comments: true, earnings: false };
    case "dashboard":
      return { section: "writer", comments: false, earnings: false };
    default:
      return { section: "summary", comments: false, earnings: false };
  }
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

export function StudioHubClient() {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const h2 = useHub2Text();
  const { user, loading: authLoading, setBalance } = useAuth();
  const router = useRouter();
  const [section, setSection] = useState<HubSection>("summary");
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
  // Earnings chart on the summary dashboard (14/30-day daily
  // creator earnings from the ledger).
  const [seriesRange, setSeriesRange] = useState<14 | 30>(30);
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
  const navButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Side panel (Maulana, 2026-12-15): collapsible on desktop
  // (persisted), a drawer behind a toggle button on phones so the
  // content is never squeezed.
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Phone drawer a11y (Batch D): the aside is always mounted (it is
  // the desktop side panel), so on phones a closed drawer must be
  // inert + visibility:hidden — otherwise its buttons stay in the
  // tab order off-screen. Track the breakpoint to know when the
  // aside is a drawer at all; desktop is never inert.
  const [isPhone, setIsPhone] = useState(false);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const apply = () => setIsPhone(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  const closeMobileNav = useCallback((returnFocus = true) => {
    setMobileNavOpen(false);
    if (returnFocus) mobileToggleRef.current?.focus();
  }, []);
  useEffect(() => {
    try {
      setPanelCollapsed(
        localStorage.getItem("novelovia:studioPanelCollapsed") === "1",
      );
    } catch {
      // Expanded default stays.
    }
  }, []);
  const togglePanel = useCallback(() => {
    setPanelCollapsed((prev) => {
      try {
        localStorage.setItem(
          "novelovia:studioPanelCollapsed",
          prev ? "0" : "1",
        );
      } catch {
        // Preference just will not persist.
      }
      return !prev;
    });
  }, []);
  // Drawer open (phones): focus the close button, trap Tab inside
  // the drawer, Esc closes and returns focus to the toggle.
  useEffect(() => {
    if (!mobileNavOpen) return;
    mobileCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMobileNav();
        return;
      }
      if (event.key !== "Tab" || !asideRef.current) return;
      const focusables = asideRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      // The desktop collapse button is display:none on phones.
      const visible = [...focusables].filter(
        (el) => el.offsetParent !== null,
      );
      if (visible.length === 0) return;
      const first = visible[0];
      const last = visible[visible.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNavOpen, closeMobileNav]);

  const selectSection = useCallback(
    (next: HubSection, comments = false) => {
      setSection(next);
      setCommentsOpen(comments);
      setMobileNavOpen(false);
      if (window.innerWidth < 1024) mobileToggleRef.current?.focus();
      window.history.pushState(
        null,
        "",
        `/studio?section=${next}${comments ? "&view=comments" : ""}`,
      );
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [],
  );

  // Initial section from the URL + back/forward support.
  useEffect(() => {
    const apply = () => {
      const { section: next, comments, earnings: toEarnings } =
        sectionFromUrl();
      setSection(next);
      setCommentsOpen(comments);
      if (toEarnings) {
        // Wait for the summary (and its earnings block) to mount.
        window.setTimeout(() => scrollToEarnings(), 350);
      }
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
  }, [scrollToEarnings]);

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
    if (userId) void loadEarnings();
  }, [userId, loadEarnings]);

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

  // Earnings buttons elsewhere in the hub now jump to the summary
  // dashboard's earnings block instead of a separate section.
  const goToEarnings = useCallback(() => {
    setSection("summary");
    setCommentsOpen(false);
    setMobileNavOpen(false);
    window.history.pushState(null, "", "/studio?section=summary");
    window.setTimeout(() => scrollToEarnings(), 60);
  }, [scrollToEarnings]);

  const loadDashboard = useCallback(async () => {
    // Stats + inbox are best-effort and independent of the novel
    // list: fire them NOW, in parallel, instead of after the
    // novels -> chapters/documents chain.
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
    try {
      const mine = await fetchMyNovels();
      setNovels(mine);
      const recent = [...mine].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      );
      if (recent.length > 0) {
        setImportSlug((prev) => prev || recent[0].slug);
      }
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
  }, [reloadKey]);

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

  if (authLoading) {
    return (
      <div className="pb-4">
        <StudioHeader title={t.studioTitle} subtitle={t.studioSubtitle} />
        <LoadingCards />
      </div>
    );
  }

  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        <StudioHeader title={t.studioTitle} subtitle={t.studioLoginBody} />
        <LoginPrompt next="/studio" />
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
      studioHref: "/studio/novels",
      openLabel: t.studioOpenWriter,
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
  const isPureReader =
    novels !== null && !hubRoles.some((role) => role.active);
  const activeRole = hubRoles.find((role) => role.section === section);

  const navItems: { section: HubSection; label: string; active?: boolean }[] = [
    { section: "summary", label: t.hubSummary },
    ...hubRoles.map((role) => ({
      section: role.section as HubSection,
      label: role.title,
      active: role.active,
    })),
  ];

  function onNavKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next =
      (index + delta + navItems.length) % navItems.length;
    navButtonRefs.current[next]?.focus();
  }

  const byRole = earnings
    ? [
        { label: t.studioRoleWriter, value: earnings.byRole.writer },
        { label: t.mpTranslator, value: earnings.byRole.translator },
        { label: t.mpTypeEditor, value: earnings.byRole.editor },
        { label: t.studioRoleVoice, value: earnings.byRole.voiceOver },
        { label: t.studioRoleIllustrator, value: earnings.byRole.illustrator },
        { label: t.fanficOriginalAuthor, value: earnings.byRole.originalAuthor },
        { label: t.studioRoleOther, value: earnings.byRole.other },
      ]
    : [];

  const roleStatusLine = (role: HubRole) => (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink/70 dark:text-white/70">
      <span
        className={
          role.active
            ? "font-semibold text-ice-deep dark:text-ice-bright"
            : "font-semibold text-ink/50 dark:text-white/50"
        }
      >
        {role.active ? t.studioActive : t.studioInactive}
      </span>
      <span aria-hidden="true">{" · "}</span>
      <span className="min-w-0">
        {role.active ? role.description : role.activateHint}
      </span>
    </p>
  );

  // Penghasilan lives on the Ringkasan dashboard now (Maulana,
  // 2026-12-15): daily earnings chart on top, then balance /
  // totals / by-role / recent entries / CSV export — everything
  // the old separate section had.
  const earningsBlock = (
    <section
      ref={earningsBlockRef}
      id="studio-earnings"
      aria-label={t.studioEarningsTitle}
      className="mt-10 scroll-mt-24 border-t aks-divider pt-6"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="aks-section-title">
          {t.studioEarningsTitle}
        </h2>
        <span className="aks-stat-label">
          {t.hubEarningsChartTitle}
        </span>
        <div
          role="group"
          aria-label={t.hubEarningsRangeLabel}
          className="ml-auto flex overflow-hidden rounded-lg border border-ink/15 dark:border-white/15"
        >
          {([14, 30] as const).map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={seriesRange === range}
              onClick={() => setSeriesRange(range)}
              className={`min-h-[44px] px-3.5 text-sm font-semibold transition ${
                seriesRange === range
                  ? "bg-ice-calm text-white"
                  : "text-ink/70 hover:bg-ink/[0.03] hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              }`}
            >
              {range === 14 ? t.hubEarningsRange14 : t.hubEarningsRange30}
            </button>
          ))}
        </div>
      </div>

      {seriesError ? (
        <div className="mt-4">
          <ErrorBox
            message={t.hubEarningsChartError}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </div>
      ) : series === null ? (
        <div
          aria-hidden="true"
          className="mt-5 h-36 animate-pulse rounded-lg bg-ink/[0.03] dark:bg-white/5"
        />
      ) : (
        <>
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="aks-stat-label">
                {t.hubEarningsToday}
              </dt>
              <dd className="aks-stat-num mt-1">
                {`+${formatCount(series.today, lang)} `}
                <span className="aks-meta font-semibold">
                  {t.coins}
                </span>
              </dd>
            </div>
            <div>
              <dt className="aks-stat-label">
                {t.hubEarningsRangeTotal.replace(
                  "{days}",
                  String(seriesRange),
                )}
              </dt>
              <dd className="aks-stat-num mt-1">
                {`${formatCount(series.total, lang)} `}
                <span className="aks-meta font-semibold">
                  {t.coins}
                </span>
              </dd>
            </div>
          </dl>

          <div
            role="img"
            aria-label={`${t.hubEarningsChartTitle}: ${t.hubEarningsRangeTotal.replace("{days}", String(seriesRange))} ${formatCount(series.total, lang)} ${t.coins}, ${t.hubEarningsToday} +${formatCount(series.today, lang)} ${t.coins}`}
            className="mt-5 flex h-36 items-end gap-[3px] border-b aks-divider"
          >
            {series.points.map((point, index) => {
              const max = Math.max(1, ...series.points.map((p) => p.coins));
              const isToday = index === series.points.length - 1;
              const label = t.hubEarningsDayCoins
                .replace(
                  "{date}",
                  new Date(`${point.date}T00:00:00`).toLocaleDateString(
                    lang === "id" ? "id-ID" : "en-US",
                    { day: "numeric", month: "short" },
                  ),
                )
                .replace("{coins}", formatCount(point.coins, lang));
              return (
                <div
                  key={point.date}
                  title={label}
                  className={`min-w-0 flex-1 rounded-t-[3px] ${
                    point.coins === 0
                      ? "bg-ink/10 dark:bg-white/10"
                      : isToday
                        ? "bg-ice-calm"
                        : "bg-ice-deep/45 dark:bg-ice/50"
                  }`}
                  style={{
                    height:
                      point.coins === 0
                        ? "3px"
                        : `${Math.max(6, (point.coins / max) * 100)}%`,
                  }}
                />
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
                    { day: "numeric", month: "short" },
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
      <div className="mt-4">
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
        {earningsError ? (
          <div className="mt-4">
            <ErrorBox
              message={earningsError}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          </div>
        ) : earnings === null ? (
          <LoadingCards count={3} />
        ) : (
          <>
            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4 border-y aks-divider py-4">
              {[
                { label: t.yourBalance, value: earnings.balance },
                { label: t.ctTotalEarned, value: earnings.totalEarned },
                { label: t.ctTotalSpent, value: earnings.totalSpent },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="aks-stat-label">
                    {stat.label}
                  </dt>
                  <dd className="aks-stat-num mt-1">
                    {`${formatCount(stat.value, lang)} `}
                    <span className="aks-meta font-semibold">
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
                    ? "Koin masuk dari bab berbayar yang dibuka pembaca dan dari kontrak Marketplace (terjemahan, editor, cover, voice over). Fee platform 30% dipotong dari setiap transaksi; sisanya dibagi sesuai kesepakatan, dan dana kontrak ditahan (escrow) sampai pekerjaan diterima."
                    : "Coins come in from paid chapters readers unlock and from Marketplace contracts (translation, editing, covers, voice over). A 30% platform fee is taken from each transaction; the rest is split as agreed, and contract funds are held (escrow) until the work is accepted."}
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
                ? "Pendapatan kreator hanya menghitung koin dari karya & kontrak. Aktivitas di bawah mencakup semua koin (check-in, hadiah baca, buka bab), jadi totalnya memang berbeda."
                : "Creator earnings only count coins from your work and contracts. The activity below covers every coin (check-ins, reading rewards, unlocks), so the totals differ on purpose."}
            </p>
            <h3 className="aks-h3 mt-6">
              {t.ctRecentEntries}
            </h3>
            {earnings.entries.length === 0 ? (
              <div className="mt-3">
                <StudioEmptyState
                  compact
                  variant="bookshelf"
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
          </>
        )}
        <PayoutPanel />
      </div>
    </section>
  );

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
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 border-y aks-divider py-4 sm:grid-cols-4">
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
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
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
        <p className="aks-empty mt-4">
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
        <p className="aks-empty mt-4">
          <span className="aks-empty-title">{t.hubDashNoContracts}</span>
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-ink/10 border-y aks-divider dark:divide-white/[0.07]">
          {openContracts.map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href={`/contracts/${contract.id}`}
                className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-56">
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
              </PendingLink>
            </li>
          ))}
          {openCover.map((contract) => (
            <li key={contract.id}>
              <PendingLink
                href="/studio/illustrator"
                className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-56">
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
                <span className="aks-badge">{contractStatusLabel(contract.status)}</span>
                <span className="text-sm font-semibold text-ink/70 dark:text-white/70">
                  {t.hubDashNoDeadline}
                </span>
              </PendingLink>
            </li>
          ))}
          {openAudio.map((project) => (
            <li key={project.id}>
              <PendingLink
                href="/studio/voice"
                className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-56">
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
                <span className="aks-badge">{contractStatusLabel(project.status)}</span>
                <span className="text-sm font-semibold text-ink/70 dark:text-white/70">
                  {t.hubDashNoDeadline}
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const summaryContent = (
    <div>
      <h2 className="aks-section-title">
        {isPureReader
          ? t.hubCreatorPathTitle
          : t.studioGreeting.replace("{name}", user.displayName)}
      </h2>
      {isPureReader && (
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink/75 dark:text-white/75">
          {t.hubCreatorPathBody}
        </p>
      )}

      {continueTarget && (
        <p className="mt-5">
          <PendingLink
            href={`/studio/write/${continueTarget.novel.slug}/${continueTarget.chapter}`}
            className={primaryButtonClass}
          >
            {`${t.hubContinueWriting}: ${continueTarget.novel.title}`}
          </PendingLink>
        </p>
      )}

      {todayBlock}

      {activeSections.writer && (
        <div className="mt-8">
          <AuthorTodayQueue userId={user.id} />
        </div>
      )}

      <div className="grid gap-x-10 xl:grid-cols-2">
        <div className="min-w-0">{novelPerfBlock}</div>
        <div className="min-w-0">{contractsBlock}</div>
      </div>

      {earningsBlock}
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
        <button
          type="button"
          onClick={() => selectSection("writer")}
          className={secondaryButtonClass}
        >
          {s2("backToDashboard", "← Dashboard", "← Dashboard")}
        </button>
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

  const writerContent = commentsOpen ? (
    commentsContent
  ) : (
    <div>
      <StudioDashboard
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
        onOpenComments={() => selectSection("writer", true)}
      />

      {notice && (
        <p
          role="status"
          className="mt-4 border-l-[3px] border-ice-calm bg-ice-soft/60 px-4 py-3 text-sm font-semibold text-ice-deep dark:border-ice dark:bg-ice/10 dark:text-ice-bright"
        >
          {notice}
        </p>
      )}

      {/* Quick links: one tidy row, not scattered buttons */}
      {/* Duplicates Aksi Cepat + sidebar on mobile: desktop only. */}
      <nav
        aria-label={t.studioQuickTitle}
        className="mt-5 hidden flex-wrap gap-2 xl:flex"
      >
        <PendingLink href="/studio/novels/new" className={secondaryButtonClass}>
          {t.studioWriteNew}
        </PendingLink>
        <PendingLink href="/marketplace" className={secondaryButtonClass}>
          {t.studioViewMarketplace}
        </PendingLink>
        <PendingLink href="/contracts" className={secondaryButtonClass}>
          {t.studioMyContracts}
        </PendingLink>
        <button
          type="button"
          onClick={goToEarnings}
          className={secondaryButtonClass}
        >
          {t.studioEarningsTitle}
        </button>
      </nav>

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
                    "Belum ada bab terjadwal. Jadwalkan bab agar rilis tetap jalan saat kamu istirahat.",
                    "No scheduled chapters yet. Schedule chapters so releases keep going while you rest.",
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

      <div className="mt-8">
        <FanficOffersInbox />
      </div>
    </div>
  );

  // Editor / translator / illustrator / voice sections: status,
  // how to activate when inactive, and direct links into their
  // studio (profile editing lives there), Marketplace jobs, and
  // earnings. Editor/translator also get the manuscript checker
  // and termbase right here.
  const workerContent = (role: HubRole) => (
    <div>
      <h2 className="aks-section-title">
        {role.title}
      </h2>
      <div className="mt-2 max-w-2xl">{roleStatusLine(role)}</div>
      <div className="mt-5 flex flex-wrap gap-2">
        <PendingLink href={role.studioHref} className={primaryButtonClass}>
          {role.openLabel}
        </PendingLink>
        {(role.section === "editor" || role.section === "translator") && (
          <PendingLink
            href={`${role.studioHref}#worker-profile`}
            className={secondaryButtonClass}
          >
            {t.hubEditWorkerProfile}
          </PendingLink>
        )}
        <PendingLink href="/marketplace" className={secondaryButtonClass}>
          {t.hubFindJobs}
        </PendingLink>
        <button
          type="button"
          onClick={goToEarnings}
          className={secondaryButtonClass}
        >
          {t.hubEarningsLink}
        </button>
      </div>
      {role.active && role.section !== "writer" && (
        <StudioQueueSummary
          queue={
            queues === null || queues === "error"
              ? queues
              : queues[role.section]
          }
          studioHref={role.studioHref}
          openLabel={role.openLabel}
        />
      )}
      {(role.section === "editor" || role.section === "translator") && (
        <>
          <ManuscriptCheck />
          <TermbaseManager />
        </>
      )}
    </div>
  );

  return (
    <div className="pb-4">
      <StudioHeader
        title={t.studioTitle}
        subtitle={t.studioSubtitle}
        actions={
          <PendingLink href="/studio/novels/new" className={secondaryButtonClass}>
            {t.studioWriteNew}
          </PendingLink>
        }
      />

      {/* Phone: section navigation lives in the sidebar drawer
          (Maulana, 2026-12-15 — chips were tried and rejected);
          this bar shows the active section and opens it. */}
      <button
        ref={mobileToggleRef}
        type="button"
        aria-label={t.studioPanelOpen}
        aria-expanded={mobileNavOpen}
        aria-controls="studio-section-drawer"
        onClick={() => setMobileNavOpen(true)}
        className="mt-4 flex min-h-[48px] w-full items-center gap-3 rounded-lg border border-ink/15 px-4 text-left text-sm font-semibold transition hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:border-white/15 dark:hover:bg-white/10 lg:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="h-5 w-5 shrink-0"
        >
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span className="min-w-0 flex-1 truncate">
          {navItems.find((item) => item.section === section)?.label ??
            t.hubSectionNavLabel}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px] shrink-0 opacity-60"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:gap-10">
        {/* Side panel: pinned + collapsible on desktop, drawer on
            phones (backdrop/Esc/select closes it). */}
        {mobileNavOpen && (
          <button
            type="button"
            aria-label={t.studioPanelClose}
            onClick={() => closeMobileNav()}
            className="fixed inset-0 z-[60] bg-navy-deeper/50 dark:bg-black/60 lg:hidden"
          />
        )}
        <aside
          ref={asideRef}
          id="studio-section-drawer"
          inert={isPhone && !mobileNavOpen}
          aria-hidden={isPhone && !mobileNavOpen}
          className={`fixed inset-y-0 left-0 z-[61] w-72 max-w-[85vw] shrink-0 overflow-y-auto bg-white p-4 shadow-lift transition-[transform,visibility] duration-200 dark:bg-graphite lg:sticky lg:top-20 lg:z-auto lg:max-w-none lg:overflow-visible lg:bg-transparent lg:p-0 lg:shadow-none lg:transition-[width] dark:lg:bg-transparent ${
            mobileNavOpen
              ? "visible translate-x-0"
              : "invisible -translate-x-full lg:visible"
          } lg:translate-x-0 lg:self-start ${
            panelCollapsed ? "lg:w-14" : "lg:w-56"
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span
              className={`aks-stat-label ${
                panelCollapsed ? "lg:sr-only" : ""
              }`}
            >
              {t.hubSectionNavLabel}
            </span>
            <button
              ref={mobileCloseRef}
              type="button"
              onClick={() => closeMobileNav()}
              aria-label={t.studioPanelClose}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink/70 transition hover:bg-ink/[0.04] hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright lg:hidden"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="h-5 w-5"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <button
              type="button"
              onClick={togglePanel}
              aria-expanded={!panelCollapsed}
              aria-label={
                panelCollapsed ? t.studioPanelExpand : t.studioPanelCollapse
              }
              title={
                panelCollapsed ? t.studioPanelExpand : t.studioPanelCollapse
              }
              className="hidden h-11 w-11 shrink-0 place-items-center rounded-lg text-ink/60 transition hover:bg-ink/[0.04] hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright lg:grid"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`h-[18px] w-[18px] transition-transform duration-200 ${
                  panelCollapsed ? "rotate-180" : ""
                }`}
              >
                <path d="m14 6-6 6 6 6" />
              </svg>
            </button>
          </div>
          <nav
            aria-label={t.hubSectionNavLabel}
            className="flex flex-col gap-1"
          >
            {navItems.map((item, index) => {
              const isActive = section === item.section;
              return (
                <button
                  key={item.section}
                  ref={(el) => {
                    navButtonRefs.current[index] = el;
                  }}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.label}
                  title={panelCollapsed ? item.label : undefined}
                  onClick={() => selectSection(item.section)}
                  onKeyDown={(event) => onNavKeyDown(event, index)}
                  className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3.5 text-left text-[15px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice ${
                    panelCollapsed ? "lg:justify-center lg:px-0" : ""
                  } ${
                    isActive
                      ? "bg-ice-soft/70 font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright"
                      : "font-semibold text-ink/75 hover:bg-ink/[0.03] hover:text-ink dark:text-white/75 dark:hover:bg-white/[0.05] dark:hover:text-white"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid h-7 w-7 shrink-0 place-items-center ${
                      isActive
                        ? "text-ice-deep dark:text-ice-bright"
                        : "text-ink/50 dark:text-white/50"
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-[18px] w-[18px]"
                    >
                      {SECTION_ICONS[item.section]}
                    </svg>
                  </span>
                  <span
                    className={`min-w-0 flex-1 ${
                      panelCollapsed ? "lg:sr-only" : ""
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.active && (
                    <>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 shrink-0 rounded-full bg-ice-deep dark:bg-ice-bright ${
                          panelCollapsed ? "lg:hidden" : ""
                        }`}
                      />
                      <span className="sr-only">{t.studioActive}</span>
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          {novels === null ? (
            <LoadingCards />
          ) : section === "summary" ? (
            summaryContent
          ) : section === "writer" ? (
            writerContent
          ) : activeRole ? (
            workerContent(activeRole)
          ) : (
            summaryContent
          )}
        </div>
      </div>

      {hasNovels && (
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
      )}
    </div>
  );
}
