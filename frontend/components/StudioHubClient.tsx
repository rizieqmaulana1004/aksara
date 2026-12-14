"use client";

// Studio landing (all-in-one): plain /studio goes DIRECTLY into the
// editor workspace — last edited novel/chapter, else the most
// recent novel's latest chapter (or a new chapter), else the
// create-novel flow. The dashboard (continue writing, stats, recent
// documents, stockpile, export, role studios) lives at
// ?view=dashboard and is never the default landing; ?view=comments
// opens the reader-comments inbox, ?view=earnings the earnings +
// fanfic offers view. Roles are automatic from activity — no
// activation, no "Peran Kamu" section.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  fetchEarningsBreakdown,
  fetchMyNovels,
  fetchStudioChapters,
  type EarningsBreakdown,
  type NovelDocument,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import { CommentsInbox, type StudioInboxComment } from "./CommentsInbox";
import { ImportManuscriptModal } from "./ImportManuscriptModal";
import { ErrorBox, LoginPrompt, filterSelectClass } from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import { FanficOffersInbox } from "./FanficUi";
import { MascotStill } from "./MascotAnimation";
import {
  StudioDashboard,
  type StudioDashboardDocument,
} from "./StudioDashboard";
import { StudioAnalytics } from "./StudioAnalytics";
import { StudioReleaseCalendar } from "./StudioReleaseCalendar";
import { ManuscriptCheck } from "./ManuscriptCheck";
import { StudioEmptyState, useStudio2Text } from "./StudioEmptyState";
import {
  LoadingCards,
  StudioHeader,
  StudioSection,
  formatDate,
  kindLabel,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
} from "./StudioUi";

interface RoleCard {
  key: string;
  title: string;
  description: string;
  openHref: string;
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
    href:
      comment.novelSlug && comment.chapterNumber !== null
        ? `/novel/${encodeURIComponent(comment.novelSlug)}/chapter/${comment.chapterNumber}?comment=${encodeURIComponent(comment.id)}${comment.paragraphIndex !== null ? `&paragraph=${comment.paragraphIndex}` : ""}#comment-${encodeURIComponent(comment.id)}`
        : undefined,
  };
}


/** Last-edited novel/chapter for THIS account (editor writes
 *  novelovia:lastWrite:<userId>; the old unscoped key is ignored so
 *  another account on this device is never routed into it). */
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

export function StudioHubClient() {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const { user, loading: authLoading, setBalance } = useAuth();
  const router = useRouter();
  // "redirect" = plain /studio: resolve the editor target and go
  // straight there. Explicit ?view=... opens that view instead.
  const [view, setView] = useState<
    "redirect" | "dashboard" | "earnings" | "comments"
  >("redirect");
  const [redirectFailed, setRedirectFailed] = useState(false);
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
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const openView = useCallback(
    (next: "dashboard" | "earnings" | "comments") => {
      setView(next);
      window.history.replaceState(
        null,
        "",
        `/studio?view=${next}`,
      );
      // Inbox/earnings open at the top, not wherever the dashboard
      // happened to be scrolled to.
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [],
  );

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("view");
    if (param === "earnings" || param === "comments" || param === "dashboard") {
      setView(param);
    }
    try {
      const saved = Number.parseInt(
        localStorage.getItem(DAILY_TARGET_KEY) ?? "",
        10,
      );
      if (Number.isFinite(saved) && saved > 0) { setDailyTarget(saved); setDraftTarget(String(saved)); }
    } catch {
      // Default target stays.
    }
  }, []);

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
  // the same account must not refetch the whole dashboard.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (userId && view !== "redirect") void loadEarnings();
  }, [userId, view, loadEarnings]);

  const loadDashboard = useCallback(async () => {
    // Stats + inbox are best-effort and independent of the novel
    // list: fire them NOW, in parallel, instead of after the
    // novels -> chapters/documents chain (they used to start only
    // once that whole waterfall finished).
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
    if (userId && view !== "redirect") void loadDashboard();
  }, [userId, view, loadDashboard]);

  // Plain /studio: straight into the editor. Last edited
  // novel/chapter (localStorage, written by the editor) wins; else
  // the most recently updated novel at its most recently edited
  // chapter (or "new" when it has none); no novels at all goes to
  // the create-novel flow.
  useEffect(() => {
    if (view !== "redirect" || authLoading || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        // The last-edited slug is known before any fetch: start its
        // chapter list IN PARALLEL with the novel list instead of
        // waterfalling novels -> chapters (two serial RTTs before
        // the editor even starts loading).
        const lastEarly = readLastWrite(userId);
        const earlyChapters = lastEarly.slug
          ? fetchStudioChapters(lastEarly.slug).catch(
              () => null as StudioChapterMeta[] | null,
            )
          : null;
        const mine = await fetchMyNovels();
        if (cancelled) return;
        if (mine.length === 0) {
          router.replace("/studio/novels/new");
          return;
        }
        let slug: string | null = null;
        let chapter: string | null = null;
        const last = lastEarly;
        if (last.slug && mine.some((n) => n.slug === last.slug)) {
          slug = last.slug;
          chapter =
            last.chapter && /^(\d+|new|doc-.+)$/.test(last.chapter)
              ? last.chapter
              : null;
        }
        const novel =
          mine.find((n) => n.slug === slug) ??
          [...mine].sort((a, b) =>
            (b.updatedAt || "").localeCompare(a.updatedAt || ""),
          )[0];
        if (chapter && chapter.startsWith("doc-")) {
          router.replace(
            `/studio/write/${encodeURIComponent(novel.slug)}/${chapter}`,
          );
          return;
        }
        const chapters =
          (novel.slug === lastEarly.slug && earlyChapters
            ? await earlyChapters
            : null) ??
          (await fetchStudioChapters(novel.slug).catch(
            () => [] as StudioChapterMeta[],
          ));
        if (cancelled) return;
        const wanted =
          chapter && /^\d+$/.test(chapter)
            ? Number.parseInt(chapter, 10)
            : null;
        const target =
          (wanted !== null &&
            chapters.some((c) => c.number === wanted) &&
            String(wanted)) ||
          ([...chapters].sort((a, b) =>
            (b.updatedAt || "").localeCompare(a.updatedAt || ""),
          )[0]
            ? String(
                [...chapters].sort((a, b) =>
                  (b.updatedAt || "").localeCompare(a.updatedAt || ""),
                )[0].number,
              )
            : null) ||
          (novel.latestChapterNumber
            ? String(novel.latestChapterNumber)
            : "new");
        router.replace(
          `/studio/write/${encodeURIComponent(novel.slug)}/${target}`,
        );
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setNeedsLogin(true);
        } else {
          // Never strand the writer on a spinner: offer the
          // dashboard / create flow explicitly.
          setRedirectFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [view, authLoading, userId, router, reloadKey]);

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
      // the dashboard and report the count so the modal can warn
      // against re-importing (duplicates) instead of guessing.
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

  if (view === "redirect" && !needsLogin && user) {
    return (
      <div className="flex flex-col items-center px-4 py-16 text-center">
        <MascotStill variant="bookshelf" className="h-32 w-32" />
        {redirectFailed ? (
          <>
            <p role="alert" className="mt-4 max-w-sm text-sm font-semibold text-ink/75 dark:text-white/75">
              {s2(
                "studioRedirectFailed",
                "Studio gagal dibuka. Coba lagi, atau masuk lewat dashboard.",
                "Studio failed to open. Try again, or enter via the dashboard.",
              )}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRedirectFailed(false);
                  setReloadKey((k) => k + 1);
                }}
                className={primaryButtonClass}
              >
                {s2("retry", "Coba Lagi", "Try Again")}
              </button>
              <Link
                href="/studio?view=dashboard"
                onClick={() => openView("dashboard")}
                className={secondaryButtonClass}
              >
                {s2("openDashboard", "Buka Dashboard", "Open Dashboard")}
              </Link>
            </div>
          </>
        ) : (
          <p role="status" className="mt-4 text-sm font-bold text-ink/65 dark:text-white/65">
            {s2("openingStudio", "Membuka Studio…", "Opening Studio…")}
          </p>
        )}
      </div>
    );
  }

  if (authLoading || (user && novels === null && view === "dashboard")) {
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

  const roleCards: RoleCard[] = [
    {
      key: "writer",
      title: t.studioRoleWriter,
      description: t.studioRoleWriterDesc,
      openHref: "/studio/novels",
      openLabel: t.studioOpenWriter,
    },
    {
      key: "editor",
      title: t.mpTypeEditor,
      description: t.studioRoleEditorDesc,
      openHref: "/studio/editor",
      openLabel: t.studioOpenEditor,
    },
    {
      key: "translator",
      title: t.mpTranslator,
      description: t.studioRoleTranslatorDesc,
      openHref: "/studio/translator",
      openLabel: t.studioOpenTranslator,
    },
    {
      key: "illustrator",
      title: t.studioRoleIllustrator,
      description: t.studioRoleIllustratorDesc,
      openHref: "/studio/illustrator",
      openLabel: t.studioOpenIllustrator,
    },
    {
      key: "voice_over",
      title: t.studioRoleVoice,
      description: t.studioRoleVoiceDesc,
      openHref: "/studio/voice",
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
        { label: t.fanficOriginalAuthor, value: earnings.byRole.originalAuthor },
        { label: t.studioRoleOther, value: earnings.byRole.other },
      ]
    : [];

  if (view === "comments") {
    return (
      <div className="pb-4">
        <StudioHeader
          title={s2("quickComments", "Komentar Pembaca", "Reader Comments")}
          subtitle={s2(
            "commentsInboxHint",
            "Komentar di bab-babmu, terbaru di atas. Balasanmu tampil di bab yang sama.",
            "Comments on your chapters, newest first. Your reply lands on the same chapter.",
          )}
          actions={
            <Link
              href="/studio?view=dashboard"
              onClick={() => openView("dashboard")}
              className={secondaryButtonClass}
            >
              {s2("backToDashboard", "← Dashboard", "← Dashboard")}
            </Link>
          }
        />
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
              await replyToAuthorComment(comment.id, text);
              setComments((prev) =>
                prev.map((c) =>
                  c.id === comment.id ? { ...c, isRead: true } : c,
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
  }

  const hasNovels = (novels?.length ?? 0) > 0;
  const chaptersPublished = (novels ?? []).reduce(
    (sum, novel) => sum + novel.publishedChapters,
    0,
  );

  return (
    <div className="pb-4">
      {view === "dashboard" ? (
        <>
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
            onOpenComments={() => openView("comments")}
          />

          {notice && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-ice/40 bg-ice-soft px-4 py-3 text-sm font-semibold text-ice-deep dark:bg-ice/10 dark:text-ice-bright"
            >
              {notice}
            </p>
          )}

          {hasNovels && (
            <section className="mt-10 border-t border-ice-deep/15 pt-5 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ice-deep dark:text-ice-bright">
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
                <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink/75 dark:text-white/75">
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
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm font-bold text-navy dark:text-white">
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
                      className="min-h-[44px] w-24 rounded-lg border border-ice-deep/25 bg-white px-3 py-1.5 text-base font-bold text-ink outline-none focus:border-ice dark:border-white/15 dark:bg-graphite dark:text-white"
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
                  <span role="status" className="text-sm font-bold text-ice-deep dark:text-ice-bright">
                    {targetSaved
                      ? s2("targetSaved", "✓ Tersimpan", "✓ Saved")
                      : draftTarget.trim() !== String(dailyTarget)
                        ? s2("targetUnsaved", "Belum disimpan", "Not saved yet")
                        : ""}
                  </span>
                </div>
              </div>

              <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                {s2("exportTitle", "Ekspor Naskah", "Export Manuscript")}
              </h3>
              <ul className="mt-2 divide-y divide-ice-deep/10 dark:divide-white/10">
                {(novels ?? []).map((novel) => (
                  <li
                    key={novel.id}
                    className="flex flex-wrap items-center gap-2 py-2.5"
                  >
                    <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-navy dark:text-white">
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
                      className="inline-flex min-h-[44px] items-center text-sm font-bold text-ice-deep underline-offset-4 transition hover:underline dark:text-ice-bright"
                    >
                      {s2("openInEditor", "Buka di Editor", "Open in Editor")}
                    </PendingLink>
                    {exportStatus[novel.slug] && (
                      <span
                        role={exportStatus[novel.slug].kind === "error" ? "alert" : "status"}
                        className={`basis-full text-sm font-bold ${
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
          )}

          {/* Quick actions */}
          <nav aria-label={t.studioQuickTitle} className="mt-6 flex flex-wrap gap-2">
            <PendingLink href="/studio/novels/new" className={secondaryButtonClass}>
              {t.studioWriteNew}
            </PendingLink>
            <PendingLink href="/marketplace" className={secondaryButtonClass}>
              {t.studioViewMarketplace}
            </PendingLink>
            <PendingLink href="/contracts" className={secondaryButtonClass}>
              {t.studioMyContracts}
            </PendingLink>
            <PendingLink
              href="/studio?view=earnings"
              onClick={() => openView("earnings")}
              className={secondaryButtonClass}
            >
              {t.studioEarningsTitle}
            </PendingLink>
          </nav>
        </>
      ) : (
        <StudioHeader
          title={t.studioGreeting.replace("{name}", user.displayName)}
          subtitle={t.studioSubtitle}
          actions={
            <>
              <Link
                href="/studio?view=dashboard"
                onClick={() => openView("dashboard")}
                className={secondaryButtonClass}
              >
                {s2("backToDashboard", "← Dashboard", "← Dashboard")}
              </Link>
              <PendingLink href="/studio/novels/new" className={primaryButtonClass}>
                {t.studioWriteNew}
              </PendingLink>
            </>
          }
        />
      )}

      {/* Role studios — enter directly, roles derive from activity */}
      <StudioSection title={t.studioRolesTitle}>
        <ul className="grid border-t border-ice-deep/15 dark:border-white/10 sm:grid-cols-2 sm:gap-x-10">
          {roleCards.map((card, i) => (
            <li
              key={card.key}
              className={`border-b border-ice-deep/10 dark:border-white/[0.07] ${i === 0 ? "sm:col-span-2" : ""}`}
            >
              <PendingLink
                href={card.openHref}
                className="group flex min-h-[44px] items-start gap-4 py-4"
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={`block break-words font-display font-bold leading-snug text-navy transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright ${
                      i === 0 ? "text-[22px]" : "text-[17px]"
                    }`}
                  >
                    {card.title}
                  </span>
                  <span className="mt-1 block max-w-xl break-words text-sm leading-relaxed text-ink/65 dark:text-white/65">
                    {card.description}
                  </span>
                  <span className="mt-2 block text-sm font-bold text-ice-deep underline-offset-4 group-hover:underline dark:text-ice-bright">
                    {`${card.openLabel} →`}
                  </span>
                </span>
                <span aria-hidden="true" className="pt-1 font-bold text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-white/30 dark:group-hover:text-ice-bright">{" →"}</span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </StudioSection>

      {/* Reader analytics: real aggregates, per novel + chapter funnel */}
      <StudioAnalytics />
      <StudioReleaseCalendar />
      <ManuscriptCheck />

      {/* Earnings */}
      <StudioSection title={t.studioEarningsTitle}>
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
          className="mb-4 inline-flex min-h-[44px] items-center rounded-full bg-ice-soft px-5 text-sm font-bold text-ice-deep transition hover:bg-ice-soft/70 dark:bg-white/10 dark:text-ice-bright"
        >
          {t.studioExportEarnings}
        </button>
        {earningsError ? (
          <ErrorBox
            message={earningsError}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        ) : earnings === null ? (
          <LoadingCards count={3} />
        ) : (
          <>
            <dl className="flex flex-wrap gap-x-10 gap-y-4">
              {[
                { label: t.yourBalance, value: earnings.balance },
                { label: t.ctTotalEarned, value: earnings.totalEarned },
                { label: t.ctTotalSpent, value: earnings.totalSpent },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
                    {stat.label}
                  </dt>
                  <dd className="mt-0.5 font-display text-[22px] font-extrabold tabular-nums text-navy dark:text-white">
                    {`${formatCount(stat.value, lang)} `}
                    <span className="text-sm font-bold text-ink/55 dark:text-white/55">
                      {t.coins}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>

            {earnings.totalEarned === 0 && earnings.totalSpent === 0 ? (
              <details className="group mt-4">
                <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center text-sm font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright [&::-webkit-details-marker]:hidden">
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
                <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                  {t.studioByRole}
                </h3>
                <dl className="mt-2 divide-y divide-ice-deep/10 border-y border-ice-deep/15 dark:divide-white/[0.07] dark:border-white/10">
                  {byRole
                    .filter((row) => row.value !== 0)
                    .map((row) => (
                      <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
                        <dt className="min-w-0 break-words text-sm font-semibold text-ink/70 dark:text-white/70">
                          {row.label}
                        </dt>
                        <dd className="shrink-0 font-display text-lg font-bold tabular-nums text-ice-deep dark:text-ice-bright">
                          {`${formatCount(row.value, lang)} `}
                          <span className="text-sm font-bold text-ink/55 dark:text-white/55">{t.coins}</span>
                        </dd>
                      </div>
                    ))}
                </dl>
              </>
            )}

            <p className="mt-3 text-[13px] font-medium leading-relaxed text-ink/60 dark:text-white/60">
              {lang === "id"
                ? "Pendapatan kreator hanya menghitung koin dari karya & kontrak. Aktivitas di bawah mencakup semua koin (check-in, hadiah baca, buka bab), jadi totalnya memang berbeda."
                : "Creator earnings only count coins from your work and contracts. The activity below covers every coin (check-ins, reading rewards, unlocks), so the totals differ on purpose."}
            </p>
            <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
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
                <table className="w-full text-left text-sm">
                  <tbody className="divide-y divide-ice-deep/10 dark:divide-white/10">
                    {earnings.entries.slice(0, 15).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 pr-3 font-semibold text-ink/85 dark:text-white/85">
                          {kindLabel(t, entry.kind)}
                        </td>
                        <td className="hidden whitespace-nowrap py-2.5 pr-3 text-ink/55 dark:text-white/55 min-[480px]:table-cell">
                          {formatDate(entry.createdAt, lang)}
                        </td>
                        <td
                          className={`whitespace-nowrap py-2.5 text-right font-display font-bold ${
                            entry.amount >= 0
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-red-700 dark:text-red-300"
                          }`}
                        >
                          {entry.amount >= 0 ? "+" : "−"}
                          {formatCount(Math.abs(entry.amount), lang)} {t.coins}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </StudioSection>

      <div className="mt-6">
        <FanficOffersInbox />
      </div>

      {hasNovels && (
        <>
          {importOpen && (novels?.length ?? 0) > 1 && (
            <div className="fixed inset-x-0 top-3 z-[90] mx-auto w-fit max-w-[92vw] rounded-lg bg-white px-4 py-2 shadow-lift ring-1 ring-ice-deep/20 dark:bg-graphite-surface dark:ring-white/15">
              <label className="flex items-center gap-2 text-sm font-bold text-navy dark:text-white">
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
