"use client";

// Novel like button (Maulana, 2026-12-13): heart + count, optimistic
// toggle with rollback on error, pop animation on like. Logged-out
// clicks go to login (returning to the current page). A session-level
// cache keeps the count/liked state consistent when the same novel is
// shown again (e.g. quick-view reopened after liking in the modal)
// even though the underlying list data is stale.
//
// Rating display is like-based: (likes/readers)*5 on a 5-point scale
// (92% -> 4.6), supplied as like_rating / rating_percent on novels.

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { setNovelLike } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import { likeRatingOf } from "@/lib/mock";

export { likeRatingOf };

export function HeartIcon({
  filled = false,
  className = "h-5 w-5",
}: {
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3.4 1-4.5 2.5C10.9 4 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z" />
    </svg>
  );
}

/** "4.6" for the like rating, or null when it should be hidden. */
export function formatLikeRating(novel: {
  likeRating: number | null;
  ratingPercent: number | null;
}): string | null {
  const rating = likeRatingOf(novel);
  return rating === null ? null : rating.toFixed(1);
}

/** "92" / "91.7" — percent with at most one decimal. */
export function formatRatingPercent(percent: number): string {
  return String(Number.parseFloat(percent.toFixed(1)));
}

const likeCache = new Map<string, { likesCount: number; likedByMe: boolean }>();

export function LikeButton({
  slug,
  initialLikes,
  initialLiked,
  className = "",
}: {
  slug: string;
  initialLikes: number;
  initialLiked: boolean;
  className?: string;
}) {
  const { t, lang } = useI18n();
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Cache is per-user: likedByMe must never leak across accounts
  // sharing one browser session.
  const cacheKey = `${user?.id ?? "anon"}:${slug}`;
  const cached = likeCache.get(cacheKey);
  const [likes, setLikes] = useState(cached?.likesCount ?? initialLikes);
  const [liked, setLiked] = useState(cached?.likedByMe ?? initialLiked);
  useEffect(() => {
    const entry = likeCache.get(cacheKey);
    setLikes(entry?.likesCount ?? initialLikes);
    setLiked(entry?.likedByMe ?? initialLiked);
    // Only re-sync when the account (or novel) changes, not on every
    // stale list-data re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [popKey, setPopKey] = useState(0);

  async function onToggle() {
    if (busy) return;
    if (!loading && !user) {
      router.push(`/login?next=${encodeURIComponent(pathname ?? "/")}`);
      return;
    }
    const nextLiked = !liked;
    const prevLikes = likes;
    const prevLiked = liked;
    // Optimistic update; rolled back if the API call fails.
    setLiked(nextLiked);
    setLikes(Math.max(0, prevLikes + (nextLiked ? 1 : -1)));
    if (nextLiked) setPopKey((k) => k + 1);
    setError(false);
    setBusy(true);
    try {
      const result = await setNovelLike(slug, nextLiked);
      setLikes(result.likesCount);
      setLiked(result.likedByMe);
      likeCache.set(cacheKey, result);
    } catch {
      setLikes(prevLikes);
      setLiked(prevLiked);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={`inline-flex flex-col items-start gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => void onToggle()}
        disabled={busy}
        aria-pressed={liked}
        aria-label={`${liked ? t.likedNovel : t.likeNovel} — ${t.likesCount.replace("{count}", String(likes))}`}
        title={!user && !loading ? t.likeLoginPrompt : liked ? t.likedNovel : t.likeNovel}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-extrabold ring-1 transition duration-200 active:scale-[0.97] disabled:opacity-60 ${
          liked
            ? "bg-rose-50 text-rose-600 ring-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/40"
            : "bg-white text-ink/75 ring-ice-deep/25 hover:text-rose-600 hover:ring-rose-300 dark:bg-graphite-surface dark:text-white/75 dark:ring-white/20 dark:hover:text-rose-300"
        }`}
      >
        <span key={popKey} className={popKey > 0 && liked ? "aks-coin-pop inline-flex" : "inline-flex"}>
          <HeartIcon filled={liked} className="h-5 w-5" />
        </span>
        {formatCount(likes, lang)}
        <span className="font-bold">{liked ? t.likedNovel : t.likesLabel}</span>
      </button>
      {error && (
        <span role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
          {t.likeError}
        </span>
      )}
    </span>
  );
}
