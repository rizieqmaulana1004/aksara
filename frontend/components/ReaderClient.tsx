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
          className="rounded-full border border-navy/25 bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-ember hover:text-ember"
        >
          ← {t.prevChapter}
        </Link>
      ) : (
        <span />
      )}
      <Link href={`/novel/${slug}`} className="text-sm font-semibold text-ember hover:underline">
        {t.backToNovel}
      </Link>
      {next ? (
        <Link
          href={`/novel/${slug}/chapter/${next.number}`}
          className="rounded-full border border-navy/25 bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-ember hover:text-ember"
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
      <div className="py-20 text-center">
        <p className="text-ink/70">{t.loadingChapter}</p>
        {!authLoading && !user && (
          <>
            <p className="mt-2 text-ink/70">{t.loginRequired}</p>
            <Link
              href={`/login?next=${encodeURIComponent(returnPath)}`}
              className="mt-4 inline-block rounded-full bg-ember px-5 py-2.5 font-semibold text-white hover:bg-ember-deep"
            >
              {t.loginToRead}
            </Link>
          </>
        )}
      </div>
    );
  }

  if (state.kind === "loading") {
    return <p className="py-20 text-center text-ink/70">{t.loadingChapter}</p>;
  }

  if (state.kind === "error") {
    return (
      <div className="py-20 text-center">
        <p role="alert" className="text-ink/80">{t.readerError}</p>
        <button
          type="button"
          onClick={() => void loadContent()}
          className="mt-4 rounded-full bg-ember px-5 py-2.5 font-semibold text-white hover:bg-ember-deep"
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
          <p role="status" className="mb-4 rounded-md bg-ember/10 px-4 py-2 text-sm text-ember-deep">
            {t.mockNotice}
          </p>
        )}
        <div className="rounded-2xl bg-navy p-8 text-center text-white shadow-card">
          <p aria-hidden="true" className="text-4xl">🔒</p>
          <h1 className="mt-3 font-display text-2xl font-bold">{t.chapterLockedTitle}</h1>
          <p className="mt-2 text-white/80">{t.chapterLockedBody}</p>
          <p className="mt-5 text-lg">
            {t.unlockFor} <strong className="text-ember-bright">{state.cost} {t.coins}</strong>
          </p>
          <p className="mt-1 text-white/80">
            {t.yourBalance}: {balance ?? "–"} {t.coins}
          </p>
          {actionMsg && (
            <p role="alert" className="mt-4 rounded-md bg-white/10 px-4 py-2 text-sm text-ember-bright">
              {actionMsg}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void onUnlock(state.chapterId)}
              disabled={unlocking || !state.chapterId}
              className="rounded-full bg-ember px-6 py-2.5 font-semibold text-white hover:bg-ember-deep disabled:opacity-60"
            >
              {unlocking ? t.unlocking : t.unlock}
            </button>
            <button
              type="button"
              onClick={() => void onCheckIn()}
              disabled={checkingIn}
              className="rounded-full border border-white/40 px-6 py-2.5 font-semibold hover:bg-white/10 disabled:opacity-60"
            >
              {checkingIn ? t.submitting : t.checkIn}
            </button>
          </div>
          <p className="mt-4 text-xs text-white/60">{t.checkInHint}</p>
        </div>
        {nav}
      </div>
    );
  }

  const { content } = state;
  return (
    <article className="mx-auto max-w-2xl py-10">
      {state.mock && (
        <p role="status" className="mb-4 rounded-md bg-ember/10 px-4 py-2 text-sm text-ember-deep">
          {t.mockNotice}
        </p>
      )}
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-ember">
        <Link href={`/novel/${content.novel.slug}`} className="hover:underline">
          {content.novel.title}
        </Link>
      </p>
      <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-navy">
        {t.chapter} {content.chapter.number} — {content.chapter.title}
      </h1>
      <div
        className="mt-4 h-1.5 overflow-hidden rounded-full bg-navy/10"
        role="progressbar"
        aria-valuenow={scrollPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${scrollPercent}%`}
      >
        <div className="h-full bg-ember transition-all" style={{ width: `${scrollPercent}%` }} />
      </div>

      <div className="mt-8 space-y-5 text-lg leading-relaxed text-ink/90">
        {content.chunks.map((chunk, i) =>
          chunk
            .split(/\n{2,}/)
            .filter((p) => p.trim().length > 0)
            .map((paragraph, j) => <p key={`${i}-${j}`}>{paragraph.trim()}</p>),
        )}
      </div>

      <div className="mt-12 rounded-xl bg-white p-5 text-center shadow-card">
        <p className="text-sm text-ink/65">{t.finishHint}</p>
        {rewardMsg && (
          <p role="status" className="mt-2 font-semibold text-ember-deep">{rewardMsg}</p>
        )}
        <button
          type="button"
          onClick={() => void tryComplete(true)}
          className="mt-4 rounded-full bg-ember px-6 py-2.5 font-semibold text-white hover:bg-ember-deep"
        >
          {t.finishReading}
        </button>
      </div>

      {nav}
    </article>
  );
}
