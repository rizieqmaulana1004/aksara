"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  completeReading,
  fetchChapterContent,
  fetchChapterList,
  sendHeartbeat,
  unlockChapter,
  type ChapterContent,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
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

export function ReaderClient({ slug, number }: ReaderClientProps) {
  const { t } = useI18n();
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
              novel: { slug: novel.slug, title: novel.title, language: novel.language },
              chapter: {
                id: summary.id,
                number: summary.number,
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
  return (
    <article className="animate-fade-up mx-auto max-w-2xl py-10 sm:py-14">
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
        {t.chapter} {content.chapter.number} — {content.chapter.title}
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

      <div className="mt-10 space-y-6 font-reader text-lg leading-[1.85] text-ink/92 dark:text-white/92 sm:text-xl sm:leading-[1.9]">
        {content.chunks.map((chunk, i) =>
          chunk
            .split(/\n{2,}/)
            .filter((p) => p.trim().length > 0)
            .map((paragraph, j) => (
              <p key={`${i}-${j}`} className={i === 0 && j === 0 ? "reader-dropcap" : undefined}>
                {paragraph.trim()}
              </p>
            )),
        )}
      </div>

      <div className="aks-card mt-14 p-6 text-center sm:p-8">
        <p aria-hidden="true" className="font-display text-2xl text-ice">❦</p>
        <p className="mt-2 text-sm font-semibold text-ink/65 dark:text-white/65">{t.finishHint}</p>
        {rewardMsg && (
          <p role="status" className="mt-3 font-extrabold text-ice-deep dark:text-ice-bright">{rewardMsg}</p>
        )}
        <button
          type="button"
          onClick={() => void tryComplete(true)}
          className="aks-btn-primary mt-5 !px-6"
        >
          {t.finishReading}
        </button>
      </div>

      {nav}
    </article>
  );
}
