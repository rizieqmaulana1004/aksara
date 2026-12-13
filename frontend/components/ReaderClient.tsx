"use client";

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
  fetchParagraphComments,
  postComment,
  sendHeartbeat,
  unlockChapter,
  type ChapterComment,
  type ChapterContent,
} from "@/lib/api";
import { LikeButton } from "@/components/LikeButton";
import { useAuth } from "@/lib/auth";
import {
  FormattedParagraph,
  formatChapterTitle,
  stripMarkup,
} from "@/lib/formatChapter";
import { useI18n } from "@/lib/i18n";
import { useLibrary } from "@/lib/library";
import { mockChapterBody, mockChapters, mockNovelBySlug, type ChapterSummary } from "@/lib/mock";

interface ReaderClientProps {
  slug: string;
  number: number;
}

type ReaderState =
  | { kind: "loading" }
  | { kind: "locked"; chapterId: string; cost: number; mock: boolean }
  | { kind: "ready"; content: ChapterContent; mock: boolean }
  | { kind: "error" };

const HEARTBEAT_INTERVAL_MS = 30_000;
const MIN_READ_SECONDS = 60;
const MIN_SCROLL_PERCENT = 80;

function currentScrollPercent(): number {
  const doc = document.documentElement;
  const total = doc.scrollHeight - window.innerHeight;
  if (total <= 0) return 100;
  return Math.min(100, Math.max(0, ((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100));
}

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
}: {
  comments: ChapterComment[];
  currentUserId?: string;
  lang: string;
  deleteLabel: string;
  onDelete: (comment: ChapterComment) => void;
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
        <li key={c.id} className="flex gap-3">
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
                  className="ml-auto min-h-[32px] rounded-full px-2 text-xs font-extrabold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  {deleteLabel}
                </button>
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
          className="aks-btn-primary !min-h-[40px] !px-5 text-sm disabled:opacity-50"
        >
          {sending ? submittingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}

export function ReaderClient({ slug, number }: ReaderClientProps) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, balance, setBalance, refreshBalance, checkIn } = useAuth();
  const { noteProgress } = useLibrary();
  const router = useRouter();

  const [state, setState] = useState<ReaderState>({ kind: "loading" });
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [rewardMsg, setRewardMsg] = useState<string | null>(null);
  const [scrollPercent, setScrollPercent] = useState(0);
  // Comments: chapter-level list + per-paragraph counts (icon badges),
  // and the paragraph popup card.
  const [chapterComments, setChapterComments] = useState<ChapterComment[]>([]);
  const [paragraphCounts, setParagraphCounts] = useState<Record<number, number>>({});
  const [commentsError, setCommentsError] = useState(false);
  const [activePara, setActivePara] = useState<{ index: number; text: string } | null>(null);
  const [paraComments, setParaComments] = useState<ChapterComment[]>([]);
  const [paraLoading, setParaLoading] = useState(false);
  const [tappedPara, setTappedPara] = useState<number | null>(null);
  // Paragraph-comment popover anchor: the clicked paragraph element and
  // its computed fixed placement (desktop side popover; mobile sheet).
  const paraAnchorRef = useRef<HTMLElement | null>(null);
  const paraPanelRef = useRef<HTMLDivElement | null>(null);
  const [paraPlacement, setParaPlacement] = useState<Placement | null>(null);
  const [paraIsSheet, setParaIsSheet] = useState(false);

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
    setParaPlacement(
      placePopover(rect, panelHeight, window.innerWidth, window.innerHeight),
    );
  }, []);

  // Reading-session refs (not state: heartbeat must not re-render the page).
  const sessionIdRef = useRef<string | undefined>(undefined);
  const heartbeatCountRef = useRef(0);
  const maxScrollRef = useRef(0);
  const startedAtRef = useRef<number>(0);
  const lastHeartbeatAtRef = useRef(0);
  const heartbeatBackoffRef = useRef(false);
  const completeAttemptedRef = useRef(false);
  const completeInFlightRef = useRef(false);

  const returnPath = `/novel/${slug}/chapter/${number}`;

  // Require login.
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(returnPath)}`);
    }
  }, [authLoading, user, router, returnPath]);

  const loadContent = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const content = await fetchChapterContent(slug, number);
      setState({ kind: "ready", content, mock: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.data.error === "chapter_locked") {
        setState({
          kind: "locked",
          chapterId: String(err.data.chapter_id ?? ""),
          cost: Number(err.data.unlock_cost_coins ?? 0),
          mock: false,
        });
        void refreshBalance();
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(returnPath)}`);
        return;
      }
      if (err instanceof ApiError) {
        setState({ kind: "error" });
        return;
      }
      // Network failure (API down): mock fallback for seed chapters so the
      // reader UI still renders offline. Locked mock chapters show the
      // unlock panel; unlock/heartbeat will fail gracefully until the API
      // is back.
      const novel = mockNovelBySlug(slug);
      const body = mockChapterBody(slug, number);
      const summary = mockChapters(slug).find((c) => c.number === number);
      if (novel && body && summary) {
        if (summary.isLocked) {
          setState({ kind: "locked", chapterId: summary.id, cost: summary.unlockCostCoins, mock: true });
        } else {
          setState({
            kind: "ready",
            mock: true,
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
          });
        }
        return;
      }
      setState({ kind: "error" });
    }
  }, [slug, number, refreshBalance, router, returnPath]);

  useEffect(() => {
    if (!authLoading && user) void loadContent();
  }, [authLoading, user, loadContent]);

  // Reading progress (Maulana, 2026-12-13): opening a chapter records it
  // as the last-read position for Library. Fire-and-forget, once per
  // chapter, only when logged in; percent omitted so reopening a chapter
  // never resets recorded progress.
  const progressNotedRef = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading || !user) return;
    const key = `${slug}/${number}`;
    if (progressNotedRef.current === key) return;
    progressNotedRef.current = key;
    noteProgress(slug, number);
  }, [authLoading, user, slug, number, noteProgress]);

  useEffect(() => {
    let cancelled = false;
    void fetchChapterList(slug).then((list) => {
      if (!cancelled) setChapters(list);
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const tryComplete = useCallback(
    async (manual: boolean) => {
      const sessionId = sessionIdRef.current;
      if (!sessionId || completeInFlightRef.current) return;
      const elapsedSeconds = (Date.now() - startedAtRef.current) / 1000;
      const eligible =
        maxScrollRef.current >= MIN_SCROLL_PERCENT &&
        elapsedSeconds >= MIN_READ_SECONDS &&
        heartbeatCountRef.current >= 2;
      if (!eligible) {
        if (manual) setRewardMsg(t.finishHint);
        return;
      }
      if (!manual && completeAttemptedRef.current) return;
      completeAttemptedRef.current = true;
      completeInFlightRef.current = true;
      try {
        const result = await completeReading(sessionId);
        if (typeof result.balance === "number") setBalance(result.balance);
        setRewardMsg(
          result.rewarded
            ? `${t.rewardEarned}: +${result.amount ?? 0} ${t.coins}`
            : `${t.rewardNone}${result.reason ? ` (${result.reason})` : ""}`,
        );
      } catch {
        if (manual) setRewardMsg(t.readerError);
        // Auto-complete failure: allow a later manual retry via Finish.
        completeAttemptedRef.current = false;
      } finally {
        completeInFlightRef.current = false;
      }
    },
    [setBalance, t],
  );

  // Heartbeat + scroll tracking while content is on screen.
  const readyChapterId = state.kind === "ready" ? state.content.chapter.id : null;
  useEffect(() => {
    if (!readyChapterId) return;
    if (startedAtRef.current === 0) startedAtRef.current = Date.now();

    const updateScroll = () => {
      const pct = currentScrollPercent();
      if (pct > maxScrollRef.current) {
        maxScrollRef.current = pct;
        setScrollPercent(Math.round(pct));
      }
    };
    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });

    let cancelled = false;
    const heartbeat = async () => {
      if (cancelled || heartbeatBackoffRef.current) return;
      // Never send more often than the 30s cadence (initial call excepted
      // by lastHeartbeatAtRef starting at 0); avoids self-inflicted 429s
      // on remounts/refetches.
      if (Date.now() - lastHeartbeatAtRef.current < HEARTBEAT_INTERVAL_MS - 5_000) return;
      lastHeartbeatAtRef.current = Date.now();
      try {
        const result = await sendHeartbeat({
          sessionId: sessionIdRef.current,
          chapterId: readyChapterId,
          scrollPercent: maxScrollRef.current,
        });
        sessionIdRef.current = result.sessionId;
        heartbeatCountRef.current = result.heartbeatCount;
        if (result.maxScrollPercent > maxScrollRef.current) {
          maxScrollRef.current = result.maxScrollPercent;
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) {
          // Too fast: skip the next beat entirely instead of spamming.
          heartbeatBackoffRef.current = true;
          window.setTimeout(() => {
            heartbeatBackoffRef.current = false;
          }, HEARTBEAT_INTERVAL_MS);
        }
        // Other failures (e.g. API down in mock mode) are non-fatal:
        // reading continues, next interval retries.
      }
    };

    void heartbeat(); // initial heartbeat on content load
    const heartbeatTimer = window.setInterval(() => void heartbeat(), HEARTBEAT_INTERVAL_MS);
    const completeTimer = window.setInterval(() => void tryComplete(false), 5_000);

    return () => {
      cancelled = true;
      window.removeEventListener("scroll", updateScroll);
      window.clearInterval(heartbeatTimer);
      window.clearInterval(completeTimer);
    };
  }, [readyChapterId, tryComplete]);

  // Load chapter comments + paragraph counts once content is ready
  // (real API only; mock mode has no comment backend).
  const commentsChapterId =
    state.kind === "ready" && !state.mock ? state.content.chapter.id : null;
  useEffect(() => {
    if (!commentsChapterId) return;
    let cancelled = false;
    fetchChapterComments(commentsChapterId)
      .then(({ comments, paragraphCounts: counts }) => {
        if (cancelled) return;
        setChapterComments(comments);
        setParagraphCounts(counts);
        setCommentsError(false);
      })
      .catch(() => {
        if (!cancelled) setCommentsError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [commentsChapterId]);

  // Esc closes the paragraph comment popup; scroll/resize keep the
  // popover glued to its paragraph (fixed positioning + live rect).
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

  // Panel height changes as comments load: re-clamp once rendered.
  useEffect(() => {
    if (activePara) recomputeParaPlacement();
  }, [activePara, paraComments, paraLoading, recomputeParaPlacement]);

  async function openParagraphComments(
    index: number,
    text: string,
    anchorEl: HTMLElement | null,
  ) {
    if (!commentsChapterId) return;
    paraAnchorRef.current = anchorEl;
    // Compute placement synchronously so the first paint is already
    // anchored (no flash at a default position).
    if (anchorEl && window.innerWidth >= 640) {
      setParaIsSheet(false);
      setParaPlacement(
        placePopover(
          anchorEl.getBoundingClientRect(),
          440,
          window.innerWidth,
          window.innerHeight,
        ),
      );
    } else {
      setParaIsSheet(true);
      setParaPlacement(null);
    }
    setActivePara({ index, text });
    setParaComments([]);
    setParaLoading(true);
    try {
      setParaComments(await fetchParagraphComments(commentsChapterId, index));
    } catch {
      setCommentsError(true);
    } finally {
      setParaLoading(false);
    }
  }

  async function submitComment(
    body: string,
    paragraphIndex: number | null,
  ): Promise<boolean> {
    if (!commentsChapterId) return false;
    try {
      const created = await postComment({
        chapterId: commentsChapterId,
        body,
        paragraphIndex,
      });
      if (paragraphIndex == null) {
        setChapterComments((prev) => [...prev, created]);
      } else {
        setParaComments((prev) => [...prev, created]);
        setParagraphCounts((prev) => ({
          ...prev,
          [paragraphIndex]: (prev[paragraphIndex] ?? 0) + 1,
        }));
      }
      setCommentsError(false);
      return true;
    } catch {
      setCommentsError(true);
      return false;
    }
  }

  async function removeComment(comment: ChapterComment) {
    if (!commentsChapterId) return;
    try {
      await deleteComment(commentsChapterId, comment.id);
      if (comment.paragraphIndex == null) {
        setChapterComments((prev) => prev.filter((c) => c.id !== comment.id));
      } else {
        const idx = comment.paragraphIndex;
        setParaComments((prev) => prev.filter((c) => c.id !== comment.id));
        setParagraphCounts((prev) => ({
          ...prev,
          [idx]: Math.max(0, (prev[idx] ?? 1) - 1),
        }));
      }
    } catch {
      setCommentsError(true);
    }
  }

  async function onUnlock(chapterId: string) {
    setUnlocking(true);
    setActionMsg(null);
    try {
      const result = await unlockChapter(chapterId);
      setBalance(result.balance);
      // Reset reading session for the freshly unlocked chapter.
      sessionIdRef.current = undefined;
      heartbeatCountRef.current = 0;
      maxScrollRef.current = 0;
      startedAtRef.current = 0;
      lastHeartbeatAtRef.current = 0;
      completeAttemptedRef.current = false;
      await loadContent();
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setActionMsg(`${t.insufficient} (${Number(err.data.cost ?? 0)} ${t.coins})`);
        void refreshBalance();
      } else {
        setActionMsg(t.readerError);
      }
    } finally {
      setUnlocking(false);
    }
  }

  async function onCheckIn() {
    setCheckingIn(true);
    setActionMsg(null);
    try {
      const result = await checkIn();
      setActionMsg(
        result.granted > 0 ? `${t.checkInDone}: +${result.granted} ${t.coins}` : t.checkInAlready,
      );
    } catch {
      setActionMsg(t.readerError);
    } finally {
      setCheckingIn(false);
    }
  }

  const prev = chapters.filter((c) => c.number < number).at(-1);
  const next = chapters.find((c) => c.number > number);

  const nav = (
    <nav aria-label="Chapter" className="mt-10 flex flex-wrap items-center justify-between gap-3">
      {prev ? (
        <Link
          href={`/novel/${slug}/chapter/${prev.number}`}
          className="aks-btn-secondary !px-4 text-sm"
        >
          ← {t.prevChapter}
        </Link>
      ) : (
        <span />
      )}
      <Link href={`/novel/${slug}`} className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-extrabold text-ice-deep dark:text-ice-bright transition hover:bg-ice-soft dark:hover:bg-ice/15">
        {t.backToNovel}
      </Link>
      {next ? (
        <Link
          href={`/novel/${slug}/chapter/${next.number}`}
          className="aks-btn-secondary !px-4 text-sm"
        >
          {t.nextChapter} →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );

  if (authLoading || (!user && state.kind === "loading")) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <div aria-hidden="true" className="aks-skeleton mx-auto h-3 w-40" />
        <div aria-hidden="true" className="aks-skeleton mx-auto mt-4 h-3 w-64" />
        <p className="mt-6 font-semibold text-ink/65 dark:text-white/65">{t.loadingChapter}</p>
        {!authLoading && !user && (
          <>
            <p className="mt-2 text-ink/70 dark:text-white/70">{t.loginRequired}</p>
            <Link
              href={`/login?next=${encodeURIComponent(returnPath)}`}
              className="aks-btn-primary mt-5"
            >
              {t.loginToRead}
            </Link>
          </>
        )}
      </div>
    );
  }

  if (state.kind === "loading") {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <div aria-hidden="true" className="aks-skeleton mx-auto h-3 w-40" />
        <div aria-hidden="true" className="aks-skeleton mx-auto mt-4 h-3 w-64" />
        <p className="mt-6 font-semibold text-ink/65 dark:text-white/65">{t.loadingChapter}</p>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="aks-card mx-auto my-16 max-w-lg px-6 py-14 text-center">
        <p aria-hidden="true" className="font-display text-5xl text-navy/20 dark:text-white/20">❦</p>
        <p role="alert" className="mt-4 font-semibold text-ink/80 dark:text-white/80">{t.readerError}</p>
        <button
          type="button"
          onClick={() => void loadContent()}
          className="aks-btn-primary mt-5"
        >
          {t.retry}
        </button>
        {nav}
      </div>
    );
  }

  if (state.kind === "locked") {
    return (
      <div className="mx-auto max-w-xl py-14">
        {state.mock && (
          <p role="status" className="mb-5 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright">
            {t.mockNotice}
          </p>
        )}
        <div className="relative overflow-hidden rounded-3xl bg-white ring-1 ring-ice-deep/15 dark:bg-graphite dark:ring-white/10 p-6 text-center text-ink dark:text-white shadow-lift sm:p-10">
          <p aria-hidden="true" className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ice-soft dark:bg-white/10 text-3xl ring-1 ring-ice-deep/20 dark:ring-white/25">🔒</p>
          <h1 className="relative mt-4 font-display text-3xl font-extrabold">{t.chapterLockedTitle}</h1>
          <p className="relative mt-2 leading-relaxed text-ink/80 dark:text-white/80">{t.chapterLockedBody}</p>
          <p className="relative mt-6 text-lg">
            {t.unlockFor} <strong className="font-display text-2xl font-extrabold text-ice-deep dark:text-ice-bright">{state.cost} {t.coins}</strong>
          </p>
          <p className="relative mt-1 font-semibold text-ink/80 dark:text-white/80">
            {t.yourBalance}: {balance ?? "–"} {t.coins}
          </p>
          {actionMsg && (
            <p role="alert" className="relative mt-4 rounded-2xl bg-ice-soft dark:bg-white/10 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright ring-1 ring-ice-deep/20 dark:ring-white/15">
              {actionMsg}
            </p>
          )}
          <div className="relative mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={() => void onUnlock(state.chapterId)}
              disabled={unlocking || !state.chapterId}
              className="aks-btn-primary w-full !px-6 sm:w-auto"
            >
              {unlocking ? t.unlocking : t.unlock}
            </button>
            <button
              type="button"
              onClick={() => void onCheckIn()}
              disabled={checkingIn}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-ice-soft dark:bg-white/10 px-6 font-bold ring-1 ring-ice-deep/20 dark:ring-white/40 transition hover:bg-ice/25 dark:hover:bg-white/20 active:scale-[0.98] disabled:opacity-60 sm:w-auto"
            >
              {checkingIn ? t.submitting : t.checkIn}
            </button>
          </div>
          <p className="relative mt-5 text-xs font-semibold text-ink/60 dark:text-white/60">{t.checkInHint}</p>
        </div>
        {nav}
      </div>
    );
  }

  const { content } = state;
  // Flattened rendered paragraphs; the index is the paragraph anchor
  // comments attach to (backend validates against the same split).
  const paragraphs = content.chunks.flatMap((chunk) =>
    chunk.split(/\n{2,}/).filter((p) => p.trim().length > 0),
  );
  return (
    <article className="mx-auto max-w-2xl py-10 sm:py-14">
      {state.mock && (
        <p role="status" className="mb-5 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright">
          {t.mockNotice}
        </p>
      )}
      <p className="text-center text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
        <Link href={`/novel/${content.novel.slug}`} className="hover:underline">
          {content.novel.title}
        </Link>
      </p>
      <h1 className="mt-3 text-center font-display text-[28px] font-extrabold leading-[1.15] tracking-tight text-navy dark:text-white text-balance sm:text-4xl">
        {formatChapterTitle(
          content.chapter.chapterLabel,
          content.chapter.number,
          content.chapter.title,
        )}
      </h1>
      <div
        className="mx-auto mt-7 h-1.5 max-w-sm overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
        role="progressbar"
        aria-valuenow={scrollPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${scrollPercent}%`}
      >
        <div className="h-full rounded-full bg-ice transition-all" style={{ width: `${scrollPercent}%` }} />
      </div>

      {/* Paragraphs render exactly as the author wrote them — no drop
          cap, line breaks preserved (Maulana, 2026-12-13). Hover/tap a
          paragraph to reveal its comment icon; the badge counts that
          paragraph's comments. */}
      <div className="mt-10 space-y-6 font-reader text-lg leading-[1.85] text-ink/92 dark:text-white/92 sm:text-xl sm:leading-[1.9]">
        {paragraphs.map((paragraph, index) => {
          const count = paragraphCounts[index] ?? 0;
          const revealed = tappedPara === index || count > 0;
          return (
            <div
              key={index}
              data-para={index}
              className={`group relative rounded-2xl transition-colors duration-200 ${
                activePara?.index === index
                  ? "bg-ice-soft/70 dark:bg-ice/10"
                  : ""
              }`}
            >
              <div
                onClick={() =>
                  setTappedPara((prev) => (prev === index ? null : index))
                }
              >
                <FormattedParagraph text={paragraph} className="pr-10" />
              </div>
              {!state.mock && (
                <button
                  type="button"
                  aria-label={`${t.commentOnParagraph}${count > 0 ? ` (${count} ${t.commentsCount})` : ""}`}
                  onClick={(e) =>
                    void openParagraphComments(
                      index,
                      paragraph,
                      e.currentTarget.closest<HTMLElement>("[data-para]"),
                    )
                  }
                  className={`absolute right-0 top-1 flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-full px-2 font-sans text-xs font-extrabold transition duration-200 hover:bg-ice-soft hover:text-ice-deep focus-visible:opacity-100 dark:hover:bg-ice/15 dark:hover:text-ice-bright ${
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

      <div className="aks-card mt-14 p-6 text-center sm:p-8">
        <p aria-hidden="true" className="font-display text-2xl text-ice">❦</p>
        <p className="mt-2 text-sm font-semibold text-ink/65 dark:text-white/65">{t.finishHint}</p>
        {rewardMsg && (
          <p role="status" className="mt-3 font-extrabold text-ice-deep dark:text-ice-bright">{rewardMsg}</p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void tryComplete(true)}
            className="aks-btn-primary !px-6"
          >
            {t.finishReading}
          </button>
          <LikeButton
            slug={content.novel.slug}
            initialLikes={content.novel.likesCount}
            initialLiked={content.novel.likedByMe}
          />
        </div>
      </div>

      {!state.mock && (
        <section aria-label={t.commentsTitle} className="aks-card mt-8 p-6 sm:p-8">
          <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-navy dark:text-white">
            <CommentIcon className="h-5 w-5 text-ice-deep dark:text-ice-bright" />
            {t.commentsTitle}
            <span className="text-sm font-bold text-ink/50 dark:text-white/50">
              ({chapterComments.length})
            </span>
          </h2>
          {commentsError && (
            <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
              {t.commentError}
            </p>
          )}
          <div className="mt-5">
            {chapterComments.length === 0 ? (
              <p className="text-sm font-semibold text-ink/55 dark:text-white/55">
                {t.noComments}
              </p>
            ) : (
              <CommentList
                comments={chapterComments}
                currentUserId={user?.id}
                lang={lang}
                deleteLabel={t.deleteComment}
                onDelete={(c) => void removeComment(c)}
              />
            )}
          </div>
          {user ? (
            <CommentComposer
              placeholder={t.writeComment}
              submitLabel={t.postComment}
              submittingLabel={t.postingComment}
              onSubmit={(body) => submitComment(body, null)}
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

      {nav}

      {activePara &&
        createPortal(
          <>
            {/* Click-catcher: dim only for the mobile sheet; desktop
                popover keeps the paragraph visible beside it. */}
            <div
              aria-hidden="true"
              className={`fixed inset-0 z-[70] ${
                paraIsSheet ? "bg-navy-deeper/50 backdrop-blur-sm" : ""
              }`}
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
                  : {
                      top: paraPlacement.top,
                      left: paraPlacement.left,
                      width: POPOVER_WIDTH,
                    }
              }
              className={
                paraIsSheet
                  ? "aks-modal-panel fixed inset-x-0 bottom-0 z-[71] max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-6 shadow-lift dark:bg-graphite-surface"
                  : "aks-modal-panel fixed z-[71] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-3xl border border-ice-deep/10 bg-white p-6 shadow-lift dark:border-white/10 dark:bg-graphite-surface"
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
                  ({paragraphCounts[activePara.index] ?? paraComments.length})
                </span>
              </h2>
              <button
                type="button"
                aria-label={t.closeComments}
                onClick={() => setActivePara(null)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-xl font-bold text-ink/60 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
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
                <p className="text-sm font-semibold text-ink/55 dark:text-white/55">
                  {t.noComments}
                </p>
              ) : (
                <CommentList
                  comments={paraComments}
                  currentUserId={user?.id}
                  lang={lang}
                  deleteLabel={t.deleteComment}
                  onDelete={(c) => void removeComment(c)}
                />
              )}
            </div>
            {user ? (
              <CommentComposer
                placeholder={t.writeComment}
                submitLabel={t.postComment}
                submittingLabel={t.postingComment}
                onSubmit={(body) => submitComment(body, activePara.index)}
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
