// frontend/lib/api.ts — Aksara API client (contract: snake_case JSON).
//
// Base URL: NEXT_PUBLIC_API_URL, default http://localhost:8080.
// Public reads (novels) run on the server with mock fallback so the UI
// renders without a backend. Authenticated calls run in the browser and go
// through authFetch(), which refreshes the access token once on a 401.
//
// SECURITY NOTE: tokens live in localStorage for Fase 1 simplicity.
// TODO (production hardening): move tokens behind an httpOnly-cookie BFF
// (Next.js route handlers proxying to the Go API) so tokens are never
// readable from JS. Never log tokens.

import {
  mockChapters,
  mockHomeFeed,
  mockNovelBySlug,
  type ChapterSummary,
  type Genre,
  type HomeFeed,
  type Language,
  type Novel,
} from "./mock";
import { SEED_COVER_DATA } from "./covers";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080"
).replace(/\/$/, "");

export type Role = "reader" | "author";

export interface User {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  preferredLanguage: Language;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, data: Record<string, unknown>, message?: string) {
    super(message ?? (typeof data.error === "string" ? data.error : `HTTP ${status}`));
    this.status = status;
    this.data = data;
  }
}

// ---------------------------------------------------------------------------
// Raw API shapes (snake_case, per contract)
// ---------------------------------------------------------------------------

interface ApiAuthor {
  id: string;
  display_name: string;
}

interface ApiNovel {
  id: string;
  slug: string;
  title: string;
  author: ApiAuthor;
  genre: string;
  language: string;
  synopsis?: string | null;
  cover_url?: string | null;
  status?: string;
  reads_count?: number;
  rating_avg?: number;
  total_chapters?: number;
  latest_chapter_number?: number | null;
  latest_chapter_title?: string | null;
  latest_chapter_published_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface ApiChapter {
  id: string;
  novel_id: string;
  number: number;
  title: string;
  is_locked: boolean;
  unlock_cost_coins: number;
  is_published: boolean;
  published_at?: string | null;
  word_count?: number;
}

interface ApiAuth {
  user: {
    id: string;
    display_name: string;
    email: string;
    role: string;
    preferred_language: string;
  };
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

// Gradient placeholder per canonical genre — literal classes for Tailwind.
const GRADIENT_BY_GENRE: Record<Genre, string> = {
  historical: "from-[#052359] via-[#223A70] to-[#B45309]",
  romance: "from-[#9B4500] via-[#B45309] to-[#FD8A42]",
  mystery: "from-[#3E1F00] via-[#5D3100] to-[#B45309]",
  contemporary: "from-[#191C1E] via-[#44464F] to-[#052359]",
};

function toGenre(raw: string | undefined): Genre {
  // Accept canonical slugs; map legacy Indonesian slugs defensively.
  switch (raw) {
    case "romance":
    case "romansa":
      return "romance";
    case "mystery":
    case "misteri":
      return "mystery";
    case "historical":
    case "sejarah":
      return "historical";
    default:
      return "contemporary";
  }
}

// Seed novels ship local cover art; use it whenever the API has no
// cover_url yet (older DBs seeded before covers existed).
const SEED_COVERS: Record<string, string> = SEED_COVER_DATA;

function toNovel(api: ApiNovel): Novel {
  const genre = toGenre(api.genre);
  const now = new Date().toISOString();
  return {
    id: api.id,
    slug: api.slug,
    title: api.title,
    author: {
      id: api.author?.id ?? "",
      displayName: api.author?.display_name ?? "Aksara",
    },
    genre,
    language: api.language === "en" ? "en" : "id",
    synopsis: api.synopsis ?? "",
    coverUrl:
      api.cover_url && !api.cover_url.startsWith("/covers/")
        ? api.cover_url
        : (SEED_COVERS[api.slug] ?? api.cover_url ?? null),
    coverGradient: GRADIENT_BY_GENRE[genre],
    status: api.status === "completed" ? "completed" : "ongoing",
    readsCount: api.reads_count ?? 0,
    ratingAvg: api.rating_avg ?? 0,
    totalChapters: api.total_chapters ?? 0,
    // Real latest-chapter fields from the API — never derived from
    // total_chapters (that was the old seed limitation).
    latestChapterNumber: api.latest_chapter_number ?? null,
    latestChapterTitle: api.latest_chapter_title ?? null,
    latestChapterPublishedAt: api.latest_chapter_published_at ?? null,
    createdAt: api.created_at ?? now,
    updatedAt: api.updated_at ?? api.latest_chapter_published_at ?? now,
  };
}

function toChapter(api: ApiChapter): ChapterSummary {
  return {
    id: api.id,
    novelId: api.novel_id,
    number: api.number,
    title: api.title,
    isLocked: Boolean(api.is_locked),
    unlockCostCoins: api.unlock_cost_coins ?? 0,
    isPublished: Boolean(api.is_published),
    publishedAt: api.published_at ?? null,
    wordCount: api.word_count ?? 0,
  };
}

function toAuth(api: ApiAuth): AuthResponse {
  return {
    user: {
      id: api.user.id,
      displayName: api.user.display_name,
      email: api.user.email,
      role: api.user.role === "author" ? "author" : "reader",
      preferredLanguage: api.user.preferred_language === "en" ? "en" : "id",
    },
    accessToken: api.access_token,
    refreshToken: api.refresh_token,
    tokenType: api.token_type,
    expiresIn: api.expires_in,
  };
}

// ---------------------------------------------------------------------------
// Low-level fetch helpers
// ---------------------------------------------------------------------------

async function fetchJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 5000,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        res.status,
        (data ?? {}) as Record<string, unknown>,
      );
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Token storage (browser only)
// ---------------------------------------------------------------------------

const ACCESS_KEY = "aksara_access_token";
const REFRESH_KEY = "aksara_refresh_token";
const USER_KEY = "aksara_user";

export function saveTokens(auth: AuthResponse): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_KEY, auth.accessToken);
  window.localStorage.setItem(REFRESH_KEY, auth.refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(auth.user));
}

export function clearTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Auth endpoints
// ---------------------------------------------------------------------------

export async function register(input: {
  displayName: string;
  email: string;
  password: string;
  preferredLanguage: Language;
  role: Role;
}): Promise<AuthResponse> {
  const data = await fetchJson<ApiAuth>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({
      display_name: input.displayName,
      email: input.email,
      password: input.password,
      preferred_language: input.preferredLanguage,
      role: input.role,
    }),
  });
  const auth = toAuth(data);
  saveTokens(auth);
  return auth;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const data = await fetchJson<ApiAuth>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const auth = toAuth(data);
  saveTokens(auth);
  return auth;
}

export async function refreshTokens(): Promise<AuthResponse> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) throw new ApiError(401, { error: "no_refresh_token" });
  const data = await fetchJson<ApiAuth>("/api/v1/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const auth = toAuth(data); // rotated tokens replace the old pair
  saveTokens(auth);
  return auth;
}

export async function logout(): Promise<void> {
  const refreshToken = getRefreshToken();
  try {
    if (refreshToken) {
      await fetchJson<void>("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    }
  } finally {
    clearTokens();
  }
}

/**
 * Authenticated fetch with refresh-on-401: on a 401, rotate tokens once via
 * /auth/refresh and retry the original request exactly once. If refresh
 * fails, tokens are cleared and the original 401 propagates.
 */
export async function authFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const attempt = (token: string | null) =>
    fetchJson<T>(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  try {
    return await attempt(getAccessToken());
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && getRefreshToken()) {
      try {
        const auth = await refreshTokens();
        return await attempt(auth.accessToken);
      } catch {
        clearTokens();
        throw err;
      }
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Public novel reads (server components; mock fallback when API is down)
// ---------------------------------------------------------------------------

export interface NovelFilters {
  genre?: Genre;
  language?: Language;
}

export async function fetchNovels(
  filters: NovelFilters & { sort?: "popular" | "updated" } = {},
): Promise<Novel[]> {
  const params = new URLSearchParams();
  if (filters.language) params.set("language", filters.language);
  if (filters.genre) params.set("genre", filters.genre);
  if (filters.sort) params.set("sort", filters.sort);
  const qs = params.toString();
  const data = await fetchJson<{ novels: ApiNovel[] }>(
    `/api/v1/novels${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
  );
  return (data.novels ?? []).map(toNovel);
}

/**
 * Homepage feed. Live API data never fabricates continue-reading (null).
 * Only network/5xx failure falls back to mock; a successful-but-empty API
 * response (e.g. a filter with no matches) is shown as genuinely empty.
 */
export async function fetchHomeFeed(filters: NovelFilters = {}): Promise<HomeFeed> {
  try {
    const [popular, updated] = await Promise.all([
      fetchNovels({ ...filters, sort: "popular" }),
      fetchNovels({ ...filters, sort: "updated" }),
    ]);
    return {
      featured: popular[0] ?? null,
      popular: popular.slice(0, 5),
      recentlyUpdated: updated.slice(0, 4),
      continueReading: null,
      source: "api",
    };
  } catch (err) {
    if (err instanceof ApiError && err.status < 500) throw err;
    console.warn("[aksara] fetchHomeFeed fallback to mock (API unreachable)");
    return mockHomeFeed(filters.genre, filters.language);
  }
}

export interface NovelDetail {
  novel: Novel;
  chapters: ChapterSummary[];
  source: "api" | "mock";
}

/** Returns null only for a genuine API 404 (or unknown mock slug). */
export async function fetchNovelDetail(slug: string): Promise<NovelDetail | null> {
  try {
    const [novelData, chaptersData] = await Promise.all([
      fetchJson<{ novel: ApiNovel }>(`/api/v1/novels/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      }),
      fetchJson<{ chapters: ApiChapter[] }>(
        `/api/v1/novels/${encodeURIComponent(slug)}/chapters`,
        { cache: "no-store" },
      ).catch(() => ({ chapters: [] as ApiChapter[] })),
    ]);
    return {
      novel: toNovel(novelData.novel),
      chapters: (chaptersData.chapters ?? [])
        .map(toChapter)
        .sort((a, b) => a.number - b.number),
      source: "api",
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    if (err instanceof ApiError && err.status < 500) throw err;
    console.warn("[aksara] fetchNovelDetail fallback to mock (API unreachable)");
    const novel = mockNovelBySlug(slug);
    if (!novel) return null;
    return { novel, chapters: mockChapters(slug), source: "mock" };
  }
}

/** Chapter list for reader prev/next; mock fallback when API is down. */
export async function fetchChapterList(slug: string): Promise<ChapterSummary[]> {
  try {
    const data = await fetchJson<{ chapters: ApiChapter[] }>(
      `/api/v1/novels/${encodeURIComponent(slug)}/chapters`,
      { cache: "no-store" },
    );
    return (data.chapters ?? []).map(toChapter).sort((a, b) => a.number - b.number);
  } catch {
    return mockChapters(slug);
  }
}

// ---------------------------------------------------------------------------
// Coins / reading / unlock (authenticated, browser)
// ---------------------------------------------------------------------------

export interface CoinBalance {
  balance: number;
  ledger: unknown[];
}

export async function getCoins(): Promise<CoinBalance> {
  const data = await authFetch<{ balance: number; ledger?: unknown[] }>("/api/v1/me/coins");
  return { balance: data.balance, ledger: data.ledger ?? [] };
}

export async function checkIn(): Promise<{ balance: number; granted: number }> {
  return authFetch<{ balance: number; granted: number }>("/api/v1/coins/check-in", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export interface ChapterContent {
  novel: { slug: string; title: string; language: Language };
  chapter: {
    id: string;
    number: number;
    title: string;
    isLocked: boolean;
    unlockCostCoins: number;
    wordCount: number;
    publishedAt: string | null;
  };
  chunks: string[];
  chunkCount: number;
}

/** Throws ApiError 403 {error:"chapter_locked", chapter_id, unlock_cost_coins} when locked. */
export async function fetchChapterContent(
  slug: string,
  number: number,
): Promise<ChapterContent> {
  const data = await authFetch<{
    novel: { slug: string; title: string; language: string };
    chapter: {
      id: string;
      number: number;
      title: string;
      is_locked: boolean;
      unlock_cost_coins: number;
      word_count?: number;
      published_at?: string | null;
    };
    chunks: string[];
    chunk_count: number;
  }>(`/api/v1/novels/${encodeURIComponent(slug)}/chapters/${number}`);
  return {
    novel: {
      slug: data.novel.slug,
      title: data.novel.title,
      language: data.novel.language === "en" ? "en" : "id",
    },
    chapter: {
      id: data.chapter.id,
      number: data.chapter.number,
      title: data.chapter.title,
      isLocked: Boolean(data.chapter.is_locked),
      unlockCostCoins: data.chapter.unlock_cost_coins ?? 0,
      wordCount: data.chapter.word_count ?? 0,
      publishedAt: data.chapter.published_at ?? null,
    },
    chunks: data.chunks ?? [],
    chunkCount: data.chunk_count ?? (data.chunks ?? []).length,
  };
}

export interface HeartbeatResult {
  sessionId: string;
  heartbeatCount: number;
  maxScrollPercent: number;
}

/** Throws ApiError 429 when heartbeats arrive too fast — caller must back off. */
export async function sendHeartbeat(input: {
  sessionId?: string;
  chapterId: string;
  scrollPercent: number;
}): Promise<HeartbeatResult> {
  const data = await authFetch<{
    session_id: string;
    heartbeat_count: number;
    max_scroll_percent: number;
  }>("/api/v1/reading/heartbeat", {
    method: "POST",
    body: JSON.stringify({
      ...(input.sessionId ? { session_id: input.sessionId } : {}),
      chapter_id: input.chapterId,
      scroll_percent: Math.round(input.scrollPercent),
    }),
  });
  return {
    sessionId: data.session_id,
    heartbeatCount: data.heartbeat_count,
    maxScrollPercent: data.max_scroll_percent,
  };
}

export interface CompleteResult {
  rewarded: boolean;
  amount?: number;
  balance?: number;
  reason?: string;
}

export async function completeReading(sessionId: string): Promise<CompleteResult> {
  return authFetch<CompleteResult>("/api/v1/reading/complete", {
    method: "POST",
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export interface UnlockResult {
  balance: number;
  unlocked: boolean;
  alreadyUnlocked: boolean;
}

/** Throws ApiError 402 {error:"insufficient_balance", cost} when balance is short. */
export async function unlockChapter(chapterId: string): Promise<UnlockResult> {
  const data = await authFetch<{
    balance: number;
    unlocked: boolean;
    already_unlocked: boolean;
  }>(`/api/v1/chapters/${encodeURIComponent(chapterId)}/unlock`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  return {
    balance: data.balance,
    unlocked: Boolean(data.unlocked),
    alreadyUnlocked: Boolean(data.already_unlocked),
  };
}
