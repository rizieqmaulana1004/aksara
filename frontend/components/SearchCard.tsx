"use client";

// Search dropdown (Maulana, 2026-12-13): the top bar keeps only a
// magnifier icon; clicking it (or Ctrl/Cmd+K) opens this compact
// panel anchored under the top bar, same family as the notification
// and profile dropdowns (~400px, internal scroll, click-outside/Esc
// closes). Empty query shows search
// history (localStorage), most-searched terms (backend aggregation),
// recommendations (popular novels), and popular genres. Typing swaps
// the sections for live results; Enter opens the full results grid on
// the homepage (?q=...). Flat ice blue / graphite, no gradients.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { NovelCover } from "@/components/NovelCover";
import {
  fetchPopularSearches,
  fetchRecommendedNovels,
  logSearch,
  searchNovels,
  type PopularSearch,
} from "@/lib/api";
import { genreLabel, useI18n } from "@/lib/i18n";
import type { Novel } from "@/lib/mock";
import { tagLabel } from "@/lib/tags";
import { useGenreOptions } from "@/lib/useGenreOptions";

const HISTORY_KEY = "novelovia-search-history";
const HISTORY_MAX = 8;

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, HISTORY_MAX)
      : [];
  } catch {
    return [];
  }
}

function saveHistory(items: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)));
  } catch {
    // Storage unavailable: history simply does not persist.
  }
}

/* ---------- small flat icons ---------- */

function Icon({ path, className = "h-5 w-5" }: { path: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0`}
    >
      {path}
    </svg>
  );
}

const ICON = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  // Lucide "flame": outer flame with the inner tongue — the previous
  // single smooth outline read as a water droplet at small sizes.
  flame: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
  star: (
    <path
      fill="currentColor"
      stroke="none"
      d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z"
    />
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
} as const;

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/50 dark:text-white/50">
        {children}
      </h3>
      {action}
    </div>
  );
}

export function SearchCard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  // Admin-managed genres (GET /tags facet "genre", DB labels),
  // fetched when the card opens; canonical list as fallback.
  const genreOptions = useGenreOptions(open);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Novel[]>([]);
  const [resultsMock, setResultsMock] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [history, setHistory] = useState<string[]>([]);
  const [popular, setPopular] = useState<PopularSearch[]>([]);
  const [recommended, setRecommended] = useState<Novel[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);

  // On open: fresh query, load sections, autofocus, lock scroll, Esc.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults([]);
    setActive(-1);
    setHistory(loadHistory());
    let cancelled = false;
    void fetchPopularSearches().then((p) => {
      if (!cancelled) setPopular(p);
    });
    void fetchRecommendedNovels().then((n) => {
      if (!cancelled) setRecommended(n);
    });
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 60);
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  // Debounced live results (backend `q` filter, mock fallback in api.ts).
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setResultsMock(false);
      setSearchError(false);
      setLoading(false);
      setActive(-1);
      return;
    }
    setLoading(true);
    setSearchError(false);
    const seq = ++seqRef.current;
    const timer = setTimeout(() => {
      searchNovels(q)
        .then(({ novels, mock }) => {
          if (seqRef.current !== seq) return;
          setResults(novels);
          setResultsMock(mock);
          setActive(novels.length > 0 ? 0 : -1);
        })
        .catch(() => {
          if (seqRef.current !== seq) return;
          setResults([]);
          setResultsMock(false);
          setSearchError(true);
        })
        .finally(() => {
          if (seqRef.current === seq) setLoading(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  if (!open) return null;

  const typing = query.trim().length > 0;

  function remember(q: string) {
    const term = q.trim();
    if (!term) return;
    const next = [
      term,
      ...loadHistory().filter((h) => h.toLowerCase() !== term.toLowerCase()),
    ].slice(0, HISTORY_MAX);
    saveHistory(next);
    setHistory(next);
    logSearch(term);
  }

  /** Submit a search: history + backend log + homepage results grid. */
  function commitSearch(q: string) {
    const term = q.trim();
    if (!term) return;
    remember(term);
    onClose();
    router.push(`/?q=${encodeURIComponent(term)}`);
  }

  function openNovel(novel: Novel, fromQuery: boolean) {
    if (fromQuery) remember(query);
    onClose();
    router.push(`/novel/${novel.slug}`);
  }

  function removeHistory(term: string) {
    const next = history.filter((h) => h !== term);
    saveHistory(next);
    setHistory(next);
  }

  function clearHistory() {
    saveHistory([]);
    setHistory([]);
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (typing && results.length > 0 && active >= 0) openNovel(results[active], true);
      else commitSearch(query);
    }
  }

  const rowClass = (isActive: boolean) =>
    `flex min-h-[56px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition ${
      isActive ? "bg-ice-soft dark:bg-ice/15" : "hover:bg-ice-soft/60 dark:hover:bg-white/5"
    }`;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-label={t.searchLabel}>
      {/* Click-outside layer: transparent, like the other dropdowns. */}
      <button
        type="button"
        aria-label={t.searchClose}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default"
      />
      <div className="pointer-events-none relative flex justify-end px-3 sm:px-4">
        <div className="aks-dropdown pointer-events-auto mt-[60px] flex max-h-[min(70dvh,560px)] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-[10px] bg-white shadow-card ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15">
          {/* Input row */}
          <div className="flex items-center gap-2 border-b border-ice-deep/10 px-4 py-3 dark:border-white/10">
            <span className="text-ice-deep dark:text-ice-bright">
              <Icon path={ICON.search} />
            </span>
            <label className="sr-only" htmlFor="novelovia-search">
              {t.searchLabel}
            </label>
            <input
              ref={inputRef}
              id="novelovia-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={t.searchPlaceholder}
              role="combobox"
              aria-expanded={typing}
              aria-controls="novelovia-search-results"
              aria-activedescendant={active >= 0 ? `novelovia-search-opt-${active}` : undefined}
              autoComplete="off"
              className="min-h-[44px] min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none placeholder:font-medium placeholder:text-ink/45 dark:text-white dark:placeholder:text-white/45"
            />
            {query && (
              <button
                type="button"
                aria-label={t.searchClear}
                onClick={() => setQuery("")}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink/60 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <Icon path={ICON.close} className="h-4 w-4" />
              </button>
            )}
            <kbd
              aria-hidden="true"
              className="hidden shrink-0 rounded-md bg-ice-soft px-1.5 py-0.5 text-[11px] font-bold text-ink/55 ring-1 ring-ice-deep/15 dark:bg-white/10 dark:text-white/55 dark:ring-white/15 sm:block"
            >
              ESC
            </kbd>
          </div>

          {/* Body: live results while typing, discovery sections otherwise */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {typing ? (
              <div id="novelovia-search-results" role="listbox" aria-label={t.searchLabel}>
                {loading && results.length === 0 ? (
                  <p role="status" className="px-3 py-3 text-sm font-semibold text-ink/60 dark:text-white/60">
                    {t.searchSearching}
                  </p>
                ) : searchError ? (
                  <p role="alert" className="px-3 py-3 text-sm font-semibold text-red-700 dark:text-red-300">
                    {t.searchError}
                  </p>
                ) : results.length === 0 ? (
                  <p className="px-3 py-3 text-sm font-semibold text-ink/60 dark:text-white/60">
                    {t.searchEmpty}
                  </p>
                ) : (
                  <>
                    {resultsMock && (
                      <p role="status" className="mx-1 mb-2 rounded-xl bg-ice-soft px-3 py-2 text-[13px] font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                        {t.mockNotice}
                      </p>
                    )}
                    {results.map((novel, i) => (
                      <button
                        key={novel.id}
                        id={`novelovia-search-opt-${i}`}
                        type="button"
                        role="option"
                        aria-selected={i === active}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => openNovel(novel, true)}
                        className={rowClass(i === active)}
                      >
                        <NovelCover
                          title={novel.title}
                          author={novel.author.displayName}
                          genre={genreLabel(t, novel.genre)}
                          coverUrl={novel.coverUrl}
                          coverTone={novel.coverTone}
                          bare
                          compact
                          className="aspect-[3/4] w-10 shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-ink dark:text-white">
                            {novel.title}
                          </span>{" "}
                          <span className="block truncate text-[13px] font-semibold text-ink/60 dark:text-white/60">
                            {`${novel.author.displayName} · ${genreLabel(t, novel.genre)}`}
                          </span>
                        </span>
                        {formatLikeRating(novel) !== null && (
                          <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-ink/70 dark:text-white/70">
                            <HeartIcon filled className="h-3.5 w-3.5 text-ice-deep dark:text-ice-bright" />
                            {formatLikeRating(novel)}
                          </span>
                        )}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => commitSearch(query)}
                      className="mt-1 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ice-soft px-3 text-sm font-bold text-ice-deep transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright dark:hover:bg-ice/25"
                    >
                      {t.searchSeeAll}
                      <Icon path={ICON.arrow} className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {history.length > 0 && (
                  <section aria-label={t.searchHistory}>
                    <SectionTitle
                      action={
                        <button
                          type="button"
                          onClick={clearHistory}
                          className="min-h-[44px] rounded-md px-2 text-[12px] font-bold text-ink/55 transition hover:text-ice-deep dark:text-white/55 dark:hover:text-ice-bright"
                        >
                          {t.searchHistoryClear}
                        </button>
                      }
                    >
                      {t.searchHistory}
                    </SectionTitle>
                    <ul className="mt-1">
                      {history.map((term) => (
                        <li key={term} className="flex items-center">
                          <button
                            type="button"
                            onClick={() => commitSearch(term)}
                            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left text-[15px] font-semibold text-ink/85 transition hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/5 dark:hover:text-ice-bright"
                          >
                            <span className="text-ink/40 dark:text-white/40">
                              <Icon path={ICON.clock} className="h-[18px] w-[18px]" />
                            </span>
                            <span className="truncate">{term}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.searchHistoryRemove}: ${term}`}
                            onClick={() => removeHistory(term)}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink/45 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                          >
                            <Icon path={ICON.close} className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {popular.length > 0 && (
                  <section aria-label={t.searchPopular}>
                    <SectionTitle>{t.searchPopular}</SectionTitle>
                    <ol className="mt-1 grid sm:grid-cols-2">
                      {popular.map((item, i) => (
                        <li key={item.query}>
                          <button
                            type="button"
                            onClick={() => commitSearch(item.query)}
                            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 text-left transition hover:bg-ice-soft/70 dark:hover:bg-white/5"
                          >
                            <span
                              aria-hidden="true"
                              className={`w-5 shrink-0 text-center text-sm font-extrabold ${
                                i < 3
                                  ? "text-ice-deep dark:text-ice-bright"
                                  : "text-ink/40 dark:text-white/40"
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink/85 dark:text-white/85">
                              {item.query}
                            </span>
                            {i < 3 && (
                              <span className="text-ice-deep dark:text-ice-bright">
                                <Icon path={ICON.flame} className="h-4 w-4" />
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {recommended.length > 0 && (
                  <section aria-label={t.searchRecommended}>
                    <SectionTitle>{t.searchRecommended}</SectionTitle>
                    <div className="mt-1">
                      {recommended.map((novel) => (
                        <button
                          key={novel.id}
                          type="button"
                          onClick={() => openNovel(novel, false)}
                          className={rowClass(false)}
                        >
                          <NovelCover
                            title={novel.title}
                            author={novel.author.displayName}
                            genre={genreLabel(t, novel.genre)}
                            coverUrl={novel.coverUrl}
                            coverTone={novel.coverTone}
                            bare
                            compact
                            className="aspect-[3/4] w-10 shrink-0"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-ink dark:text-white">
                              {novel.title}
                            </span>{" "}
                            <span className="block truncate text-[13px] font-semibold text-ink/60 dark:text-white/60">
                              {`${novel.author.displayName} · ${genreLabel(t, novel.genre)}`}
                            </span>
                          </span>
                          {formatLikeRating(novel) !== null && (
                            <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-ink/70 dark:text-white/70">
                              <HeartIcon filled className="h-3.5 w-3.5 text-ice-deep dark:text-ice-bright" />
                              {formatLikeRating(novel)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <section aria-label={t.searchGenres}>
                  <SectionTitle>{t.searchGenres}</SectionTitle>
                  <div className="mt-2 flex flex-wrap gap-1.5 px-1 pb-1">
                    {genreOptions.map((genre) => (
                      <button
                        key={genre.slug}
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/?genre=${genre.slug}`);
                        }}
                        className="inline-flex min-h-[44px] items-center rounded-md bg-ice-soft px-3.5 text-sm font-semibold text-ice-deep ring-1 ring-ice-deep/15 transition hover:bg-ice-calm hover:text-white active:scale-[0.97] dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/25 dark:hover:bg-ice-calmDark dark:hover:text-white"
                      >
                        {tagLabel(genre, lang)}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
