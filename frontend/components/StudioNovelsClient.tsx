"use client";

// Studio novels: my-novels list/table and the create-novel form.
// Writing a first book makes you a writer automatically.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { ApiError, fetchTags } from "@/lib/api";
import { formatChapterTitle } from "@/lib/formatChapter";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  createNovel,
  fetchMyNovels,
  type StudioNovel,
} from "@/lib/studio";
import type { TagFacet } from "@/lib/tags";
import { ErrorBox, LoginPrompt, SuccessBox, languageName } from "./MarketplaceUi";
import { NovelCover } from "./NovelCover";
import { StudioEmptyState } from "./StudioEmptyState";
import {
  LoadingCards,
  NovelFormFields,
  NovelStatusBadge,
  StudioHeader,
  formatDate,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  studioGenreLabel,
  validateNovelForm,
  type NovelFormValue,
} from "./StudioUi";
import { PendingLink } from "./PendingLink";

const COVER_TONE = "bg-[#1D6FA5]";

export function StudioNovelsClient() {
  const router = useRouter();
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [novels, setNovels] = useState<StudioNovel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sort, setSort] = useState<string>("updated");

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    try {
      setNovels(await fetchMyNovels());
    } catch (err) {
      setNovels([]);
      if (err instanceof ApiError && err.status === 401) setNeedsLogin(true);
      else setError(studioErrorMessage(t, err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (novels ?? []).filter((n) => {
      if (q && !n.title.toLowerCase().includes(q)) return false;
      if (statusFilter === "draft") return !n.isPublic;
      if (statusFilter !== "all") return n.status === statusFilter;
      return true;
    });
    return [...rows].sort((a, b) =>
      sort === "readers"
        ? b.readsCount - a.readsCount
        : sort === "title"
          ? a.title.localeCompare(b.title)
          : +new Date(b.updatedAt) - +new Date(a.updatedAt),
    );
  }, [novels, query, statusFilter, sort]);

  const header = (
    <StudioHeader
      title={t.studioManageNovelsTitle}
      subtitle={t.studioManageNovelsSubtitle}
      actions={
        <>
          <PendingLink href="/studio" className={secondaryButtonClass}>
            {t.studioBackToStudio}
          </PendingLink>
          {user && (
            <PendingLink href="/studio/novels/new" className={primaryButtonClass}>
              {t.studioNewNovel}
            </PendingLink>
          )}
        </>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/novels" />
      </div>
    );
  }

  return (
    <div className="pb-4">
      {header}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}
      {novels === null ? (
        <LoadingCards />
      ) : novels.length === 0 && !error ? (
        <div className="mt-6">
          <StudioEmptyState
            variant="waving"
            title={t.studioNovelsEmpty}
            hint={t.studioNovelsEmptyHint}
            ctaLabel={t.studioWriteNew}
            onCta={() => router.push("/studio/novels/new")}
          />
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.studioSearchMyNovels}
              aria-label={t.studioSearchMyNovels}
              className="min-h-[44px] w-full rounded-md border border-ice-deep/20 bg-transparent px-3 text-sm font-semibold text-ink outline-none focus:border-ice-deep dark:border-white/20 dark:text-white sm:max-w-xs"
            />
            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t.statusLabel}
                className="min-h-[44px] flex-1 rounded-md border border-ice-deep/20 bg-transparent px-2 text-sm font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white sm:flex-none"
              >
                <option value="all">{t.studioFilterAll}</option>
                <option value="ongoing">{t.ongoing}</option>
                <option value="completed">{t.completed}</option>
                <option value="hiatus">{t.statusHiatus}</option>
                <option value="draft">{t.studioFilterDraft}</option>
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label={t.studioSortUpdated}
                className="min-h-[44px] flex-1 rounded-md border border-ice-deep/20 bg-transparent px-2 text-sm font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white sm:flex-none"
              >
                <option value="updated">{t.studioSortUpdated}</option>
                <option value="readers">{t.studioSortReaders}</option>
                <option value="title">{t.studioSortTitle}</option>
              </select>
            </div>
            <span className="text-[13px] font-semibold text-ink/55 dark:text-white/55 sm:ml-auto">
              {visible.length} / {novels.length}
            </span>
          </div>
          {visible.length === 0 ? (
            <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-white/60">
              {t.studioNoMatchNovels}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-ice-deep/10 border-y border-ice-deep/15 dark:divide-white/10 dark:border-white/10">
              {visible.map((novel) => (
                <li key={novel.id} className="flex items-center gap-3 py-3">
                  <NovelCover
                    title={novel.title}
                    author={user?.displayName}
                    genre={studioGenreLabel(t, novel.genre)}
                    coverUrl={novel.coverUrl}
                    coverTone={COVER_TONE}
                    bare
                    compact
                    className="aspect-[3/4] w-10 shrink-0 sm:w-12"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h2 className="min-w-0 break-words font-display text-[15px] font-bold leading-snug text-navy dark:text-white sm:text-base">
                        {novel.title}
                      </h2>
                      <NovelStatusBadge status={novel.status} />
                      {!novel.isPublic && (
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-ink/50 dark:text-white/50">
                          {t.studioFilterDraft}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                      {novel.publishedChapters} {t.studioPublishedChapters.toLowerCase()}
                      {novel.draftChapters > 0 &&
                        ` · ${novel.draftChapters} ${t.studioDraftChapters.toLowerCase()}`}
                      {` · ${formatCount(novel.readsCount, lang)} ${t.readersLabel}`}
                      {formatLikeRating(novel) && (
                        <>
                          {" · "}
                          <HeartIcon filled className="inline h-3.5 w-3.5 align-[-2px] text-ice-deep dark:text-ice-bright" />{" "}
                          {formatLikeRating(novel)}
                        </>
                      )}
                      {` · ${t.studioUpdatedAt} ${formatDate(novel.updatedAt, lang)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <PendingLink
                      href={`/studio/write/${encodeURIComponent(novel.slug)}/${novel.latestChapterNumber ?? "new"}`}
                      className={`${primaryButtonClass} aks-btn-sm`}
                    >
                      {t.studioWrite}
                    </PendingLink>
                    <PendingLink
                      href={`/studio/novels/${encodeURIComponent(novel.slug)}`}
                      className="inline-flex min-h-[40px] items-center px-2 text-sm font-bold text-ink/60 transition hover:text-ice-deep dark:text-white/60 dark:hover:text-ice-bright"
                    >
                      {t.studioManage}
                    </PendingLink>
                    <PendingLink
                      href={`/novel/${encodeURIComponent(novel.slug)}`}
                      aria-label={t.studioViewPublic}
                      title={t.studioViewPublic}
                      className="hidden min-h-[40px] items-center px-2 text-sm font-bold text-ink/60 transition hover:text-ice-deep dark:text-white/60 dark:hover:text-ice-bright sm:inline-flex"
                    >
                      {t.studioViewPublic}
                    </PendingLink>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

const EMPTY_FORM: NovelFormValue = {
  title: "",
  synopsis: "",
  genre: "romance",
  language: "id",
  country: "ID",
  status: "ongoing",
  coverUrl: "",
  tags: [],
};

export function StudioNewNovelClient() {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [value, setValue] = useState<NovelFormValue>(EMPTY_FORM);
  const [facets, setFacets] = useState<TagFacet[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    // fetchTags falls back to the built-in catalog when the API is down,
    // so the picker still renders; submit surfaces any real API error.
    void fetchTags().then(setFacets);
  }, []);

  const header = (
    <StudioHeader
      title={t.studioNewNovel}
      subtitle={t.studioNovelsEmptyHint}
      actions={
        <>
          <PendingLink href="/studio" className={secondaryButtonClass}>
            {t.studioBackToStudio}
          </PendingLink>
          <PendingLink href="/studio/novels" className={secondaryButtonClass}>
            {t.studioOpenWriter}
          </PendingLink>
        </>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards count={2} />
      </div>
    );
  }
  if (!user) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/novels/new" />
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const validation = validateNovelForm(t, value);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const novel = await createNovel({
        title: value.title,
        genre: value.genre,
        language: value.language,
        country: value.country,
        synopsis: value.synopsis,
        coverUrl: value.coverUrl || undefined,
        status: value.status,
        tags: value.tags,
      });
      setCreated(true);
      router.push(`/studio/novels/${encodeURIComponent(novel.slug)}`);
    } catch (err) {
      setError(studioErrorMessage(t, err));
      setBusy(false);
    }
  }

  return (
    <div className="pb-4">
      {header}
      {created && <SuccessBox message={t.studioSaved} />}
      <form onSubmit={onSubmit} noValidate className="aks-card mt-6 p-5 sm:p-6">
        <NovelFormFields
          value={value}
          onChange={(patch) => setValue((v) => ({ ...v, ...patch }))}
          facets={facets}
          idPrefix="new-novel"
        />
        {error && <ErrorBox message={error} />}
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            {busy ? t.studioCreating : t.studioCreateNovel}
          </button>
          <PendingLink href="/studio/novels" className={secondaryButtonClass}>
            {t.studioCancel}
          </PendingLink>
        </div>
      </form>
    </div>
  );
}
