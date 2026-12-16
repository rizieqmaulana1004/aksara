"use client";

// Komunitas (/komunitas): public community feed — composer on top
// (text, image with preview, attach a novel via catalogue search),
// post cards, feed search, load-more pagination, ?post=<id> deep
// link that opens and highlights that post. Guests read everything;
// posting asks them to log in. Flat ice blue, no gradients.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PostAvatar, PostCard } from "@/components/PostCard";
import { NovelCover } from "@/components/NovelCover";
import { ApiError, isAdminRole, searchNovels } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Novel } from "@/lib/mock";
import {
  isPostRateLimited,
  mergePostPage,
  postImageProblem,
  type CommunityPost,
} from "@/lib/posts";
import { createPost, fetchPost, fetchPosts, uploadPostImage } from "@/lib/postsApi";

const PAGE_SIZE = 20;

function ComposerIcon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

function FeedSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="space-y-4">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true" className="aks-card aks-card-pad">
          <div className="flex items-center gap-3">
            <div className="aks-skeleton h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="aks-skeleton h-4 w-36 max-w-full" />
              <div className="aks-skeleton mt-1.5 h-3.5 w-24 max-w-full" />
            </div>
          </div>
          <div className="aks-skeleton mt-4 h-4 w-full" />
          <div className="aks-skeleton mt-2 h-4 w-5/6" />
          <div className="aks-skeleton mt-2 h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export function CommunityClient() {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const deepPostId = searchParams.get("post");

  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [deepMissing, setDeepMissing] = useState(false);
  // Feed rows fetched so far (excludes a pinned deep-link post and
  // freshly composed posts) — the pagination offset.
  const [feedOffset, setFeedOffset] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");

  // Composer state
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [attachedNovel, setAttachedNovel] = useState<Novel | null>(null);
  const [novelPanelOpen, setNovelPanelOpen] = useState(false);
  const [novelQuery, setNovelQuery] = useState("");
  const [novelResults, setNovelResults] = useState<Novel[] | null>(null);
  const [novelSearching, setNovelSearching] = useState(false);
  const [novelSearchError, setNovelSearchError] = useState(false);
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState("");
  const [composerNotice, setComposerNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const feedRequestRef = useRef(0);

  const loadFirst = useCallback(
    async (q: string, deepId: string | null) => {
      const request = ++feedRequestRef.current;
      setPosts(null);
      setLoadError(false);
      setMoreError(false);
      setDeepMissing(false);
      try {
        const [page, deepPost] = await Promise.all([
          fetchPosts({ limit: PAGE_SIZE, offset: 0, q }),
          deepId
            ? fetchPost(deepId).catch((err: unknown) => {
                if (err instanceof ApiError && err.status === 404) return null;
                throw err;
              })
            : Promise.resolve(null),
        ]);
        if (feedRequestRef.current !== request) return;
        let items = page.items;
        if (deepId && !q) {
          if (deepPost) {
            items = mergePostPage([deepPost], items);
          } else {
            setDeepMissing(true);
          }
        }
        setPosts(items);
        setFeedOffset(page.items.length);
        setHasMore(page.hasMore);
      } catch {
        if (feedRequestRef.current !== request) return;
        setLoadError(true);
        setPosts([]);
      }
    },
    [],
  );

  useEffect(() => {
    void loadFirst(query, deepPostId);
  }, [loadFirst, query, deepPostId]);

  // Debounced feed search.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Debounced novel search for the attach panel.
  useEffect(() => {
    if (!novelPanelOpen) return;
    const q = novelQuery.trim();
    if (!q) {
      setNovelResults(null);
      setNovelSearchError(false);
      return;
    }
    setNovelSearching(true);
    const timer = window.setTimeout(() => {
      searchNovels(q)
        .then((result) => {
          setNovelResults(result.novels);
          setNovelSearchError(false);
        })
        .catch(() => setNovelSearchError(true))
        .finally(() => setNovelSearching(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [novelPanelOpen, novelQuery]);

  useEffect(
    () => () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    },
    [imagePreview],
  );

  async function loadMore() {
    if (!posts || loadingMore) return;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const page = await fetchPosts({
        limit: PAGE_SIZE,
        offset: feedOffset,
        q: query,
      });
      setFeedOffset((prev) => prev + page.items.length);
      setPosts((prev) => mergePostPage(prev ?? [], page.items));
      setHasMore(page.hasMore);
    } catch {
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  function pickImage(file: File | null) {
    setComposerError("");
    if (!file) return;
    const problem = postImageProblem(file);
    if (problem === "type") return setComposerError(t["post.imageTypeError"]);
    if (problem === "size") return setComposerError(t["post.imageTooLarge"]);
    setImageFile(file);
    setUploadedImageUrl(null);
    setImagePreview(URL.createObjectURL(file));
  }

  function removeImage() {
    setImageFile(null);
    setUploadedImageUrl(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function submitPost(e: FormEvent) {
    e.preventDefault();
    if (posting) return;
    if (!body.trim() && !imageFile && !attachedNovel) {
      setComposerError(t["post.emptyBody"]);
      return;
    }
    setPosting(true);
    setComposerError("");
    setComposerNotice("");
    try {
      let imageUrl = uploadedImageUrl;
      if (imageFile && !imageUrl) {
        try {
          imageUrl = await uploadPostImage(imageFile);
          setUploadedImageUrl(imageUrl);
        } catch (err) {
          setComposerError(
            isPostRateLimited(err)
              ? t["post.rateLimited"]
              : t["post.imageUploadError"],
          );
          return;
        }
      }
      const post = await createPost({
        body: body.trim(),
        imageUrl,
        novelSlug: attachedNovel?.slug ?? null,
      });
      setPosts((prev) => mergePostPage([post], prev ?? []));
      setBody("");
      removeImage();
      setAttachedNovel(null);
      setNovelPanelOpen(false);
      setNovelQuery("");
      setComposerNotice(t["post.posted"]);
    } catch (err) {
      setComposerError(
        isPostRateLimited(err) ? t["post.rateLimited"] : t["post.postError"],
      );
    } finally {
      setPosting(false);
    }
  }

  const isStaff = isAdminRole(user?.role);

  return (
    <div className="mx-auto w-full max-w-[680px] min-w-0 py-6 sm:py-10">
      <header>
        <h1 className="aks-page-title">{t["post.title"]}</h1>
        <p className="aks-page-sub">{t["post.subtitle"]}</p>
      </header>

      <div className="relative mt-6">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40 dark:text-white/40">
          <ComposerIcon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-3.8-3.8" />
        </span>
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t["post.searchPlaceholder"]}
          aria-label={t["post.searchLabel"]}
          className="aks-input mt-0 min-h-[44px] rounded-full pl-11 pr-12"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label={t["post.searchClear"]}
            className="aks-icon-btn absolute right-1 top-1/2 -translate-y-1/2"
          >
            <ComposerIcon d="M6 6l12 12M18 6L6 18" />
          </button>
        )}
      </div>

      {/* Composer / guest invitation */}
      {authLoading ? (
        <div aria-hidden="true" className="aks-card aks-card-pad mt-4">
          <div className="flex gap-3">
            <div className="aks-skeleton h-10 w-10 shrink-0 rounded-full" />
            <div className="aks-skeleton h-10 min-w-0 flex-1 rounded-full" />
          </div>
        </div>
      ) : user && !isStaff ? (
        <form onSubmit={submitPost} className="aks-card aks-card-pad mt-4">
          <div className="flex items-start gap-3">
            <PostAvatar name={user.displayName} avatarUrl={user.avatarUrl ?? null} />
            <label className="min-w-0 flex-1">
              <span className="sr-only">{t["post.composerLabel"]}</span>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t["post.composerPlaceholder"]}
                rows={3}
                maxLength={5000}
                className="aks-input mt-0 resize-y"
              />
            </label>
          </div>

          {imagePreview && (
            <div className="relative mt-3 overflow-hidden rounded-lg border border-ink/10 dark:border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreview}
                alt={t["post.imageAlt"]}
                className="max-h-[360px] w-full object-cover"
              />
              <button
                type="button"
                onClick={removeImage}
                aria-label={t["post.removeImage"]}
                className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-ink/70 text-white transition hover:bg-ink/85"
              >
                <ComposerIcon d="M6 6l12 12M18 6L6 18" />
              </button>
            </div>
          )}

          {attachedNovel && (
            <div className="mt-3 flex min-w-0 items-center gap-3 rounded-lg border border-ink/10 bg-ice-soft/40 p-3 dark:border-white/10 dark:bg-white/[0.04]">
              <NovelCover
                title={attachedNovel.title}
                author={attachedNovel.author.displayName}
                genre={attachedNovel.genre}
                coverUrl={attachedNovel.coverUrl}
                coverTone=""
                compact
                className="aspect-[3/4] w-[40px] shrink-0"
              />
              <span className="min-w-0 grow basis-0">
                <span className="block truncate text-sm font-bold text-ink dark:text-white">
                  {attachedNovel.title}
                </span>
                <span className="aks-meta block truncate">
                  {attachedNovel.author.displayName}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setAttachedNovel(null)}
                aria-label={t["post.removeNovel"]}
                className="aks-icon-btn shrink-0"
              >
                <ComposerIcon d="M6 6l12 12M18 6L6 18" />
              </button>
            </div>
          )}

          {novelPanelOpen && !attachedNovel && (
            <div className="mt-3 rounded-lg border border-ink/10 p-3 dark:border-white/10">
              <input
                type="search"
                value={novelQuery}
                onChange={(e) => setNovelQuery(e.target.value)}
                placeholder={t["post.novelSearchPlaceholder"]}
                aria-label={t["post.novelSearchLabel"]}
                className="aks-input mt-0"
              />
              {novelSearching && (
                <p className="aks-meta mt-2">{t["post.novelSearching"]}</p>
              )}
              {novelSearchError && (
                <p role="alert" className="mt-2 text-sm font-medium text-danger dark:text-danger-bright">
                  {t["post.novelSearchError"]}
                </p>
              )}
              {novelResults !== null && !novelSearching && (
                novelResults.length === 0 ? (
                  <p className="aks-meta mt-2">{t["post.novelSearchEmpty"]}</p>
                ) : (
                  <ul className="mt-2 divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
                    {novelResults.map((novel) => (
                      <li key={novel.slug}>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachedNovel(novel);
                            setNovelPanelOpen(false);
                          }}
                          className="flex min-h-[52px] w-full min-w-0 items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-ink/[0.04] dark:hover:bg-white/[0.06]"
                        >
                          <NovelCover
                            title={novel.title}
                            author={novel.author.displayName}
                            genre={novel.genre}
                            coverUrl={novel.coverUrl}
                            coverTone=""
                            compact
                            className="aspect-[3/4] w-[32px] shrink-0"
                          />
                          <span className="min-w-0 grow basis-0">
                            <span className="block truncate text-sm font-bold text-ink dark:text-white">
                              {novel.title}
                            </span>
                            <span className="aks-meta block truncate">
                              {novel.author.displayName}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
          )}

          <div aria-live="polite">
            {composerError && (
              <p role="alert" className="mt-3 text-sm font-medium text-danger dark:text-danger-bright">
                {composerError}
              </p>
            )}
            {composerNotice && (
              <p className="mt-3 text-sm font-medium text-ice-deep dark:text-ice-bright">
                {composerNotice}
              </p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-ink/[0.08] pt-3 dark:border-white/10">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label={t["post.addImage"]}
              onChange={(e) => pickImage(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="aks-btn-ghost min-w-0"
            >
              <ComposerIcon d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm4 4a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm-5 10 5-6 3 3.5L15 12l6 7" />
              <span className="truncate">{t["post.addImage"]}</span>
            </button>
            <button
              type="button"
              onClick={() => setNovelPanelOpen((v) => !v)}
              aria-expanded={novelPanelOpen}
              className="aks-btn-ghost min-w-0"
            >
              <ComposerIcon d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
              <span className="truncate">{t["post.attachNovel"]}</span>
            </button>
            <button
              type="submit"
              disabled={posting}
              className="aks-btn-primary ml-auto shrink-0"
            >
              {posting ? t["post.posting"] : t["post.postButton"]}
            </button>
          </div>
        </form>
      ) : (
        !isStaff && (
          <div className="aks-card aks-card-pad mt-4 flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-[15px] font-medium leading-6 text-ink/80 dark:text-white/80">
              {t["post.loginToPost"]}
            </p>
            <Link
              href="/login?next=%2Fkomunitas"
              className="aks-btn-primary shrink-0"
            >
              {t.login}
            </Link>
          </div>
        )
      )}

      {/* Feed */}
      <div className="mt-4">
        {deepMissing && (
          <p
            role="status"
            className="mb-4 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm font-medium leading-6 text-warning dark:border-warning-bright/40 dark:bg-warning/10 dark:text-warning-bright"
          >
            {t["post.notFound"]}
          </p>
        )}
        {posts === null ? (
          <FeedSkeleton label={t["post.loading"]} />
        ) : loadError ? (
          <div className="aks-empty">
            <p className="aks-empty-title">{t["post.loadError"]}</p>
            <button
              type="button"
              onClick={() => void loadFirst(query, deepPostId)}
              className="aks-btn-secondary mt-4"
            >
              {t.retry}
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="aks-empty">
            <p className="aks-empty-title">
              {query ? t["post.feedSearchEmpty"] : t["post.feedEmpty"]}
            </p>
            {!query && <p className="aks-empty-sub">{t["post.feedEmptyHint"]}</p>}
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  highlighted={post.id === deepPostId && !query}
                  defaultCommentsOpen={post.id === deepPostId && !query}
                  onDeleted={(id) =>
                    setPosts((prev) => (prev ?? []).filter((p) => p.id !== id))
                  }
                />
              ))}
            </div>
            {moreError && (
              <p role="alert" className="mt-4 text-center text-sm font-medium text-danger dark:text-danger-bright">
                {t["post.loadError"]}
              </p>
            )}
            {hasMore && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="aks-btn-secondary"
                >
                  {loadingMore ? t["post.loadingMore"] : t["post.loadMore"]}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
