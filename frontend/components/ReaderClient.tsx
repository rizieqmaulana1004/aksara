"use client";

// Reader (Maulana, 2026-12-13): infinite scroll — scrolling near the
// bottom auto-loads and appends the next chapter, with the mascot
// taking a book from the shelf as the transition. No "Bab Berikutnya"
// / "Kembali ke Novel" bottom buttons anymore; chapter access lives in
// the header chapter list. Locked next chapter stops the scroll with
// an unlock card; the last chapter ends with mascot + recommendations.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  placePopover,
  POPOVER_WIDTH,
  type Placement,
} from "@/lib/popoverPlacement";
import {
  ApiError,
  completeReading,
  deleteComment,
  fetchChapterComments,
  fetchChapterContent,
  fetchChapterList,
  fetchHomeFeed,
  fetchParagraphComments,
  isAdultHiddenError,
  postComment,
  sendHeartbeat,
  unlockChapter,
  type ChapterComment,
  type ChapterContent,
} from "@/lib/api";
import { AdultHiddenCard } from "@/components/AdultContentGate";
import { LikeButton } from "@/components/LikeButton";
import { NovelCover } from "@/components/NovelCover";
import { ReportButton } from "@/components/ReportButton";
import { useAuth } from "@/lib/auth";
import {
  FormattedParagraph,
  shouldIndentParagraph,
  formatChapterTitle,
  stripMarkup,
} from "@/lib/formatChapter";
import { checkInToast } from "@/lib/checkInToast";
import { formatCount, useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";
import { MascotStill } from "@/components/MascotAnimation";
import {
  mockChapterBody,
  mockChapters,
  mockNovelBySlug,
  type ChapterSummary,
  type Novel,
} from "@/lib/mock";
import {
  currentSegmentIndex,
  isInfiniteScrollIdentityChange,
  isPaywalledChapter,
  isReservedReaderHash,
  mayRenderChapterContent,
  nextChapterNumber,
  parseReaderHashPercent,
  parseReaderPosition,
  readerHashForPercent,
  scrollTopForPercent,
  segmentScrollPercent,
  segmentsToCollapse,
  shouldLoadNext,
} from "@/lib/readerScroll";

interface ReaderClientProps {
  slug: string;
  number: number;
}

interface Segment {
  number: number;
  content: ChapterContent;
  mock: boolean;
  comments: ChapterComment[] | null;
  paragraphCounts: Record<number, number>;
  commentsOpen: boolean;
  collapsed: boolean;
  collapsedHeight: number;
}

type TailState =
  | { kind: "idle" }
  | { kind: "loading"; number: number }
  | { kind: "locked"; number: number; chapterId: string; cost: number; mock: boolean }
  | { kind: "adult"; number: number }
  | { kind: "error"; number: number }
  | { kind: "end" };

type InitialState =
  | { kind: "loading" }
  | { kind: "locked"; chapterId: string; cost: number; mock: boolean }
  | { kind: "adult" }
  | { kind: "ready" }
  | { kind: "error" };

interface ReadSession {
  /** Owner identity: a heartbeat session belongs to exactly one
   *  user + novel + chapter and is never reused across any of them. */
  userId: string;
  slug: string;
  chapterId: string;
  sessionId?: string;
  heartbeatCount: number;
  maxScroll: number;
  startedAt: number;
  lastHeartbeatAt: number;
  backoff: boolean;
  completeAttempted: boolean;
  completeInFlight: boolean;
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const MIN_READ_SECONDS = 60;
const MIN_SCROLL_PERCENT = 80;

function CommentIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
    </svg>
  );
}

function CommentList({
  comments,
  currentUserId,
  lang,
  deleteLabel,
  onDelete,
  highlightedId,
}: {
  comments: ChapterComment[];
  currentUserId?: string;
  lang: string;
  deleteLabel: string;
  onDelete: (comment: ChapterComment) => void;
  highlightedId?: string | null;
}) {
  const fmt = new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <ul className="space-y-4">
      {comments.map((c) => (
        <li
          key={c.id}
          id={`comment-${c.id}`}
          className={`flex scroll-mt-24 gap-3 rounded-2xl ${
            highlightedId === c.id
              ? "bg-ice-soft/70 p-3 ring-2 ring-ice dark:bg-ice/10"
              : ""
          }`}
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ice-soft font-display text-sm font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
          >
            {(c.author.displayName.trim()[0] ?? "?").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <strong className="font-extrabold text-navy dark:text-white">
                {c.author.displayName}
              </strong>
              <time className="text-xs font-semibold text-ink/50 dark:text-white/50">
                {fmt.format(new Date(c.createdAt))}
              </time>
              {currentUserId === c.author.id && (
                <button
                  type="button"
                  onClick={() => onDelete(c)}
                  className="ml-auto inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-extrabold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  {deleteLabel}
                </button>
              )}
              {currentUserId !== c.author.id && (
                <span className="ml-auto">
                  <ReportButton targetType="comment" targetId={c.id} />
                </span>
              )}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink/85 dark:text-white/85">
              {c.body}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CommentComposer({
  placeholder,
  submitLabel,
  submittingLabel,
  onSubmit,
}: {
  placeholder: string;
  submitLabel: string;
  submittingLabel: string;
  onSubmit: (body: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  async function submit() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const ok = await onSubmit(body);
    setSending(false);
    if (ok) setDraft("");
  }
  return (
    <div className="mt-4">
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value.slice(0, 1000))}
        placeholder={placeholder}
        rows={3}
        className="w-full resize-y rounded-2xl border border-ice-deep/15 bg-white px-4 py-3 text-base text-ink outline-none transition focus:border-ice focus:ring-2 focus:ring-ice/30 dark:border-white/15 dark:bg-graphite-raised dark:text-white"
      />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-ink/45 dark:text-white/45">
          {draft.length}/1000
        </span>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={sending || draft.trim().length === 0}
          className="aks-btn-primary !min-h-[44px] !px-5 text-sm disabled:opacity-50"
        >
          {sending ? submittingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}

/** Static Velo bookshelf still for chapter transitions. */
function MascotShelfTransition({ label, small = false }: { label: string; small?: boolean }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col items-center py-8 text-center">
      <span className="relative inline-block">
        <MascotStill
          variant="bookshelf"
          className={`relative ${small ? "h-28 w-28" : "h-40 w-40"}`}
        />
      </span>
      {label !== "" && (
      <p className="mt-2 flex items-baseline gap-1 text-sm font-bold text-ink/60 dark:text-white/60">
        {label.replace(/…|\.\.\./g, "")}…
      </p>
      )}
    </div>
  );
}

type FetchResult =
  | { kind: "ready"; segment: Segment }
  | { kind: "locked"; chapterId: string; cost: number; mock: boolean }
  | { kind: "adult" }
  | { kind: "error" }
  | { kind: "unauthorized" };

export function ReaderClient({ slug, number }: ReaderClientProps) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, balance, setBalance, refreshBalance, checkIn, checkedInToday } = useAuth();
  const { noteProgress } = useLibrary();
  const router = useRouter();

  const [initial, setInitial] = useState<InitialState>({ kind: "loading" });
  const [segments, setSegments] = useState<Segment[]>([]);
  const [tail, setTail] = useState<TailState>({ kind: "idle" });
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chaptersLoaded, setChaptersLoaded] = useState(false);
  const [chaptersMock, setChaptersMock] = useState(false);
  const [chaptersError, setChaptersError] = useState(false);
  const [chaptersReloadKey, setChaptersReloadKey] = useState(0);
  const [recommendationsMock, setRecommendationsMock] = useState(false);
  const [currentNumber, setCurrentNumber] = useState(number);
  const [scrollPercent, setScrollPercent] = useState(0);
  const [chapterListOpen, setChapterListOpen] = useState(false);
  const [recommendations, setRecommendations] = useState<Novel[]>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [rewardMsg, setRewardMsg] = useState<string | null>(null);
  const [commentsError, setCommentsError] = useState(false);
  const [activePara, setActivePara] = useState<{
    chapterId: string;
    chapterNumber: number;
    index: number;
    text: string;
  } | null>(null);
  const [paraComments, setParaComments] = useState<ChapterComment[]>([]);
  const [paraLoading, setParaLoading] = useState(false);
  const [tappedPara, setTappedPara] = useState<string | null>(null);
  const paraAnchorRef = useRef<HTMLElement | null>(null);
  const paraPanelRef = useRef<HTMLDivElement | null>(null);
  const [paraPlacement, setParaPlacement] = useState<Placement | null>(null);
  const [paraIsSheet, setParaIsSheet] = useState(false);
  // Reader font scale (persisted): 0.9 / 1 / 1.1 / 1.25 steps.
  const [fontScale, setFontScale] = useState(1);
  // Deep link from the author comments inbox:
  // ?comment=<id>[&paragraph=<n>]#comment-<id>
  const [deepLinkComment, setDeepLinkComment] = useState<{
    id: string;
    paragraph: number | null;
  } | null>(null);
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("comment");
    if (!id) return;
    const rawParagraph = params.get("paragraph");
    const paragraph =
      rawParagraph !== null && /^\d+$/.test(rawParagraph)
        ? Number.parseInt(rawParagraph, 10)
        : null;
    setDeepLinkComment({ id, paragraph });
  }, []);
  useEffect(() => {
    const saved = Number(localStorage.getItem("novelovia-reader-font"));
    if ([0.9, 1, 1.1, 1.25].includes(saved)) setFontScale(saved);
  }, []);
  function changeFont(delta: number) {
    const steps = [0.9, 1, 1.1, 1.25];
    const i = Math.min(steps.length - 1, Math.max(0, steps.indexOf(fontScale) + delta));
    setFontScale(steps[i]);
    localStorage.setItem("novelovia-reader-font", String(steps[i]));
  }

  const segmentRefs = useRef(new Map<number, HTMLElement>());
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const sessionsRef = useRef(new Map<string, ReadSession>());
  const loadingNextRef = useRef(false);
  const loadingNextTokenRef = useRef(0);
  // Identity every async completion is bound to. Account switch,
  // novel switch, or chapter navigation changes it, and stale
  // completions (content, comments, heartbeat, unlock, balance)
  // are dropped instead of landing on the new identity's screen.
  const userId = user?.id ?? null;
  const identity = `${userId ?? "anon"}:${slug}:${number}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const mockLabel =
    lang === "id"
      ? "Data contoh (offline) — API tidak terhubung, ini bukan data asli."
      : "Sample data (offline) — API unreachable, this is not real data.";
  const segmentsRef = useRef<Segment[]>([]);
  segmentsRef.current = segments;
  const chaptersRef = useRef<ChapterSummary[]>([]);
  chaptersRef.current = chapters;
  const currentRef = useRef(number);
  const progressMarkRef = useRef<{ number: number; mark: number }>({ number, mark: 0 });
  // Refresh restore: the URL already carries the ACTIVE chapter
  // (replaceState below), but the browser's own scroll restoration
  // is useless here — content loads async and earlier chapters are
  // not in the DOM after a refresh. Persist {chapter, percent}
  // per novel and re-apply it once the initial chapter renders.
  const positionKey = `novelovia:reader-pos:${slug}`;
  const positionSavedAtRef = useRef(0);
  const positionRestoredForRef = useRef<string | null>(null);
  const lastPositionRef = useRef<{ number: number; percent: number } | null>(null);
  const savePosition = useCallback(
    (chapterNumber: number, percent: number, force = false) => {
      const now = Date.now();
      if (!force && now - positionSavedAtRef.current < 500) return;
      positionSavedAtRef.current = now;
      try {
        window.sessionStorage.setItem(
          positionKey,
          JSON.stringify({ number: chapterNumber, percent: Math.round(percent) }),
        );
      } catch {
        // Private mode: refresh falls back to chapter top.
      }
    },
    [positionKey],
  );

  const returnPath = `/novel/${slug}/chapter/${currentNumber}`;

  // Tab title follows the chapter actually being read (infinite
  // scroll), matching the URL replaceState in the scroll tracker.
  useEffect(() => {
    const seg = segments.find((s) => s.number === currentNumber) ?? segments[0];
    if (!seg) return;
    const label = seg.content.chapter.chapterLabel ?? (lang === "id" ? "Bab" : "Chapter");
    // seg.number, not currentNumber: the fallback segment must not
    // wear another chapter's number in the tab title.
    document.title = `${seg.content.novel.title} — ${label} ${seg.number} — Novelovia`;
  }, [segments, currentNumber, lang]);

  const recomputeParaPlacement = useCallback(() => {
    const anchor = paraAnchorRef.current;
    if (!anchor) return;
    const sheet = window.innerWidth < 640;
    setParaIsSheet(sheet);
    if (sheet) {
      setParaPlacement(null);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const panelHeight = paraPanelRef.current?.offsetHeight ?? 440;
    setParaPlacement(placePopover(rect, panelHeight, window.innerWidth, window.innerHeight));
  }, []);

  // Hard reset on account/novel/chapter change: the previous
  // identity's unlocked text, sessions, and progress marks must
  // never be visible to (or credited to) the next identity.
  const resetIdentityRef = useRef(identity);
  const resetPartsRef = useRef({ userId, slug, number });
  useEffect(() => {
    if (resetIdentityRef.current === identity) return;
    const prevParts = resetPartsRef.current;
    resetIdentityRef.current = identity;
    resetPartsRef.current = { userId, slug, number };
    // Infinite-scroll URL sync is not a navigation: the tracker
    // replaceState()s the path to the appended chapter, Next syncs
    // that into new route params, and this component re-renders
    // with the new number. Hard-resetting here cleared the
    // appended chapter and bounced the reader back to the
    // previous chapter's end ("scroll ke bawah gak lanjut").
    // Adopt the number and keep segments/sessions/position.
    if (
      isInfiniteScrollIdentityChange(
        prevParts,
        { userId, slug, number },
        segmentsRef.current.map((s) => s.number),
      )
    ) {
      currentRef.current = number;
      setCurrentNumber(number);
      // The reader is already at the right spot; do not let the
      // refresh-restore effect re-apply a stored position.
      positionRestoredForRef.current = identity;
      return;
    }
    sessionsRef.current.clear();
    loadingNextTokenRef.current += 1;
    loadingNextRef.current = false;
    setSegments([]);
    setTail({ kind: "idle" });
    setInitial({ kind: "loading" });
    setCurrentNumber(number);
    currentRef.current = number;
    setActionMsg(null);
    setRewardMsg(null);
    setActivePara(null);
    setRecommendations([]);
    setRecommendationsMock(false);
  }, [identity, number, slug, userId]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(`/novel/${slug}/chapter/${number}`)}`);
    }
  }, [authLoading, user, router, slug, number]);

  const fetchSegment = useCallback(
    async (chapterNumber: number): Promise<FetchResult> => {
      try {
        const content = await fetchChapterContent(slug, chapterNumber);
        // Fail closed (paywall bypass fix): paywalled chunks that
        // arrive without the backend's explicit access grant are
        // dropped, never rendered — initial chapter and infinite-
        // scroll next chapter alike. The unlock card takes over.
        if (!mayRenderChapterContent(content.chapter)) {
          void refreshBalance();
          return {
            kind: "locked",
            chapterId: content.chapter.id,
            cost: content.chapter.unlockCostCoins,
            mock: false,
          };
        }
        return {
          kind: "ready",
          segment: {
            number: chapterNumber,
            content,
            mock: false,
            comments: null,
            paragraphCounts: {},
            commentsOpen: false,
            collapsed: false,
            collapsedHeight: 0,
          },
        };
      } catch (err) {
        // 18+ story hidden from this viewer: the opt-in gate, never
        // the paywall or a generic error.
        if (isAdultHiddenError(err)) return { kind: "adult" };
        if (err instanceof ApiError && err.status === 403 && err.data.error === "chapter_locked") {
          void refreshBalance();
          return {
            kind: "locked",
            chapterId: String(err.data.chapter_id ?? ""),
            cost: Number(err.data.unlock_cost_coins ?? 0),
            mock: false,
          };
        }
        if (err instanceof ApiError && err.status === 401) return { kind: "unauthorized" };
        if (err instanceof ApiError) return { kind: "error" };
        // Network failure: mock fallback for seed chapters (offline UI).
        const novel = mockNovelBySlug(slug);
        const body = mockChapterBody(slug, chapterNumber);
        const summary = mockChapters(slug).find((c) => c.number === chapterNumber);
        if (novel && body && summary) {
          if (isPaywalledChapter(summary)) {
            return { kind: "locked", chapterId: summary.id, cost: summary.unlockCostCoins, mock: true };
          }
          return {
            kind: "ready",
            segment: {
              number: chapterNumber,
              mock: true,
              comments: null,
              paragraphCounts: {},
              commentsOpen: false,
              collapsed: false,
              collapsedHeight: 0,
              content: {
                novel: {
                  slug: novel.slug,
                  title: novel.title,
                  language: novel.language,
                  likesCount: novel.likesCount,
                  likedByMe: novel.likedByMe,
                  ratingPercent: novel.ratingPercent,
                  likeRating: novel.likeRating,
                },
                chapter: {
                  id: summary.id,
                  number: summary.number,
                  chapterLabel: summary.chapterLabel,
                  title: summary.title,
                  isLocked: false,
                  unlockCostCoins: 0,
                  wordCount: summary.wordCount,
                  publishedAt: summary.publishedAt,
                },
                chunks: [body],
                chunkCount: 1,
              },
            },
          };
        }
        return { kind: "error" };
      }
    },
    [slug, refreshBalance],
  );

  const loadSegmentComments = useCallback((segment: Segment) => {
    if (segment.mock) return;
    const chapterId = segment.content.chapter.id;
    const forIdentity = identityRef.current;
    fetchChapterComments(chapterId)
      .then(({ comments, paragraphCounts }) => {
        if (identityRef.current !== forIdentity) return;
        setSegments((prev) =>
          prev.map((s) =>
            s.number === segment.number && s.content.chapter.id === chapterId
              ? { ...s, comments, paragraphCounts }
              : s,
          ),
        );
      })
      .catch(() => {
        if (identityRef.current === forIdentity) setCommentsError(true);
      });
  }, []);

  const loadInitial = useCallback(async () => {
    // Already rendered (infinite-scroll append whose URL just
    // caught up, or chapter-list jump to a loaded chapter):
    // reloading would clear every segment and flash the loader.
    if (segmentsRef.current.some((s) => s.number === number)) {
      setInitial({ kind: "ready" });
      return;
    }
    const forIdentity = identityRef.current;
    setInitial({ kind: "loading" });
    const result = await fetchSegment(number);
    if (identityRef.current !== forIdentity) return;
    if (result.kind === "ready") {
      setSegments([result.segment]);
      setTail({ kind: "idle" });
      setInitial({ kind: "ready" });
      loadSegmentComments(result.segment);
    } else if (result.kind === "locked") {
      // A locked chapter is a paywall, not a load error: never carry
      // a stale action message into the paywall card.
      setActionMsg(null);
      setInitial({ kind: "locked", chapterId: result.chapterId, cost: result.cost, mock: result.mock });
    } else if (result.kind === "adult") {
      setInitial({ kind: "adult" });
    } else if (result.kind === "unauthorized") {
      router.replace(`/login?next=${encodeURIComponent(`/novel/${slug}/chapter/${number}`)}`);
    } else {
      setInitial({ kind: "error" });
    }
  }, [fetchSegment, loadSegmentComments, number, router, slug]);

  useEffect(() => {
    if (!authLoading && userId) void loadInitial();
    // userId (not the user object): a roles refresh for the same
    // account must not reload/reset the chapter being read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, userId, loadInitial]);

  useEffect(() => {
    let cancelled = false;
    setChaptersLoaded(false);
    setChaptersError(false);
    setChaptersMock(false);
    void fetchChapterList(slug)
      .then(({ chapters: list, source }) => {
        if (cancelled) return;
        setChapters(list);
        setChaptersMock(source === "mock");
        setChaptersLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        // Failure is NOT an empty chapter list: chaptersLoaded
        // stays false so end-of-novel is never declared from it,
        // and the list UI shows error + retry.
        setChapters([]);
        setChaptersError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, chaptersReloadKey]);

  // Library progress for the chapter first opened.
  const progressNotedRef = useRef<string | null>(null);
  useEffect(() => {
    // Only a chapter that actually opened counts as progress: landing
    // on a locked chapter must not overwrite the last-read position.
    if (authLoading || !user || initial.kind !== "ready") return;
    const key = `${user.id}/${slug}/${number}`;
    if (progressNotedRef.current === key) return;
    progressNotedRef.current = key;
    noteProgress(slug, number);
  }, [authLoading, user, slug, number, noteProgress, initial.kind]);

  const nextNumber = useCallback((): number | null => {
    const loaded = segmentsRef.current;
    if (loaded.length === 0) return null;
    const last = Math.max(...loaded.map((s) => s.number));
    return nextChapterNumber(
      chaptersRef.current.map((c) => c.number),
      last,
    );
  }, []);

  const loadNext = useCallback(
    async (forceNumber?: number) => {
      if (loadingNextRef.current) return;
      const target = forceNumber ?? nextNumber();
      if (target === null) {
        setTail({ kind: "end" });
        return;
      }
      if (segmentsRef.current.some((s) => s.number === target)) return;
      const forIdentity = identityRef.current;
      const token = ++loadingNextTokenRef.current;
      loadingNextRef.current = true;
      setTail({ kind: "loading", number: target });
      // Let the mascot transition be seen even on fast networks.
      const [result] = await Promise.all([
        fetchSegment(target),
        new Promise((r) => window.setTimeout(r, 650)),
      ]);
      if (loadingNextTokenRef.current === token) loadingNextRef.current = false;
      if (identityRef.current !== forIdentity) return;
      if (result.kind === "ready") {
        setSegments((prev) =>
          prev.some((s) => s.number === target) ? prev : [...prev, result.segment],
        );
        setTail({ kind: "idle" });
        loadSegmentComments(result.segment);
      } else if (result.kind === "locked") {
        setActionMsg(null);
        setTail({
          kind: "locked",
          number: target,
          chapterId: result.chapterId,
          cost: result.cost,
          mock: result.mock,
        });
      } else if (result.kind === "adult") {
        setTail({ kind: "adult", number: target });
      } else if (result.kind === "unauthorized") {
        router.replace(`/login?next=${encodeURIComponent(`/novel/${slug}/chapter/${target}`)}`);
      } else {
        setTail({ kind: "error", number: target });
      }
    },
    [fetchSegment, loadSegmentComments, nextNumber, router, slug],
  );

  // End-of-novel detection once the chapter list is known.
  useEffect(() => {
    if (initial.kind !== "ready" || !chaptersLoaded || segments.length === 0) return;
    if (tail.kind === "idle" && nextNumber() === null) setTail({ kind: "end" });
  }, [initial.kind, chaptersLoaded, segments.length, tail.kind, nextNumber]);

  // Recommendations for the end-of-novel state.
  useEffect(() => {
    if (tail.kind !== "end" || recommendations.length > 0) return;
    let cancelled = false;
    void fetchHomeFeed()
      .then((feed) => {
        if (!cancelled) {
          setRecommendations(feed.popular.filter((n) => n.slug !== slug).slice(0, 4));
          setRecommendationsMock(feed.source === "mock");
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tail.kind, recommendations.length, slug]);

  // Infinite-scroll trigger: sentinel near the bottom of the last
  // segment. IntersectionObserver with prefetch margin + pure guard.
  useEffect(() => {
    if (initial.kind !== "ready") return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const check = () => {
      const rect = sentinel.getBoundingClientRect();
      const distance = rect.top - window.innerHeight;
      if (
        shouldLoadNext({
          distanceToSentinelPx: distance,
          loading: loadingNextRef.current,
          hasNext: nextNumber() !== null,
          locked: tail.kind === "locked",
          failed: tail.kind === "error" || tail.kind === "adult",
        })
      ) {
        void loadNext();
      }
    };
    const observer = new IntersectionObserver(check, { rootMargin: "900px 0px" });
    observer.observe(sentinel);
    check();
    return () => observer.disconnect();
  }, [initial.kind, segments.length, tail.kind, chaptersLoaded, loadNext, nextNumber]);

  // Cap DOM: collapse oldest chapters into height-preserving spacers.
  useEffect(() => {
    const toCollapse = segmentsToCollapse(segments);
    if (toCollapse.length === 0) return;
    const heights = new Map<number, number>();
    for (const n of toCollapse) {
      const el = segmentRefs.current.get(n);
      if (el) heights.set(n, el.offsetHeight);
    }
    if (heights.size === 0) return;
    setSegments((prev) =>
      prev.map((s) =>
        heights.has(s.number)
          ? { ...s, collapsed: true, collapsedHeight: heights.get(s.number) ?? 0 }
          : s,
      ),
    );
  }, [segments]);

  const sessionKey = useCallback(
    (chapterNumber: number) => `${userId ?? "anon"}:${slug}:${chapterNumber}`,
    [slug, userId],
  );

  const sessionFor = useCallback(
    (chapterNumber: number, chapterId: string): ReadSession => {
      const key = sessionKey(chapterNumber);
      let session = sessionsRef.current.get(key);
      if (
        !session ||
        session.userId !== (userId ?? "anon") ||
        session.slug !== slug ||
        session.chapterId !== chapterId
      ) {
        session = {
          userId: userId ?? "anon",
          slug,
          chapterId,
          heartbeatCount: 0,
          maxScroll: 0,
          startedAt: Date.now(),
          lastHeartbeatAt: 0,
          backoff: false,
          completeAttempted: false,
          completeInFlight: false,
        };
        sessionsRef.current.set(key, session);
      }
      return session;
    },
    [sessionKey, slug, userId],
  );

  const tryComplete = useCallback(
    async (chapterNumber: number) => {
      const session = sessionsRef.current.get(sessionKey(chapterNumber));
      if (!session?.sessionId || session.completeInFlight || session.completeAttempted) return;
      if (session.userId !== (userId ?? "anon") || session.slug !== slug) return;
      const forIdentity = identityRef.current;
      const elapsed = (Date.now() - session.startedAt) / 1000;
      if (
        session.maxScroll < MIN_SCROLL_PERCENT ||
        elapsed < MIN_READ_SECONDS ||
        session.heartbeatCount < 2
      ) {
        return;
      }
      session.completeAttempted = true;
      session.completeInFlight = true;
      try {
        const result = await completeReading(session.sessionId);
        if (identityRef.current !== forIdentity) return;
        if (typeof result.balance === "number") setBalance(result.balance);
        if (result.rewarded) {
          setRewardMsg(`${t.rewardEarned}: +${result.amount ?? 0} ${t.coins}`);
          window.setTimeout(() => setRewardMsg(null), 6000);
        }
      } catch {
        session.completeAttempted = false;
      } finally {
        session.completeInFlight = false;
      }
    },
    [sessionKey, setBalance, slug, t, userId],
  );

  const sendBeat = useCallback(
    async (chapterNumber: number) => {
      const segment = segmentsRef.current.find((s) => s.number === chapterNumber);
      if (!segment || segment.mock || !userId) return;
      const forIdentity = identityRef.current;
      const session = sessionFor(chapterNumber, segment.content.chapter.id);
      if (session.backoff) return;
      if (Date.now() - session.lastHeartbeatAt < HEARTBEAT_INTERVAL_MS - 5_000) return;
      session.lastHeartbeatAt = Date.now();
      try {
        const result = await sendHeartbeat({
          sessionId: session.sessionId,
          chapterId: segment.content.chapter.id,
          scrollPercent: session.maxScroll,
        });
        if (identityRef.current !== forIdentity) return;
        session.sessionId = result.sessionId;
        session.heartbeatCount = result.heartbeatCount;
        if (result.maxScrollPercent > session.maxScroll) {
          session.maxScroll = result.maxScrollPercent;
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) {
          session.backoff = true;
          window.setTimeout(() => {
            session.backoff = false;
          }, HEARTBEAT_INTERVAL_MS);
        }
      }
    },
    [sessionFor, userId],
  );

  // Restore the saved position once per identity, after the
  // initial chapter renders. Skipped for comment deep links
  // (they scroll to the comment instead) and when the stored
  // chapter is not the one in the URL (shared link wins).
  useEffect(() => {
    if (initial.kind !== "ready") return;
    if (positionRestoredForRef.current === identity) return;
    const segment = segments.find((s) => s.number === number);
    if (!segment) return;
    positionRestoredForRef.current = identity;
    if (deepLinkComment) return;
    let stored: ReturnType<typeof parseReaderPosition> = null;
    try {
      stored = parseReaderPosition(window.sessionStorage.getItem(positionKey));
    } catch {
      stored = null;
    }
    // Shared link position (#pos=42) wins over this tab's stored
    // position: the sender's spot is the point of the link.
    const hashPercent = parseReaderHashPercent(window.location.hash);
    const percent =
      hashPercent !== null
        ? hashPercent
        : stored && stored.number === number
          ? stored.percent
          : 0;
    if (percent <= 2) return;
    const apply = () => {
      const el = segmentRefs.current.get(number);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      window.scrollTo({
        top: scrollTopForPercent(
          rect.top + window.scrollY,
          rect.height,
          window.innerHeight,
          percent,
        ),
        behavior: "auto",
      });
    };
    const raf = requestAnimationFrame(apply);
    // Font/image settling can shift the segment after first paint;
    // re-apply once shortly after unless the reader already moved.
    const startedAt = Date.now();
    const timer = window.setTimeout(() => {
      if (positionSavedAtRef.current <= startedAt) apply();
    }, 350);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [initial.kind, segments, identity, number, deepLinkComment, positionKey]);

  // Scroll tracking: current chapter, URL, library progress, heartbeat
  // scroll depth, and completion checks — all per segment.
  //
  // Robustness (re-audit: "URL/tab tidak ikut bab aktif"):
  // - Active chapter = last segment whose top crossed the reading
  //   point (~35% viewport, lib/readerScroll), not a ≤160px line
  //   the reader passes long after entering the chapter.
  // - rAF THROTTLE, not cancel-and-requeue: cancelling the pending
  //   frame on every scroll event starved the tracker during
  //   continuous/momentum scrolling (events arrive faster than
  //   frames), so the pass that would switch chapters kept being
  //   postponed.
  // - URL + tab title are reconciled on EVERY pass, not only when
  //   the chapter changes: if a replaceState was overwritten (Next
  //   router sync, a concurrent navigation) the old code had
  //   already marked the chapter current and never retried.
  // - IntersectionObserver on the segments is a second trigger, so
  //   a missed scroll event (inner scroll container, programmatic
  //   jump, append while stationary) still re-evaluates.
  // - Position rides in the hash (#pos=42, throttled) so refresh
  //   AND shared links reopen at the same chapter + spot; comment
  //   deep-link hashes are never overwritten.
  const scheduleTrackerRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (initial.kind !== "ready") return;
    let raf = 0;
    let userScrolled = false;
    let lastHashAt = 0;
    let lastHashPercent = -1;
    const syncUrlAndTitle = (current: Segment, pct: number, forceHash: boolean) => {
      // Leaving via a footer/header link: the router has already
      // pushed the destination URL while this tracker is still
      // mounted, and the scroll reset of the incoming page fires
      // a pass here. Rewriting the URL then would strand the
      // reader path (…/chapter/1#pos=0) over the library content.
      // Only sync while the address bar still shows this reader.
      if (!window.location.pathname.startsWith(`/novel/${slug}/chapter/`)) return;
      const expectedPath = `/novel/${slug}/chapter/${current.number}`;
      const reserved = isReservedReaderHash(window.location.hash);
      const now = Date.now();
      const rounded = Math.round(pct);
      const hashDue =
        !reserved &&
        (forceHash ||
          (now - lastHashAt >= 1_000 && Math.abs(rounded - lastHashPercent) >= 2));
      const hash = reserved
        ? window.location.hash
        : hashDue
          ? readerHashForPercent(pct)
          : window.location.hash;
      if (hashDue) {
        lastHashAt = now;
        lastHashPercent = rounded;
      }
      if (
        window.location.pathname !== expectedPath ||
        window.location.hash !== hash
      ) {
        // Preserve Next's internal history state: passing null
        // makes the router treat this as a fresh navigation entry
        // and remount the reader, discarding appended chapters.
        window.history.replaceState(
          window.history.state,
          "",
          `${expectedPath}${window.location.search}${hash}`,
        );
      }
      const label =
        current.content.chapter.chapterLabel ??
        (lang === "id" ? "Bab" : "Chapter");
      const title = `${current.content.novel.title} — ${label} ${current.number} — Novelovia`;
      if (document.title !== title) document.title = title;
    };
    const runPass = () => {
      raf = 0;
      const fromUser = userScrolled;
      userScrolled = false;
      const rendered = segmentsRef.current;
      if (rendered.length === 0) return;
      const tops: number[] = [];
      const rects = new Map<number, DOMRect>();
      for (const s of rendered) {
        const el = segmentRefs.current.get(s.number);
        const rect = el?.getBoundingClientRect();
        tops.push(rect?.top ?? Number.POSITIVE_INFINITY);
        if (rect) rects.set(s.number, rect);
      }
      const idx = currentSegmentIndex(tops, window.innerHeight);
      const current = rendered[idx];
      const rect = rects.get(current.number);
      const pct = rect
        ? segmentScrollPercent(rect.top, rect.height, window.innerHeight)
        : 0;
      setScrollPercent(Math.round(pct));
      // Only real user scrolling updates the saved position: the
      // tracker's initial programmatic pass (percent 0 at chapter
      // top) must not overwrite the position a refresh restores.
      lastPositionRef.current = { number: current.number, percent: pct };
      if (fromUser) savePosition(current.number, pct);
      if (!current.mock && userId) {
        const session = sessionFor(current.number, current.content.chapter.id);
        if (pct > session.maxScroll) session.maxScroll = pct;
      }
      const changed = current.number !== currentRef.current;
      syncUrlAndTitle(current, pct, changed);
      if (changed) {
        const previous = currentRef.current;
        currentRef.current = current.number;
        setCurrentNumber(current.number);
        savePosition(current.number, pct, true);
        noteProgress(slug, current.number, Math.round(pct));
        progressMarkRef.current = { number: current.number, mark: Math.floor(pct / 25) };
        void tryComplete(previous);
        void sendBeat(current.number);
      } else {
        const mark = Math.floor(pct / 25);
        if (mark > progressMarkRef.current.mark) {
          progressMarkRef.current = { number: current.number, mark };
          noteProgress(slug, current.number, Math.round(pct));
        }
      }
    };
    const schedule = (fromUser = false) => {
      if (fromUser) userScrolled = true;
      if (raf) return; // throttle: one pending pass is enough
      raf = requestAnimationFrame(runPass);
    };
    scheduleTrackerRef.current = () => schedule(false);
    schedule();
    const onUserScroll = () => schedule(true);
    const onResize = () => schedule(false);
    // Flush the exact position before a refresh/navigation hides
    // the page (the 500ms throttle could otherwise lose it), and
    // stamp it into the hash so a copied URL shares the spot.
    const onPageHide = () => {
      const last = lastPositionRef.current;
      if (!last) return;
      savePosition(last.number, last.percent, true);
      const seg = segmentsRef.current.find((x) => x.number === last.number);
      if (seg) syncUrlAndTitle(seg, last.percent, true);
    };
    window.addEventListener("scroll", onUserScroll, { passive: true });
    // Capture phase also sees scrolls from any inner container.
    document.addEventListener("scroll", onUserScroll, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", onResize);
    window.addEventListener("pagehide", onPageHide);
    const heartbeatTimer = window.setInterval(() => void sendBeat(currentRef.current), HEARTBEAT_INTERVAL_MS);
    const completeTimer = window.setInterval(() => void tryComplete(currentRef.current), 5_000);
    void sendBeat(currentRef.current);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      scheduleTrackerRef.current = null;
      window.removeEventListener("scroll", onUserScroll);
      document.removeEventListener("scroll", onUserScroll, { capture: true });
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pagehide", onPageHide);
      window.clearInterval(heartbeatTimer);
      window.clearInterval(completeTimer);
    };
  }, [initial.kind, slug, lang, noteProgress, savePosition, sendBeat, sessionFor, tryComplete, userId]);

  // A newly appended/collapsed segment (or a font-size change that
  // reflows every segment) re-evaluates the active chapter even
  // without a scroll event; the observer catches crossings the
  // scroll listener might miss.
  useEffect(() => {
    if (initial.kind !== "ready") return;
    scheduleTrackerRef.current?.();
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      () => scheduleTrackerRef.current?.(),
      { rootMargin: "-35% 0px -60% 0px" },
    );
    for (const seg of segments) {
      const el = segmentRefs.current.get(seg.number);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [initial.kind, segments, fontScale]);

  // Paragraph comment popover: Esc + glued to its paragraph.
  useEffect(() => {
    if (!activePara) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActivePara(null);
    };
    let raf = 0;
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(recomputeParaPlacement);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    recomputeParaPlacement();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
    };
  }, [activePara, recomputeParaPlacement]);

  useEffect(() => {
    if (activePara) recomputeParaPlacement();
  }, [activePara, paraComments, paraLoading, recomputeParaPlacement]);

  async function openParagraphComments(
    segment: Segment,
    index: number,
    text: string,
    anchorEl: HTMLElement | null,
  ) {
    const chapterId = segment.content.chapter.id;
    paraAnchorRef.current = anchorEl;
    if (anchorEl && window.innerWidth >= 640) {
      setParaIsSheet(false);
      setParaPlacement(
        placePopover(anchorEl.getBoundingClientRect(), 440, window.innerWidth, window.innerHeight),
      );
    } else {
      setParaIsSheet(true);
      setParaPlacement(null);
    }
    const forIdentity = identityRef.current;
    setActivePara({ chapterId, chapterNumber: segment.number, index, text });
    setParaComments([]);
    setParaLoading(true);
    try {
      const rows = await fetchParagraphComments(chapterId, index);
      if (identityRef.current !== forIdentity) return;
      setParaComments(rows);
    } catch {
      if (identityRef.current === forIdentity) setCommentsError(true);
    } finally {
      if (identityRef.current === forIdentity) setParaLoading(false);
    }
  }

  // Land on the deep-linked comment once the chapter (and its
  // comments) are in: paragraph comments open their panel, chapter
  // comments open the chapter-end list; either way it is highlighted.
  useEffect(() => {
    if (!deepLinkComment || deepLinkHandledRef.current) return;
    const segment = segments.find((seg) => seg.number === number);
    if (!segment || segment.mock) return;
    if (deepLinkComment.paragraph !== null) {
      const paragraphs = segment.content.chunks.flatMap((chunk) =>
        chunk.split(/\n{2,}/).filter((para) => para.trim().length > 0),
      );
      const text = paragraphs[deepLinkComment.paragraph];
      if (text === undefined) return;
      deepLinkHandledRef.current = true;
      const anchor = document.querySelector<HTMLElement>(
        `[data-chapter="${number}"] [data-para="${deepLinkComment.paragraph}"]`,
      );
      anchor?.scrollIntoView({ block: "center", behavior: "auto" });
      void openParagraphComments(
        segment,
        deepLinkComment.paragraph,
        text,
        anchor,
      );
      return;
    }
    if (segment.comments === null) return;
    deepLinkHandledRef.current = true;
    if (!segment.commentsOpen) {
      setSegments((prev) =>
        prev.map((seg) =>
          seg.number === number ? { ...seg, commentsOpen: true } : seg,
        ),
      );
    }
    window.setTimeout(() => {
      document
        .getElementById(`comment-${deepLinkComment.id}`)
        ?.scrollIntoView({ block: "center", behavior: "auto" });
    }, 80);
    // openParagraphComments is recreated per render; the ref guard
    // makes this run once for the deep link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkComment, segments, number]);

  async function submitComment(
    segment: Segment,
    body: string,
    paragraphIndex: number | null,
  ): Promise<boolean> {
    const forIdentity = identityRef.current;
    try {
      const created = await postComment({
        chapterId: segment.content.chapter.id,
        body,
        paragraphIndex,
      });
      if (identityRef.current !== forIdentity) return true;
      setSegments((prev) =>
        prev.map((s) => {
          if (s.number !== segment.number || s.content.chapter.id !== segment.content.chapter.id) return s;
          if (paragraphIndex == null) {
            return { ...s, comments: [...(s.comments ?? []), created] };
          }
          return {
            ...s,
            paragraphCounts: {
              ...s.paragraphCounts,
              [paragraphIndex]: (s.paragraphCounts[paragraphIndex] ?? 0) + 1,
            },
          };
        }),
      );
      if (paragraphIndex != null) setParaComments((prev) => [...prev, created]);
      setCommentsError(false);
      return true;
    } catch {
      setCommentsError(true);
      return false;
    }
  }

  async function removeComment(segment: Segment, comment: ChapterComment) {
    const forIdentity = identityRef.current;
    try {
      await deleteComment(segment.content.chapter.id, comment.id);
      if (identityRef.current !== forIdentity) return;
      setSegments((prev) =>
        prev.map((s) => {
          if (s.number !== segment.number || s.content.chapter.id !== segment.content.chapter.id) return s;
          if (comment.paragraphIndex == null) {
            return { ...s, comments: (s.comments ?? []).filter((c) => c.id !== comment.id) };
          }
          const idx = comment.paragraphIndex;
          return {
            ...s,
            paragraphCounts: {
              ...s.paragraphCounts,
              [idx]: Math.max(0, (s.paragraphCounts[idx] ?? 1) - 1),
            },
          };
        }),
      );
      if (comment.paragraphIndex != null) {
        setParaComments((prev) => prev.filter((c) => c.id !== comment.id));
      }
    } catch {
      setCommentsError(true);
    }
  }

  async function onUnlock(
    chapterId: string,
    chapterNumber: number,
    isInitial: boolean,
    expectedPrice: number,
    mock: boolean,
  ) {
    // A locked mock chapter is sample data: there is nothing real
    // to unlock and no coins may move for it.
    if (mock || unlocking) return;
    const forIdentity = identityRef.current;
    setUnlocking(true);
    setActionMsg(null);
    try {
      const result = await unlockChapter(chapterId, expectedPrice);
      if (identityRef.current !== forIdentity) return;
      setBalance(result.balance);
      sessionsRef.current.delete(sessionKey(chapterNumber));
      if (isInitial) {
        await loadInitial();
      } else {
        setTail({ kind: "idle" });
        await loadNext(chapterNumber);
      }
    } catch (err) {
      if (identityRef.current !== forIdentity) return;
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === "price_changed"
      ) {
        // Price moved after the reader saw it: no coins moved.
        // Show the new price and let the reader confirm explicitly
        // by tapping unlock again — never auto-retry at the new
        // price.
        const raw =
          err.data.unlock_cost_coins ??
          err.data.current_price ??
          err.data.price ??
          err.data.cost ??
          err.data.expected_price;
        const newPrice = Number(raw);
        if (Number.isFinite(newPrice) && newPrice >= 0) {
          if (isInitial) {
            setInitial((prev) =>
              prev.kind === "locked" ? { ...prev, cost: newPrice } : prev,
            );
          } else {
            setTail((prev) =>
              prev.kind === "locked" ? { ...prev, cost: newPrice } : prev,
            );
          }
          setActionMsg(
            lang === "id"
              ? `Harga berubah jadi ${newPrice} ${t.coins}. Belum ada koin terpotong — ketuk Buka Bab lagi kalau kamu setuju dengan harga baru.`
              : `The price changed to ${newPrice} ${t.coins}. No coins were charged — tap Unlock again if you agree to the new price.`,
          );
        } else {
          setActionMsg(
            lang === "id"
              ? "Harga bab ini baru saja berubah dan belum ada koin terpotong. Muat ulang untuk melihat harga terbaru."
              : "This chapter's price just changed and no coins were charged. Reload to see the current price.",
          );
        }
        void refreshBalance();
      } else if (err instanceof ApiError && err.status === 402) {
        setActionMsg(`${t.insufficient} (${Number(err.data.cost ?? 0)} ${t.coins})`);
        void refreshBalance();
      } else {
        setActionMsg(t.unlockError);
      }
    } finally {
      if (identityRef.current === forIdentity) setUnlocking(false);
    }
  }

  async function onCheckIn() {
    if (checkingIn || checkedInToday) return;
    const forIdentity = identityRef.current;
    setCheckingIn(true);
    setActionMsg(null);
    try {
      const result = await checkIn();
      if (identityRef.current !== forIdentity) return;
      // Same formatter as the header toast: a non-numeric granted
      // value can never render as "+true coins" here either.
      setActionMsg(
        checkInToast(result.granted, {
          done: t.checkInDone,
          already: t.checkInAlready,
          coins: t.coins,
        }),
      );
    } catch {
      if (identityRef.current === forIdentity) setActionMsg(t.checkInError);
    } finally {
      if (identityRef.current === forIdentity) setCheckingIn(false);
    }
  }

  function lockedCard(
    chapterNumber: number,
    chapterId: string,
    cost: number,
    mock: boolean,
    isInitial: boolean,
  ) {
    const summary = chapters.find((c) => c.number === chapterNumber);
    const insufficientBalance = balance !== null && balance < cost;
    return (
      <div className="relative overflow-hidden rounded-[10px] border border-ice-deep/15 bg-white p-4 text-center min-[375px]:p-6 text-ink dark:border-white/10 dark:bg-graphite dark:text-white sm:p-10">
        {/* Mascot paywall: static grumpy-cute Velo still. No coin jar. */}
        <span className="relative mx-auto block w-fit">
          <MascotStill
            variant="locked"
            className="h-36 w-36 max-w-full min-[375px]:h-44 min-[375px]:w-44 sm:h-52 sm:w-52"
          />
        </span>
        {summary && (
          <p className="relative mt-1 break-words text-[11px] font-extrabold uppercase leading-relaxed tracking-[0.12em] text-ice-deep dark:text-ice-bright sm:tracking-[0.18em]">
            {formatChapterTitle(summary.chapterLabel, summary.number, summary.title)}
          </p>
        )}
        <h2 className="relative mt-2 font-display text-2xl font-extrabold sm:text-3xl">
          {t.mascotLockedTitle}
        </h2>
        <p className="relative mx-auto mt-2 max-w-sm leading-relaxed text-ink/80 dark:text-white/80">
          {insufficientBalance ? t.mascotLockedInsufficient : t.mascotLockedBody}
        </p>
        <p className="relative mt-6 text-lg">
          {`${t.unlockFor} `}
          <strong className="font-display text-2xl font-extrabold text-ice-deep dark:text-ice-bright">
            {`${formatCount(cost, lang)} ${t.coins}`}
          </strong>
        </p>
        <p className="relative mt-1 font-semibold text-ink/80 dark:text-white/80">
          {balance === null ? (
            <>
              {`${t.yourBalance}: `}
              <span aria-hidden="true" className="aks-skeleton inline-block h-4 w-10 align-middle" />
            </>
          ) : (
            `${t.yourBalance}: ${formatCount(balance, lang)} ${t.coins}`
          )}
        </p>
        {insufficientBalance && balance !== null && (
          <p role="status" className="relative mt-2 text-sm font-bold text-red-700 dark:text-red-300">
            {lang === "id"
              ? `Kurang ${cost - balance} koin lagi. Check-in harian atau baca bab gratis untuk dapat koin, lalu kembali ke sini.`
              : `You need ${cost - balance} more coins. Daily check-in or reading free chapters earns coins, then come back here.`}
          </p>
        )}
        {mock && (
          <p role="status" className="relative mt-4 rounded-2xl border border-ice/30 bg-ice-soft px-4 py-2.5 text-sm font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
            {mockLabel}{" "}
            {lang === "id"
              ? "Bab contoh terkunci tidak bisa dibuka dan tidak memotong koin."
              : "A locked sample chapter cannot be unlocked and charges no coins."}
          </p>
        )}
        {actionMsg && (
          <p role="alert" className="relative mt-4 rounded-2xl bg-ice-soft px-4 py-2.5 text-sm font-semibold text-ice-deep ring-1 ring-ice-deep/20 dark:bg-white/10 dark:text-ice-bright dark:ring-white/15">
            {actionMsg}
          </p>
        )}
        <div className="relative mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => void onUnlock(chapterId, chapterNumber, isInitial, cost, mock)}
            disabled={mock || unlocking || !chapterId || insufficientBalance}
            aria-disabled={mock || unlocking || !chapterId || insufficientBalance}
            title={
              mock
                ? lang === "id"
                  ? "Data contoh (offline): tidak bisa dibuka"
                  : "Sample data (offline): cannot be unlocked"
                : insufficientBalance
                  ? t.insufficient
                  : undefined
            }
            className="aks-btn-primary w-full !px-6 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {mock
              ? lang === "id"
                ? "Tidak Bisa Dibuka (Offline)"
                : "Cannot Unlock (Offline)"
              : unlocking
                ? t.unlocking
                : t.unlock}
          </button>
          <button
            type="button"
            onClick={() => void onCheckIn()}
            disabled={checkingIn || checkedInToday}
            aria-disabled={checkingIn || checkedInToday}
            title={
              checkedInToday
                ? lang === "id"
                  ? "Check-in hari ini sudah diambil"
                  : "Today's check-in is already claimed"
                : undefined
            }
            className={
              insufficientBalance
                ? "aks-btn-primary w-full !px-6 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                : "inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-ice-soft px-6 font-bold ring-1 ring-ice-deep/20 transition hover:bg-ice/25 active:scale-[0.98] disabled:opacity-60 dark:bg-white/10 dark:ring-white/40 dark:hover:bg-white/20 sm:w-auto"
            }
          >
            {checkingIn ? t.submitting : checkedInToday ? t.checkInAlready : t.checkIn}
          </button>
        </div>
        <p className="relative mt-5 text-xs font-semibold text-ink/60 dark:text-white/60">
          {checkedInToday
            ? lang === "id"
              ? "Check-in hari ini sudah diambil — tombol nonaktif sampai besok."
              : "Today's check-in is already claimed — the button stays disabled until tomorrow."
            : t.checkInHint}
        </p>
      </div>
    );
  }

  if (authLoading || (!user && initial.kind === "loading")) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <MascotShelfTransition label={t.loadingChapter} />
        {!authLoading && !user && (
          <>
            <p className="mt-2 text-ink/70 dark:text-white/70">{t.loginRequired}</p>
            <Link href={`/login?next=${encodeURIComponent(returnPath)}`} className="aks-btn-primary mt-5">
              {t.loginToRead}
            </Link>
          </>
        )}
      </div>
    );
  }

  if (initial.kind === "loading") {
    return (
      <div className="mx-auto max-w-md py-16">
        <MascotShelfTransition label={t.loadingChapter} />
      </div>
    );
  }

  if (initial.kind === "error") {
    return (
      <div className="aks-card mx-auto my-10 max-w-lg px-4 py-10 text-center sm:my-16 sm:px-6 sm:py-14">
        <p aria-hidden="true" className="font-display text-5xl text-navy/20 dark:text-white/20">❦</p>
        <p role="alert" className="mt-4 font-semibold text-ink/80 dark:text-white/80">{t.readerError}</p>
        <button type="button" onClick={() => void loadInitial()} className="aks-btn-primary mt-5">
          {t.retry}
        </button>
      </div>
    );
  }

  if (initial.kind === "locked") {
    return (
      <div className="mx-auto w-full max-w-xl px-1 py-8 sm:py-14">
        {lockedCard(number, initial.chapterId, initial.cost, initial.mock, true)}
      </div>
    );
  }

  if (initial.kind === "adult") {
    return <AdultHiddenCard loginNext={returnPath} />;
  }

  const novelTitle = segments[0]?.content.novel.title ?? "";
  const currentSummary = chapters.find((c) => c.number === currentNumber);
  const currentSegment = segments.find((s) => s.number === currentNumber);

  return (
    <article className="mx-auto w-full min-w-0 max-w-[42rem] px-1 py-6 min-[375px]:px-2 sm:py-12 lg:max-w-[44rem]">
      {/* Minimal header: novel, current chapter, chapter list, progress. */}
      <header>
        <p className="break-words px-2 text-center text-[11px] font-extrabold uppercase leading-relaxed tracking-[0.14em] text-ice-deep dark:text-ice-bright sm:tracking-[0.18em]">
          <Link href={`/novel/${slug}`} className="hover:underline">
            {novelTitle}
          </Link>
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <p className="min-w-0 truncate text-sm font-bold text-ink/60 dark:text-white/60">
            {currentSegment
              ? formatChapterTitle(
                  currentSegment.content.chapter.chapterLabel,
                  currentSegment.number,
                  currentSegment.content.chapter.title,
                )
              : currentSummary
                ? formatChapterTitle(currentSummary.chapterLabel, currentSummary.number, currentSummary.title)
                : ""}
          </p>
          <button
            type="button"
            aria-expanded={chapterListOpen}
            onClick={() => setChapterListOpen((open) => !open)}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-md bg-ice-soft px-3.5 text-xs font-extrabold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright dark:hover:bg-ice/25"
          >
            <span aria-hidden="true" className="mr-1.5">☰</span> {t.chapterList}
          </button>
          <span className="inline-flex shrink-0 items-center overflow-hidden rounded-md bg-ice-soft dark:bg-ice/15" role="group" aria-label={lang === "id" ? "Ukuran huruf" : "Font size"}>
            <button type="button" aria-label={lang === "id" ? "Perkecil huruf" : "Decrease font size"} onClick={() => changeFont(-1)} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-sm font-extrabold text-ice-deep dark:text-ice-bright">A−</button>
            <button type="button" aria-label={lang === "id" ? "Perbesar huruf" : "Increase font size"} onClick={() => changeFont(1)} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-base font-extrabold text-ice-deep dark:text-ice-bright">A+</button>
          </span>
        </div>
        {chapterListOpen && (
          <nav
            aria-label={t.chapterList}
            className="aks-dropdown mx-auto mt-4 max-h-72 max-w-md overflow-y-auto rounded-[10px] border border-ice-deep/10 bg-white p-2 shadow-card dark:border-white/10 dark:bg-graphite-surface"
          >
            {chaptersMock && (
              <p role="status" className="mx-2 mb-2 rounded-xl bg-ice-soft px-3 py-2 text-xs font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                {mockLabel}
              </p>
            )}
            {chaptersError ? (
              <div className="px-3 py-3 text-center">
                <p role="alert" className="text-sm font-semibold text-ink/75 dark:text-white/75">
                  {lang === "id"
                    ? "Daftar bab gagal dimuat — ini bukan berarti novelnya kosong."
                    : "The chapter list failed to load — that does not mean the novel is empty."}
                </p>
                <button
                  type="button"
                  onClick={() => setChaptersReloadKey((k) => k + 1)}
                  className="aks-btn-primary mt-3 !min-h-[44px] !px-5 text-sm"
                >
                  {t.retry}
                </button>
              </div>
            ) : chaptersLoaded && chapters.length === 0 ? (
              <p className="px-3 py-3 text-center text-sm font-semibold text-ink/60 dark:text-white/60">
                {lang === "id" ? "Belum ada bab terbit." : "No published chapters yet."}
              </p>
            ) : null}
            {chapters.map((c) => (
              <Link
                key={c.id}
                href={`/novel/${slug}/chapter/${c.number}`}
                aria-current={c.number === currentNumber ? "page" : undefined}
                className={`flex min-h-[44px] items-center justify-between gap-3 rounded-lg px-4 py-2 text-sm font-semibold transition hover:bg-ice-soft dark:hover:bg-ice/10 ${
                  c.number === currentNumber
                    ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                    : "text-ink/80 dark:text-white/80"
                }`}
              >
                <span className="min-w-0 truncate">
                  {formatChapterTitle(c.chapterLabel, c.number, c.title)}
                </span>
                {c.isLocked && (
                  <span className="shrink-0 text-[11px] font-extrabold uppercase tracking-wide text-ice-deep dark:text-ice-bright">
                    {t.locked}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        )}
        <div
          className="mx-auto mt-6 h-1.5 max-w-sm overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
          role="progressbar"
          aria-valuenow={scrollPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${scrollPercent}%`}
        >
          <div className="h-full rounded-full bg-ice transition-all" style={{ width: `${scrollPercent}%` }} />
        </div>
      </header>

      {segments.map((segment, segmentIndex) => {
        if (segment.collapsed) {
          return (
            <div
              key={segment.number}
              ref={(el) => {
                if (el) segmentRefs.current.set(segment.number, el);
                else segmentRefs.current.delete(segment.number);
              }}
              style={{ height: segment.collapsedHeight }}
              className="relative"
              aria-hidden="false"
            >
              <div className="sticky top-24 flex justify-center py-6">
                <Link
                  href={`/novel/${slug}/chapter/${segment.number}`}
                  className="mx-2 inline-flex min-h-[44px] max-w-full items-center break-words rounded-lg bg-white px-4 py-2 text-center text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/20 transition hover:bg-ice-soft dark:bg-graphite-surface dark:text-ice-bright dark:ring-white/15"
                >
                  {formatChapterTitle(
                    segment.content.chapter.chapterLabel,
                    segment.number,
                    segment.content.chapter.title,
                  )}{" "}
                  · {t.reopenChapter}
                </Link>
              </div>
            </div>
          );
        }
        const { content } = segment;
        const paragraphs = content.chunks.flatMap((chunk) =>
          chunk.split(/\n{2,}/).filter((p) => p.trim().length > 0),
        );
        return (
          <section
            key={segment.number}
            ref={(el) => {
              if (el) segmentRefs.current.set(segment.number, el);
              else segmentRefs.current.delete(segment.number);
            }}
            data-chapter={segment.number}
            aria-label={formatChapterTitle(
              content.chapter.chapterLabel,
              segment.number,
              content.chapter.title,
            )}
          >
            {/* Chapter divider header (mascot moment for appended ones). */}
            <div className={segmentIndex === 0 ? "mt-8" : "mt-16"}>
              {segmentIndex > 0 && (
                <div aria-hidden="true" className="mb-2 flex flex-col items-center">
                  <span className="h-10 w-px bg-ice/50" />
                  <MascotStill variant="bookshelf" className="h-20 w-20" />
                  <span className="font-display text-xl text-ice">❦</span>
                </div>
              )}
              <h2
                className={`break-words px-1 text-center font-display font-extrabold leading-[1.15] tracking-tight text-navy text-balance dark:text-white ${
                  segmentIndex === 0 ? "text-[clamp(1.5rem,7vw,2.25rem)]" : "text-[clamp(1.35rem,6vw,1.875rem)]"
                }`}
              >
                {formatChapterTitle(
                  content.chapter.chapterLabel,
                  segment.number,
                  content.chapter.title,
                )}
              </h2>
              {segment.mock && (
                <p role="status" className="mx-auto mt-4 max-w-md rounded-2xl border border-ice/30 bg-ice-soft px-4 py-2.5 text-center text-sm font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                  {mockLabel}
                </p>
              )}
            </div>

            <div className="mt-8 space-y-5 break-words font-reader leading-[1.8] text-ink/92 dark:text-white/92 sm:mt-10 sm:space-y-6 sm:leading-[1.9]" style={{ fontSize: `calc(clamp(1.02rem, 4.6vw, 1.22rem) * ${fontScale})` }} >
              {paragraphs.map((paragraph, index) => {
                const count = segment.paragraphCounts[index] ?? 0;
                const paraKey = `${segment.number}:${index}`;
                const revealed = tappedPara === paraKey || count > 0;
                const isActive =
                  activePara?.chapterNumber === segment.number && activePara.index === index;
                return (
                  <div
                    key={index}
                    data-para={index}
                    className={`group relative rounded-2xl transition-colors duration-200 ${
                      isActive ? "bg-ice-soft/70 dark:bg-ice/10" : ""
                    }`}
                  >
                    <div
                      onClick={() =>
                        setTappedPara((prev) => (prev === paraKey ? null : paraKey))
                      }
                    >
                      <FormattedParagraph
                        text={paragraph}
                        lang={lang}
                        className="pr-11 sm:pr-12"
                        indent={shouldIndentParagraph(
                          index === 0 ? null : paragraphs[index - 1],
                        )}
                      />
                    </div>
                    {!segment.mock && (
                      <button
                        type="button"
                        aria-label={`${t.commentOnParagraph}${count > 0 ? ` (${count} ${t.commentsCount})` : ""}`}
                        onClick={(e) =>
                          void openParagraphComments(
                            segment,
                            index,
                            paragraph,
                            e.currentTarget.closest<HTMLElement>("[data-para]"),
                          )
                        }
                        className={`absolute right-0 top-1 flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full px-2 font-sans text-xs font-extrabold transition duration-200 hover:bg-ice-soft hover:text-ice-deep focus-visible:opacity-100 dark:hover:bg-ice/15 dark:hover:text-ice-bright ${
                          revealed
                            ? "text-ice-deep opacity-100 dark:text-ice-bright"
                            : "text-ink/40 opacity-0 group-hover:opacity-100 dark:text-white/40"
                        }`}
                      >
                        <CommentIcon />
                        {count > 0 && <span>{count}</span>}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {content.chapter.authorNote?.trim() && (
              <aside className="mt-12 border-t border-ice-deep/15 pt-6 dark:border-white/10">
                <p className="aks-kicker">{t.wrAuthorNote}</p>
                <p className="mt-2 whitespace-pre-wrap font-reader text-[17px] italic leading-relaxed text-ink/85 dark:text-white/85">
                  {content.chapter.authorNote}
                </p>
              </aside>
            )}

            {/* Compact chapter-end row: like + comments toggle. */}
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              {!segment.mock && (
              <LikeButton
                slug={content.novel.slug}
                initialLikes={content.novel.likesCount}
                initialLiked={content.novel.likedByMe}
              />
              )}
              {!segment.mock && (
                <button
                  type="button"
                  aria-expanded={segment.commentsOpen}
                  onClick={() =>
                    setSegments((prev) =>
                      prev.map((s) =>
                        s.number === segment.number
                          ? { ...s, commentsOpen: !s.commentsOpen }
                          : s,
                      ),
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ice-soft px-5 text-sm font-extrabold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright dark:hover:bg-ice/25"
                >
                  <CommentIcon className="h-5 w-5" />
                  {segment.comments !== null
                    ? `${t.commentsTitle} (${segment.comments.length})`
                    : t.commentsTitle}
                </button>
              )}
            </div>

            {!segment.mock && segment.commentsOpen && (
              <section aria-label={t.commentsTitle} className="aks-card mt-6 p-4 min-[375px]:p-5 sm:p-8">
                <h3 className="flex items-center gap-2 font-display text-xl font-extrabold text-navy dark:text-white">
                  <CommentIcon className="h-5 w-5 text-ice-deep dark:text-ice-bright" />
                  {t.commentsTitle}
                  <span className="text-sm font-bold text-ink/50 dark:text-white/50">
                    ({segment.comments?.length ?? 0})
                  </span>
                </h3>
                {commentsError && (
                  <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    {t.commentError}
                  </p>
                )}
                <div className="mt-5">
                  {segment.comments === null ? (
                    <div aria-hidden="true" className="space-y-3">
                      <div className="aks-skeleton h-4 w-2/3" />
                      <div className="aks-skeleton h-4 w-1/2" />
                    </div>
                  ) : segment.comments.length === 0 ? (
                    <p className="text-sm font-semibold text-ink/55 dark:text-white/55">{t.noComments}</p>
                  ) : (
                    <CommentList
                      comments={segment.comments}
                      currentUserId={user?.id}
                      lang={lang}
                      deleteLabel={t.deleteComment}
                      highlightedId={deepLinkComment?.id}
                      onDelete={(c) => void removeComment(segment, c)}
                    />
                  )}
                </div>
                {user ? (
                  <CommentComposer
                    placeholder={t.writeComment}
                    submitLabel={t.postComment}
                    submittingLabel={t.postingComment}
                    onSubmit={(body) => submitComment(segment, body, null)}
                  />
                ) : (
                  <p className="mt-4 text-sm font-semibold text-ink/60 dark:text-white/60">
                    {t.loginToComment}{" "}
                    <Link
                      href={`/login?next=${encodeURIComponent(returnPath)}`}
                      className="font-extrabold text-ice-deep hover:underline dark:text-ice-bright"
                    >
                      {t.loginToRead}
                    </Link>
                  </p>
                )}
              </section>
            )}
          </section>
        );
      })}

      {/* Infinite-scroll sentinel + tail states. */}
      <div ref={sentinelRef} aria-hidden="true" className="h-2" />
      {tail.kind === "loading" && <MascotShelfTransition label={t.loadingNextChapter} />}
      {tail.kind === "locked" && (
        <div className="mt-10">
          {lockedCard(tail.number, tail.chapterId, tail.cost, tail.mock, false)}
        </div>
      )}
      {tail.kind === "adult" && <AdultHiddenCard loginNext={returnPath} />}
      {tail.kind === "error" && (
        <div className="aks-card mt-10 px-6 py-10 text-center">
          <p role="alert" className="font-semibold text-ink/80 dark:text-white/80">{t.readerError}</p>
          <button
            type="button"
            onClick={() => {
              setTail({ kind: "idle" });
              void loadNext(tail.number);
            }}
            className="aks-btn-primary mt-5"
          >
            {t.retry}
          </button>
        </div>
      )}
      {tail.kind === "end" && (
        <section className="mt-14 text-center">
          <MascotShelfTransition label="" small />
          <h2 className="font-display text-2xl font-extrabold text-navy dark:text-white">
            {t.endOfNovelTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-md leading-relaxed text-ink/70 dark:text-white/70">
            {t.endOfNovelBody}
          </p>
          <Link href="/library" className="aks-btn-primary mt-6">
            {t.openLibrary}
          </Link>
          {recommendations.length > 0 && (
            <div className="mt-12 text-left">
              <h3 className="font-display text-xl font-extrabold text-navy dark:text-white">
                {t.recommendedNovels}
              </h3>
              {recommendationsMock && (
                <p role="status" className="mt-2 inline-block rounded-full bg-ice-soft px-3 py-1 text-xs font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                  {mockLabel}
                </p>
              )}
              <ul className="mt-4 grid grid-cols-2 gap-3 min-[375px]:gap-4 sm:grid-cols-4">
                {recommendations.map((novel) => (
                  <li key={novel.slug}>
                    <Link href={`/novel/${novel.slug}`} className="group block">
                      <span className="block overflow-hidden rounded-2xl ring-1 ring-ice-deep/10 transition group-hover:ring-ice/50 dark:ring-white/10">
                        <NovelCover
                          title={novel.title}
                          author={novel.author.displayName}
                          coverUrl={novel.coverUrl}
                          coverTone={novel.coverTone}
                        />
                      </span>
                      <span className="mt-2 line-clamp-2 block text-sm font-extrabold text-navy group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                        {novel.title}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {rewardMsg && (
        <div
          role="status"
          className="aks-fade-in fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-[72] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 break-words rounded-lg bg-navy px-5 py-2.5 text-center text-sm font-extrabold text-white ring-1 ring-white/20 dark:bg-graphite-raised dark:text-white"
        >
          {rewardMsg}
        </div>
      )}

      {activePara &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              className={`fixed inset-0 z-[70] ${paraIsSheet ? "bg-navy-deeper/55 dark:bg-black/65" : ""}`}
              onClick={() => setActivePara(null)}
            />
            <div
              ref={paraPanelRef}
              role="dialog"
              aria-modal="true"
              aria-label={t.paragraphComments}
              style={
                paraIsSheet || !paraPlacement
                  ? undefined
                  : { top: paraPlacement.top, left: paraPlacement.left, width: POPOVER_WIDTH }
              }
              className={
                paraIsSheet
                  ? "aks-modal-panel fixed inset-x-0 bottom-0 z-[71] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] min-[375px]:p-6 dark:bg-graphite-surface"
                  : "aks-modal-panel fixed z-[71] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-[10px] border border-ice-deep/10 bg-white p-6 shadow-card dark:border-white/10 dark:bg-graphite-surface"
              }
            >
              {!paraIsSheet && paraPlacement && paraPlacement.side !== "below" && (
                <span
                  aria-hidden="true"
                  style={{ top: paraPlacement.arrowTop }}
                  className={`absolute h-3.5 w-3.5 rotate-45 border-ice-deep/10 bg-white dark:border-white/10 dark:bg-graphite-surface ${
                    paraPlacement.side === "right"
                      ? "-left-[7px] border-b border-l"
                      : "-right-[7px] border-r border-t"
                  }`}
                />
              )}
              <div className="flex items-start justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-navy dark:text-white">
                  <CommentIcon className="h-5 w-5 text-ice-deep dark:text-ice-bright" />
                  {t.paragraphComments}
                  <span className="text-sm font-bold text-ink/50 dark:text-white/50">
                    (
                    {segments.find((s) => s.number === activePara.chapterNumber)
                      ?.paragraphCounts[activePara.index] ?? paraComments.length}
                    )
                  </span>
                </h2>
                <button
                  type="button"
                  aria-label={t.closeComments}
                  onClick={() => setActivePara(null)}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-xl font-bold text-ink/60 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                >
                  ×
                </button>
              </div>
              <blockquote className="mt-4 line-clamp-3 border-l-4 border-ice bg-ice-soft/60 px-4 py-3 font-reader text-[15px] italic leading-relaxed text-ink/80 dark:bg-ice/10 dark:text-white/80">
                {stripMarkup(activePara.text.trim())}
              </blockquote>
              {commentsError && (
                <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                  {t.commentError}
                </p>
              )}
              <div className="mt-5">
                {paraLoading ? (
                  <div aria-hidden="true" className="space-y-3">
                    <div className="aks-skeleton h-4 w-2/3" />
                    <div className="aks-skeleton h-4 w-1/2" />
                  </div>
                ) : paraComments.length === 0 ? (
                  <p className="text-sm font-semibold text-ink/55 dark:text-white/55">{t.noComments}</p>
                ) : (
                  <CommentList
                    comments={paraComments}
                    currentUserId={user?.id}
                    lang={lang}
                    deleteLabel={t.deleteComment}
                    highlightedId={deepLinkComment?.id}
                    onDelete={(c) => {
                      const segment = segments.find((s) => s.number === activePara.chapterNumber);
                      if (segment) void removeComment(segment, c);
                    }}
                  />
                )}
              </div>
              {user ? (
                <CommentComposer
                  placeholder={t.writeComment}
                  submitLabel={t.postComment}
                  submittingLabel={t.postingComment}
                  onSubmit={(body) => {
                    const segment = segments.find((s) => s.number === activePara.chapterNumber);
                    return segment
                      ? submitComment(segment, body, activePara.index)
                      : Promise.resolve(false);
                  }}
                />
              ) : (
                <p className="mt-4 text-sm font-semibold text-ink/60 dark:text-white/60">
                  {t.loginToComment}{" "}
                  <Link
                    href={`/login?next=${encodeURIComponent(returnPath)}`}
                    className="font-extrabold text-ice-deep hover:underline dark:text-ice-bright"
                  >
                    {t.loginToRead}
                  </Link>
                </p>
              )}
            </div>
          </>,
          document.body,
        )}
    </article>
  );
}
