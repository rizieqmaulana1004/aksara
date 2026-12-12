"use client";

// Library state (Maulana, 2026-12-13): one shared cache so the quick-view
// modal, novel detail toggle, and /library grid always agree on saved
// state. GET /api/v1/library runs once per signed-in user; toggles await
// the API before mutating local state, so a down API never leaves fake
// saved state behind. Logged out: entries stay null and toggles are
// replaced by a login prompt in the UI.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addToLibrary,
  fetchLibrary,
  postReadingProgress,
  removeFromLibrary,
  type LibraryEntry,
} from "./api";
import { useAuth } from "./auth";
import type { Novel } from "./mock";

interface LibraryContextValue {
  /** null = not loaded yet (or logged out); [] = genuinely empty. */
  entries: LibraryEntry[] | null;
  loading: boolean;
  loadError: boolean;
  /** Saved lookup; false while unknown/logged out. */
  isSaved: (slug: string) => boolean;
  entryFor: (slug: string) => LibraryEntry | null;
  /** Slugs with a toggle request in flight. */
  pending: ReadonlySet<string>;
  /** Add when unsaved, remove when saved. Throws on API failure. */
  toggle: (novel: Novel) => Promise<void>;
  refresh: () => Promise<void>;
  /**
   * Record reading progress (fire-and-forget POST) and mirror it into the
   * cached entry when the novel is saved, so /library updates instantly.
   */
  noteProgress: (slug: string, chapterNumber: number, percent?: number) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  // Which user's library is cached / in flight, so the GET runs once.
  const loadedForRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const load = useCallback(async (force = false) => {
    if (!user) return;
    if (!force && loadedForRef.current === user.id) return;
    if (inFlightRef.current) return inFlightRef.current;
    setLoading(true);
    const run = (async () => {
      try {
        const next = await fetchLibrary();
        loadedForRef.current = user.id;
        setEntries(next);
        setLoadError(false);
      } catch {
        // Keep any previously loaded entries; surface the error only
        // when we have nothing to show.
        setLoadError(true);
      } finally {
        setLoading(false);
        inFlightRef.current = null;
      }
    })();
    inFlightRef.current = run;
    return run;
  }, [user]);

  // Load once when a session appears; clear everything on logout/switch.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      loadedForRef.current = null;
      setEntries(null);
      setLoadError(false);
      return;
    }
    if (loadedForRef.current !== user.id) {
      setEntries(null);
      void load();
    }
  }, [authLoading, user, load]);

  const refresh = useCallback(async () => {
    loadedForRef.current = null;
    await load(true);
  }, [load]);

  const toggle = useCallback(
    async (novel: Novel) => {
      if (!user || pending.has(novel.slug)) return;
      const saved = (entries ?? []).some((e) => e.novel.slug === novel.slug);
      setPending((prev) => new Set(prev).add(novel.slug));
      try {
        if (saved) {
          await removeFromLibrary(novel.slug);
          setEntries((prev) => (prev ?? []).filter((e) => e.novel.slug !== novel.slug));
        } else {
          await addToLibrary(novel.slug);
          setEntries((prev) => {
            const base = prev ?? [];
            if (base.some((e) => e.novel.slug === novel.slug)) return base;
            return [
              { novel, savedAt: new Date().toISOString(), lastRead: null },
              ...base,
            ];
          });
          // Entries were never loaded (e.g. first GET failed): pull the
          // authoritative list so last_read etc. are real, not guessed.
          if (entries === null) void load(true);
        }
      } finally {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(novel.slug);
          return next;
        });
      }
    },
    [user, pending, entries, load],
  );

  const noteProgress = useCallback(
    (slug: string, chapterNumber: number, percent?: number) => {
      if (!user) return;
      void postReadingProgress({ novelSlug: slug, chapterNumber, percent }).catch(
        () => undefined,
      );
      setEntries((prev) =>
        prev === null
          ? prev
          : prev.map((e) => {
              if (e.novel.slug !== slug) return e;
              const sameChapter = e.lastRead?.chapterNumber === chapterNumber;
              return {
                ...e,
                lastRead: {
                  chapterNumber,
                  chapterTitle: sameChapter ? e.lastRead?.chapterTitle ?? null : null,
                  percent: percent ?? (sameChapter ? e.lastRead?.percent ?? 0 : 0),
                  updatedAt: new Date().toISOString(),
                },
              };
            }),
      );
    },
    [user],
  );

  const value = useMemo<LibraryContextValue>(() => {
    const bySlug = new Map((entries ?? []).map((e) => [e.novel.slug, e]));
    return {
      entries,
      loading,
      loadError,
      isSaved: (slug) => bySlug.has(slug),
      entryFor: (slug) => bySlug.get(slug) ?? null,
      pending,
      toggle,
      refresh,
      noteProgress,
    };
  }, [entries, loading, loadError, pending, toggle, refresh, noteProgress]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used inside <LibraryProvider>");
  return ctx;
}
