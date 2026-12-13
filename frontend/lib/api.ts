// frontend/lib/api.ts — Novelovia API client (contract: snake_case JSON).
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
  mockFilterNovels,
  mockHomeFeed,
  mockNovelBySlug,
  mockNovels,
  type ChapterSummary,
  type Genre,
  type HomeFeed,
  type Language,
  type Novel,
} from "./mock";
import { SEED_COVER_DATA } from "./covers";
import { PROMO_SLIDES, type PromoSlide } from "./heroSlides";
import { MOCK_TAG_FACETS, type NovelTag, type TagFacet } from "./tags";

export type { NovelTag, TagFacet };

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080"
).replace(/\/$/, "");

export type Role = "reader" | "author" | "admin" | "super_admin";

/** Parse an API role string; anything unrecognized degrades to reader. */
export function toRole(raw: string | undefined | null): Role {
  switch (raw) {
    case "author":
    case "admin":
    case "super_admin":
      return raw;
    default:
      return "reader";
  }
}

export function isAdminRole(role: Role | undefined | null): boolean {
  return role === "admin" || role === "super_admin";
}

export interface User {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  /** Activity-derived roles from /me (author/translator/editor/...). */
  roles?: string[];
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
  country?: string;
  tags?: { slug: string; facet: string; label_id: string; label_en: string }[];
  synopsis?: string | null;
  cover_url?: string | null;
  status?: string;
  reads_count?: number;
  rating_avg?: number;
  likes_count?: number | null;
  liked_by_me?: boolean | null;
  rating_percent?: number | null;
  like_rating?: number | null;
  total_chapters?: number;
  latest_chapter_number?: number | null;
  latest_chapter_title?: string | null;
  latest_chapter_label?: string | null;
  latest_chapter_published_at?: string | null;
  fanfic_license_enabled?: boolean;
  fanfic_author_share_percent?: number | null;
  fanfic_license_terms?: string;
  fanfic_eligible?: boolean;
  fanfic_of?: {
    id: string;
    slug: string;
    title: string;
    author_name: string;
  } | null;
  fanfic_status?: string;
  fanfic_agreed_author_share_percent?: number | null;
  created_at?: string;
  updated_at?: string;
}

interface ApiChapter {
  id: string;
  novel_id: string;
  number: number;
  chapter_label?: string | null;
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
    roles?: string[];
    preferred_language: string;
  };
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

// Flat placeholder tone per canonical genre — literal classes for Tailwind.
const TONE_BY_GENRE: Record<Genre, string> = {
  historical: "bg-[#0A2A5E]",
  romance: "bg-[#1D6FA5]",
  mystery: "bg-[#06203F]",
  contemporary: "bg-[#2A5A84]",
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

/** Uploaded covers are served by the API origin, not the frontend. */
export function resolveCoverUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("/uploads/") ? `${API_URL}${url}` : url;
}

function toNovel(api: ApiNovel): Novel {
  const genre = toGenre(api.genre);
  const now = new Date().toISOString();
  return {
    id: api.id,
    slug: api.slug,
    title: api.title,
    author: {
      id: api.author?.id ?? "",
      displayName: api.author?.display_name ?? "Novelovia",
    },
    genre,
    language: api.language === "en" ? "en" : "id",
    country: api.country ?? "ID",
    tags: (api.tags ?? []).map((t) => ({
      slug: t.slug,
      facet: t.facet,
      labelId: t.label_id,
      labelEn: t.label_en,
    })),
    synopsis: api.synopsis ?? "",
    coverUrl:
      api.cover_url && !api.cover_url.startsWith("/covers/")
        ? resolveCoverUrl(api.cover_url)
        : (SEED_COVERS[api.slug] ?? api.cover_url ?? null),
    coverTone: TONE_BY_GENRE[genre],
    status: api.status === "completed" ? "completed" : "ongoing",
    readsCount: api.reads_count ?? 0,
    ratingAvg: api.rating_avg ?? 0,
    likesCount: api.likes_count ?? 0,
    likedByMe: Boolean(api.liked_by_me),
    ratingPercent: api.rating_percent ?? null,
    likeRating:
      api.like_rating ??
      (api.rating_percent != null ? api.rating_percent / 20 : null),
    totalChapters: api.total_chapters ?? 0,
    // Real latest-chapter fields from the API — never derived from
    // total_chapters (that was the old seed limitation).
    latestChapterNumber: api.latest_chapter_number ?? null,
    latestChapterTitle: api.latest_chapter_title ?? null,
    latestChapterLabel: api.latest_chapter_label ?? null,
    latestChapterPublishedAt: api.latest_chapter_published_at ?? null,
    fanficLicenseEnabled: Boolean(api.fanfic_license_enabled),
    fanficAuthorSharePercent: api.fanfic_author_share_percent ?? null,
    fanficLicenseTerms: api.fanfic_license_terms ?? "",
    fanficEligible: Boolean(api.fanfic_eligible),
    fanficOf: api.fanfic_of
      ? {
          id: api.fanfic_of.id,
          slug: api.fanfic_of.slug,
          title: api.fanfic_of.title,
          authorName: api.fanfic_of.author_name,
        }
      : null,
    fanficStatus: api.fanfic_status ?? "none",
    fanficAgreedSharePercent: api.fanfic_agreed_author_share_percent ?? null,
    createdAt: api.created_at ?? now,
    updatedAt: api.updated_at ?? api.latest_chapter_published_at ?? now,
  };
}

function toChapter(api: ApiChapter): ChapterSummary {
  return {
    id: api.id,
    novelId: api.novel_id,
    number: api.number,
    chapterLabel: api.chapter_label ?? undefined,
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
      role: toRole(api.user.role),
      roles: api.user.roles,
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
      // FormData sets its own multipart Content-Type with boundary.
      headers:
        init.body instanceof FormData
          ? { ...(init.headers ?? {}) }
          : { "Content-Type": "application/json", ...(init.headers ?? {}) },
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

const ACCESS_KEY = "novelovia_access_token";
const REFRESH_KEY = "novelovia_refresh_token";
const USER_KEY = "novelovia_user";
// Pre-rebrand keys, read once as fallback so existing sessions survive.
const LEGACY_KEYS: Record<string, string> = {
  [ACCESS_KEY]: "aksara_access_token",
  [REFRESH_KEY]: "aksara_refresh_token",
  [USER_KEY]: "aksara_user",
};

function readStored(key: string): string | null {
  const value = window.localStorage.getItem(key);
  if (value !== null) return value;
  const legacy = window.localStorage.getItem(LEGACY_KEYS[key]);
  if (legacy !== null) {
    window.localStorage.setItem(key, legacy);
    window.localStorage.removeItem(LEGACY_KEYS[key]);
  }
  return legacy;
}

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
  for (const legacy of Object.values(LEGACY_KEYS)) {
    window.localStorage.removeItem(legacy);
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return readStored(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return readStored(REFRESH_KEY);
}

/** Persist a refreshed user (e.g. after become-author) without touching tokens. */
export function updateStoredUser(user: User): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readStored(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

/** Current user with activity-derived roles (GET /me). */
export async function fetchMe(): Promise<User> {
  const data = await authFetch<{
    user: {
      id: string;
      display_name: string;
      email: string;
      role: string;
      roles?: string[];
      preferred_language: string;
    };
  }>("/api/v1/me");
  return {
    id: data.user.id,
    displayName: data.user.display_name,
    email: data.user.email,
    role: toRole(data.user.role),
    roles: data.user.roles,
    preferredLanguage: data.user.preferred_language === "en" ? "en" : "id",
  };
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

export type NovelSort = "popular" | "updated" | "latest" | "rating";

export interface NovelFilters {
  genre?: Genre;
  language?: Language;
  status?: "ongoing" | "completed" | "hiatus";
  /** Country of origin, ISO alpha-2 (e.g. "ID"). */
  country?: string;
  /** Facet tag slugs; backend AND semantics (must carry every tag). */
  tags?: string[];
  /** Free-text search over title/author (backend `q` param). */
  q?: string;
}

export async function fetchNovels(
  filters: NovelFilters & { sort?: NovelSort; limit?: number } = {},
): Promise<Novel[]> {
  const params = new URLSearchParams();
  if (filters.language) params.set("language", filters.language);
  if (filters.genre) params.set("genre", filters.genre);
  if (filters.status) params.set("status", filters.status);
  if (filters.country) params.set("country", filters.country);
  if (filters.tags?.length) params.set("tags", filters.tags.join(","));
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  const data = await fetchJson<{ novels: ApiNovel[] }>(
    `/api/v1/novels${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
  );
  return (data.novels ?? []).map(toNovel);
}

/**
 * Top-bar search: backend `q` filter over title/author. Only network/5xx
 * failure falls back to filtering the mock seed novels client-side, so
 * search still works with the API down; a live empty result stays empty.
 */
export async function searchNovels(query: string): Promise<Novel[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    return (await fetchNovels({ q })).slice(0, 8);
  } catch (err) {
    if (err instanceof ApiError && err.status < 500) throw err;
    const needle = q.toLowerCase();
    return mockNovels
      .filter(
        (n) =>
          n.title.toLowerCase().includes(needle) ||
          n.author.displayName.toLowerCase().includes(needle),
      )
      .slice(0, 8);
  }
}

/**
 * Search card sections (Maulana, 2026-12-13): most-searched terms from
 * the backend aggregation, recommendations from the popular catalogue.
 * Both degrade gracefully when the API is unreachable — popular terms
 * fall back to a built-in starter list, recommendations to mock novels.
 */
export interface PopularSearch {
  query: string;
  count: number;
}

const FALLBACK_POPULAR_SEARCHES: PopularSearch[] = [
  "senja",
  "romansa",
  "balas dendam",
  "ceo",
  "reinkarnasi",
  "misteri",
  "mc badass",
  "happy ending",
].map((query, i) => ({ query, count: 24 - i * 2 }));

export async function fetchPopularSearches(limit = 8): Promise<PopularSearch[]> {
  try {
    const data = await fetchJson<{ queries: PopularSearch[] }>(
      `/api/v1/search/popular?limit=${limit}`,
      { cache: "no-store" },
    );
    return data.queries?.length ? data.queries : FALLBACK_POPULAR_SEARCHES;
  } catch {
    return FALLBACK_POPULAR_SEARCHES;
  }
}

/**
 * Fire-and-forget search logging for the popular aggregation. Sends the
 * access token when logged in so the row is attributed; anonymous is
 * fine. Never throws — logging must not break searching.
 */
export function logSearch(query: string): void {
  const q = query.trim();
  if (!q) return;
  const token = getAccessToken();
  void fetch(`${API_URL}/api/v1/search/log`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query: q }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Recommended novels for the empty search card (popular catalogue). */
export async function fetchRecommendedNovels(limit = 5): Promise<Novel[]> {
  try {
    return await fetchNovels({ sort: "popular", limit });
  } catch {
    return [...mockNovels]
      .sort((a, b) => b.readsCount - a.readsCount)
      .slice(0, limit);
  }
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
    console.warn("[novelovia] fetchHomeFeed fallback to mock (API unreachable)");
    return mockHomeFeed(filters);
  }
}

/**
 * Classification taxonomy grouped by facet (GET /api/v1/tags).
 * Falls back to the built-in catalog when the API is unreachable.
 */
export async function fetchTags(): Promise<TagFacet[]> {
  try {
    const data = await fetchJson<{
      facets: {
        facet: string;
        tags: { slug: string; facet: string; label_id: string; label_en: string }[];
      }[];
    }>("/api/v1/tags", { cache: "no-store" });
    const facets = (data.facets ?? []).map((f) => ({
      facet: f.facet,
      tags: (f.tags ?? []).map((t) => ({
        slug: t.slug,
        facet: t.facet,
        labelId: t.label_id,
        labelEn: t.label_en,
      })),
    }));
    return facets.length > 0 ? facets : MOCK_TAG_FACETS;
  } catch {
    return MOCK_TAG_FACETS;
  }
}

/**
 * Browse grid with classification filters. Live empty stays empty;
 * only network/5xx failure falls back to filtered mock seed novels.
 */
export async function fetchBrowseNovels(
  filters: NovelFilters & { sort?: NovelSort } = {},
): Promise<{ novels: Novel[]; source: "api" | "mock" }> {
  try {
    const novels = await fetchNovels({ ...filters, limit: 60 });
    return { novels, source: "api" };
  } catch (err) {
    if (err instanceof ApiError && err.status < 500) throw err;
    console.warn("[novelovia] fetchBrowseNovels fallback to mock (API unreachable)");
    return { novels: mockFilterNovels(filters), source: "mock" };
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
    console.warn("[novelovia] fetchNovelDetail fallback to mock (API unreachable)");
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
  novel: {
    slug: string;
    title: string;
    language: Language;
    likesCount: number;
    likedByMe: boolean;
    ratingPercent: number | null;
    likeRating: number | null;
  };
  chapter: {
    id: string;
    number: number;
    chapterLabel?: string;
    title: string;
    authorNote?: string;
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
    novel: {
      slug: string;
      title: string;
      language: string;
      likes_count?: number | null;
      liked_by_me?: boolean | null;
      rating_percent?: number | null;
      like_rating?: number | null;
    };
    chapter: {
      id: string;
      number: number;
      chapter_label?: string | null;
      title: string;
      author_note?: string | null;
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
      likesCount: data.novel.likes_count ?? 0,
      likedByMe: Boolean(data.novel.liked_by_me),
      ratingPercent: data.novel.rating_percent ?? null,
      likeRating:
        data.novel.like_rating ??
        (data.novel.rating_percent != null ? data.novel.rating_percent / 20 : null),
    },
    chapter: {
      id: data.chapter.id,
      number: data.chapter.number,
      chapterLabel: data.chapter.chapter_label ?? undefined,
      title: data.chapter.title,
      authorNote: data.chapter.author_note ?? undefined,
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

// ---------------------------------------------------------------------------
// Novel likes (2026-12-13): POST likes, DELETE unlikes. Rating shown in
// the UI is (likes/readers)*5, supplied as rating_percent/like_rating
// on novel objects.
// ---------------------------------------------------------------------------

export interface LikeResult {
  likesCount: number;
  likedByMe: boolean;
}

export async function setNovelLike(slug: string, like: boolean): Promise<LikeResult> {
  const data = await authFetch<{ likes_count?: number; liked_by_me?: boolean }>(
    `/api/v1/novels/${encodeURIComponent(slug)}/like`,
    { method: like ? "POST" : "DELETE", ...(like ? { body: JSON.stringify({}) } : {}) },
  );
  return {
    likesCount: data.likes_count ?? 0,
    likedByMe: Boolean(data.liked_by_me),
  };
}

// ---------------------------------------------------------------------------
// Chapter + paragraph comments (authenticated; locked chapters 403)
// ---------------------------------------------------------------------------

export interface ChapterComment {
  id: string;
  chapterId: string;
  /** null = chapter-level; otherwise 0-based rendered paragraph index. */
  paragraphIndex: number | null;
  body: string;
  author: { id: string; displayName: string };
  createdAt: string;
}

interface ApiComment {
  id: string;
  chapter_id: string;
  paragraph_index: number | null;
  body: string;
  author: { id: string; display_name: string };
  created_at: string;
}

function toComment(c: ApiComment): ChapterComment {
  return {
    id: c.id,
    chapterId: c.chapter_id,
    paragraphIndex: c.paragraph_index ?? null,
    body: c.body,
    author: { id: c.author.id, displayName: c.author.display_name },
    createdAt: c.created_at,
  };
}

/** Chapter-level comments + per-paragraph counts for icon badges. */
export async function fetchChapterComments(chapterId: string): Promise<{
  comments: ChapterComment[];
  paragraphCounts: Record<number, number>;
}> {
  const data = await authFetch<{
    comments: ApiComment[];
    paragraph_counts?: Record<string, number>;
  }>(`/api/v1/chapters/${encodeURIComponent(chapterId)}/comments`);
  const paragraphCounts: Record<number, number> = {};
  for (const [k, v] of Object.entries(data.paragraph_counts ?? {})) {
    paragraphCounts[Number(k)] = v;
  }
  return { comments: (data.comments ?? []).map(toComment), paragraphCounts };
}

export async function fetchParagraphComments(
  chapterId: string,
  paragraphIndex: number,
): Promise<ChapterComment[]> {
  const data = await authFetch<{ comments: ApiComment[] }>(
    `/api/v1/chapters/${encodeURIComponent(chapterId)}/comments?paragraph=${paragraphIndex}`,
  );
  return (data.comments ?? []).map(toComment);
}

export async function postComment(input: {
  chapterId: string;
  body: string;
  paragraphIndex?: number | null;
}): Promise<ChapterComment> {
  const data = await authFetch<{ comment: ApiComment }>(
    `/api/v1/chapters/${encodeURIComponent(input.chapterId)}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        body: input.body,
        ...(input.paragraphIndex != null
          ? { paragraph_index: input.paragraphIndex }
          : {}),
      }),
    },
  );
  return toComment(data.comment);
}

export async function deleteComment(
  chapterId: string,
  commentId: string,
): Promise<void> {
  await authFetch(
    `/api/v1/chapters/${encodeURIComponent(chapterId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" },
  );
}

// ---------------------------------------------------------------------------
// Hero slides (public read with PROMO_SLIDES fallback; admin CRUD below)
// ---------------------------------------------------------------------------

export type HeroSlideKind = "event" | "marketplace" | "custom" | "novel";

export interface AdminHeroSlide {
  id: string;
  kind: HeroSlideKind;
  kickerId: string;
  kickerEn: string;
  titleId: string;
  titleEn: string;
  bodyId: string;
  bodyEn: string;
  ctaLabelId: string;
  ctaLabelEn: string;
  ctaHref: string;
  secondaryLabelId: string;
  secondaryLabelEn: string;
  secondaryHref: string;
  novelSlug: string | null;
  glyph: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Create payload; PATCH accepts Partial<HeroSlideInput>. */
export interface HeroSlideInput {
  kind: HeroSlideKind;
  titleId: string;
  titleEn: string;
  kickerId?: string;
  kickerEn?: string;
  bodyId?: string;
  bodyEn?: string;
  ctaLabelId?: string;
  ctaLabelEn?: string;
  ctaHref?: string;
  secondaryLabelId?: string;
  secondaryLabelEn?: string;
  secondaryHref?: string;
  novelSlug?: string | null;
  glyph?: string;
  sortOrder?: number;
  isActive?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
}

interface ApiHeroSlide {
  id: string;
  kind: string;
  kicker_id?: string | null;
  kicker_en?: string | null;
  title_id?: string | null;
  title_en?: string | null;
  body_id?: string | null;
  body_en?: string | null;
  cta_label_id?: string | null;
  cta_label_en?: string | null;
  cta_href?: string | null;
  secondary_label_id?: string | null;
  secondary_label_en?: string | null;
  secondary_href?: string | null;
  novel_slug?: string | null;
  glyph?: string | null;
  sort_order?: number | null;
  is_active?: boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

function toHeroSlideKind(raw: string | undefined): HeroSlideKind {
  switch (raw) {
    case "event":
    case "marketplace":
    case "novel":
      return raw;
    default:
      return "custom";
  }
}

function toAdminHeroSlide(api: ApiHeroSlide): AdminHeroSlide {
  return {
    id: api.id,
    kind: toHeroSlideKind(api.kind),
    kickerId: api.kicker_id ?? "",
    kickerEn: api.kicker_en ?? "",
    titleId: api.title_id ?? "",
    titleEn: api.title_en ?? "",
    bodyId: api.body_id ?? "",
    bodyEn: api.body_en ?? "",
    ctaLabelId: api.cta_label_id ?? "",
    ctaLabelEn: api.cta_label_en ?? "",
    ctaHref: api.cta_href ?? "",
    secondaryLabelId: api.secondary_label_id ?? "",
    secondaryLabelEn: api.secondary_label_en ?? "",
    secondaryHref: api.secondary_href ?? "",
    novelSlug: api.novel_slug ?? null,
    glyph: api.glyph ?? "",
    sortOrder: api.sort_order ?? 0,
    isActive: Boolean(api.is_active),
    startsAt: api.starts_at ?? null,
    endsAt: api.ends_at ?? null,
    createdBy: api.created_by ?? null,
    updatedBy: api.updated_by ?? null,
    createdAt: api.created_at ?? "",
    updatedAt: api.updated_at ?? "",
  };
}

const KICKER_FALLBACK: Record<HeroSlideKind, { id: string; en: string }> = {
  event: { id: "Event", en: "Event" },
  marketplace: { id: "Marketplace", en: "Marketplace" },
  custom: { id: "Novelovia", en: "Novelovia" },
  novel: { id: "Pilihan Editor", en: "Editor's Pick" },
};

/** Bilingual pair with cross-language fallback when one side is blank. */
function bilingual(id: string, en: string): { id: string; en: string } {
  return { id: id || en, en: en || id };
}

/**
 * Map an API slide to the carousel's PromoSlide. Novel-kind slides are
 * skipped (null) until novel_slug resolution lands — the homepage already
 * interleaves real novel slides from the feed.
 */
function toPromoSlide(api: ApiHeroSlide): PromoSlide | null {
  const kind = toHeroSlideKind(api.kind);
  if (kind === "novel") return null;
  const slide = toAdminHeroSlide(api);
  const kicker = bilingual(slide.kickerId, slide.kickerEn);
  const secondaryLabel = bilingual(slide.secondaryLabelId, slide.secondaryLabelEn);
  const hasSecondary = Boolean(
    (slide.secondaryLabelId || slide.secondaryLabelEn) && slide.secondaryHref,
  );
  return {
    kind: "promo",
    id: slide.id,
    kicker: kicker.id ? kicker : KICKER_FALLBACK[kind],
    title: bilingual(slide.titleId, slide.titleEn),
    body: bilingual(slide.bodyId, slide.bodyEn),
    ctaLabel:
      slide.ctaLabelId || slide.ctaLabelEn
        ? bilingual(slide.ctaLabelId, slide.ctaLabelEn)
        : { id: "Lihat", en: "View" },
    ctaHref: slide.ctaHref || "/",
    ...(hasSecondary
      ? { secondaryLabel, secondaryHref: slide.secondaryHref }
      : {}),
    glyph: slide.glyph.trim() || "✦",
  };
}

/**
 * Homepage hero promo slides from the API (admin-managed). Any failure —
 * API down, endpoint missing, empty/invalid list — falls back to the
 * built-in PROMO_SLIDES so the homepage always renders a full hero.
 */
export async function fetchHeroSlides(): Promise<PromoSlide[]> {
  try {
    const data = await fetchJson<{ slides: ApiHeroSlide[] }>(
      "/api/v1/hero-slides",
      { cache: "no-store" },
    );
    const slides = (data.slides ?? [])
      .map(toPromoSlide)
      .filter((s): s is PromoSlide => s !== null);
    return slides.length > 0 ? slides : PROMO_SLIDES;
  } catch {
    console.warn("[novelovia] fetchHeroSlides fallback to PROMO_SLIDES (API unreachable)");
    return PROMO_SLIDES;
  }
}

function serializeHeroSlideInput(input: Partial<HeroSlideInput>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.kind !== undefined) body.kind = input.kind;
  if (input.kickerId !== undefined) body.kicker_id = input.kickerId;
  if (input.kickerEn !== undefined) body.kicker_en = input.kickerEn;
  if (input.titleId !== undefined) body.title_id = input.titleId;
  if (input.titleEn !== undefined) body.title_en = input.titleEn;
  if (input.bodyId !== undefined) body.body_id = input.bodyId;
  if (input.bodyEn !== undefined) body.body_en = input.bodyEn;
  if (input.ctaLabelId !== undefined) body.cta_label_id = input.ctaLabelId;
  if (input.ctaLabelEn !== undefined) body.cta_label_en = input.ctaLabelEn;
  if (input.ctaHref !== undefined) body.cta_href = input.ctaHref;
  if (input.secondaryLabelId !== undefined) body.secondary_label_id = input.secondaryLabelId;
  if (input.secondaryLabelEn !== undefined) body.secondary_label_en = input.secondaryLabelEn;
  if (input.secondaryHref !== undefined) body.secondary_href = input.secondaryHref;
  if (input.novelSlug !== undefined) body.novel_slug = input.novelSlug;
  if (input.glyph !== undefined) body.glyph = input.glyph;
  if (input.sortOrder !== undefined) body.sort_order = input.sortOrder;
  if (input.isActive !== undefined) body.is_active = input.isActive;
  if (input.startsAt !== undefined) body.starts_at = input.startsAt;
  if (input.endsAt !== undefined) body.ends_at = input.endsAt;
  return body;
}

// ---------------------------------------------------------------------------
// Admin (authenticated; API enforces admin|super_admin, users super only)
// ---------------------------------------------------------------------------

export async function adminListHeroSlides(): Promise<AdminHeroSlide[]> {
  const data = await authFetch<{ slides: ApiHeroSlide[] }>("/api/v1/admin/hero-slides");
  return (data.slides ?? []).map(toAdminHeroSlide);
}

export async function adminCreateHeroSlide(input: HeroSlideInput): Promise<AdminHeroSlide> {
  const data = await authFetch<{ slide: ApiHeroSlide }>("/api/v1/admin/hero-slides", {
    method: "POST",
    body: JSON.stringify(serializeHeroSlideInput(input)),
  });
  return toAdminHeroSlide(data.slide);
}

export async function adminUpdateHeroSlide(
  id: string,
  input: Partial<HeroSlideInput>,
): Promise<AdminHeroSlide> {
  const data = await authFetch<{ slide: ApiHeroSlide }>(
    `/api/v1/admin/hero-slides/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(serializeHeroSlideInput(input)) },
  );
  return toAdminHeroSlide(data.slide);
}

export async function adminDeleteHeroSlide(id: string): Promise<void> {
  await authFetch<void>(`/api/v1/admin/hero-slides/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Move one step in sort order; returns the full re-ordered list. */
export async function adminMoveHeroSlide(
  id: string,
  direction: "up" | "down",
): Promise<AdminHeroSlide[]> {
  const data = await authFetch<{ slides: ApiHeroSlide[] }>(
    `/api/v1/admin/hero-slides/${encodeURIComponent(id)}/move`,
    { method: "POST", body: JSON.stringify({ direction }) },
  );
  return (data.slides ?? []).map(toAdminHeroSlide);
}

export interface AdminUser {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  capabilities: string[];
  createdAt: string;
}

interface ApiAdminUser {
  id: string;
  display_name: string;
  email: string;
  role: string;
  capabilities?: string[] | null;
  created_at?: string | null;
}

function toAdminUser(api: ApiAdminUser): AdminUser {
  return {
    id: api.id,
    displayName: api.display_name,
    email: api.email,
    role: toRole(api.role),
    capabilities: api.capabilities ?? [],
    createdAt: api.created_at ?? "",
  };
}

/** Super admin only. `q` matches name/email server-side. */
export async function adminListUsers(q = "", limit = 50): Promise<AdminUser[]> {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  params.set("limit", String(limit));
  const data = await authFetch<{ users: ApiAdminUser[] }>(
    `/api/v1/admin/users?${params.toString()}`,
  );
  return (data.users ?? []).map(toAdminUser);
}

/** Super admin only. Throws ApiError cannot_change_own_role / invalid_role. */
export async function adminSetUserRole(
  id: string,
  role: Extract<Role, "reader" | "author" | "admin">,
): Promise<AdminUser> {
  const data = await authFetch<{ user: ApiAdminUser }>(
    `/api/v1/admin/users/${encodeURIComponent(id)}/role`,
    { method: "PATCH", body: JSON.stringify({ role }) },
  );
  return toAdminUser(data.user);
}

// ---------------------------------------------------------------------------
// Library + reading progress (authenticated, browser)
// Contract (Maulana, 2026-12-13):
//   POST   /api/v1/library/{slug}        -> {saved:true, novel_slug}
//   DELETE /api/v1/library/{slug}        -> {saved:false, novel_slug}
//   GET    /api/v1/library               -> {entries:[{novel, saved_at, last_read}]}
//   POST   /api/v1/reading/progress      -> {progress:{...}}
// ---------------------------------------------------------------------------

export interface LastRead {
  chapterNumber: number;
  chapterLabel?: string | null;
  chapterTitle: string | null;
  /** 0-100 within the chapter. */
  percent: number;
  updatedAt: string | null;
}

export interface LibraryEntry {
  novel: Novel;
  savedAt: string | null;
  lastRead: LastRead | null;
}

interface ApiLastRead {
  chapter_number?: number | null;
  chapter_label?: string | null;
  chapter_title?: string | null;
  percent?: number | null;
  updated_at?: string | null;
}

function toLastRead(api: ApiLastRead | null | undefined): LastRead | null {
  if (!api || typeof api.chapter_number !== "number") return null;
  return {
    chapterNumber: api.chapter_number,
    chapterLabel: api.chapter_label ?? null,
    chapterTitle: api.chapter_title ?? null,
    percent: Math.min(100, Math.max(0, api.percent ?? 0)),
    updatedAt: api.updated_at ?? null,
  };
}

export async function fetchLibrary(): Promise<LibraryEntry[]> {
  const data = await authFetch<{
    entries: { novel: ApiNovel; saved_at?: string | null; last_read?: ApiLastRead | null }[];
  }>("/api/v1/library");
  return (data.entries ?? [])
    .filter((e) => e.novel?.slug)
    .map((e) => ({
      novel: toNovel(e.novel),
      savedAt: e.saved_at ?? null,
      lastRead: toLastRead(e.last_read),
    }));
}

export async function addToLibrary(slug: string): Promise<boolean> {
  const data = await authFetch<{ saved: boolean; novel_slug: string }>(
    `/api/v1/library/${encodeURIComponent(slug)}`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return Boolean(data.saved);
}

export async function removeFromLibrary(slug: string): Promise<boolean> {
  const data = await authFetch<{ saved: boolean; novel_slug: string }>(
    `/api/v1/library/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
  );
  return Boolean(data.saved);
}

/** Fire-and-forget from the reader; caller swallows failures. */
export async function postReadingProgress(input: {
  novelSlug: string;
  chapterNumber: number;
  percent?: number;
}): Promise<void> {
  await authFetch<{ progress: unknown }>("/api/v1/reading/progress", {
    method: "POST",
    body: JSON.stringify({
      novel_slug: input.novelSlug,
      chapter_number: input.chapterNumber,
      ...(input.percent !== undefined
        ? { percent: Math.min(100, Math.max(0, Math.round(input.percent))) }
        : {}),
    }),
  });
}
