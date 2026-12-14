"use client";

// Studio novels: my-novels list/table and the create-novel form.
// Writing a first book makes you a writer automatically.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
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

  const header = (
    <StudioHeader
      title={t.studioNovelsTitle}
      subtitle={t.studioNovelsSubtitle}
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
        <ul className="mt-6 grid gap-4">
          {novels.map((novel) => (
            <li key={novel.id} className="aks-card p-4 sm:p-5">
              <div className="flex flex-wrap gap-4">
                <NovelCover
                  title={novel.title}
                  author={user?.displayName}
                  genre={studioGenreLabel(t, novel.genre)}
                  coverUrl={novel.coverUrl}
                  coverTone={COVER_TONE}
                  bare
                  compact
                  className="aspect-[3/4] w-16 shrink-0 sm:w-20"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <NovelStatusBadge status={novel.status} />
                    <span className="text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-white/50">
                      {studioGenreLabel(t, novel.genre)} · {languageName(novel.language, lang)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 break-words font-display text-xl font-bold leading-tight text-navy dark:text-white">
                    {novel.title}
                  </h2>
                  <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink/70 dark:text-white/70">
                    <span>
                      <dt className="sr-only">{t.studioPublishedChapters}</dt>
                      <dd>
                        <strong className="text-navy dark:text-white">
                          {novel.publishedChapters}
                        </strong>{" "}
                        {t.studioPublishedChapters.toLowerCase()}
                        {novel.draftChapters > 0 && (
                          <>
                            {" · "}
                            <strong className="text-navy dark:text-white">
                              {novel.draftChapters}
                            </strong>{" "}
                            {t.studioDraftChapters.toLowerCase()}
                          </>
                        )}
                      </dd>
                    </span>
                    <span>
                      <dt className="sr-only">{t.readersLabel}</dt>
                      <dd>
                        <strong className="text-navy dark:text-white">
                          {formatCount(novel.readsCount, lang)}
                        </strong>{" "}
                        {t.readersLabel}
                      </dd>
                    </span>
                    <span>
                      <dt className="sr-only">{t.studioRating}</dt>
                      <dd>
                        <HeartIcon filled className="inline h-4 w-4 align-[-2px] text-ice-deep dark:text-ice-bright" />{" "}
                        <strong className="text-navy dark:text-white">
                          {formatLikeRating(novel) ?? "—"}
                        </strong>
                      </dd>
                    </span>
                    <span>
                      <dt className="sr-only">{t.studioEarnings}</dt>
                      <dd>
                        <strong className="text-ice-deep dark:text-ice-bright">
                          {formatCount(novel.earningsCoins, lang)} {t.coins}
                        </strong>{" "}
                        {t.studioEarnings.toLowerCase()}
                      </dd>
                    </span>
                  </dl>
                  <p className="mt-1.5 text-[13px] font-medium text-ink/55 dark:text-white/55">
                    {novel.latestChapterNumber !== null && (
                      <>
                        {t.studioLatestChapter}:{" "}
                        {formatChapterTitle(
                          novel.latestChapterLabel,
                          novel.latestChapterNumber,
                          novel.latestChapterTitle,
                        )}{" "}
                        ·{" "}
                      </>
                    )}
                    {t.studioUpdatedAt} {formatDate(novel.updatedAt, lang)}
                  </p>
                </div>
                <div className="shrink-0 self-center max-sm:basis-full">
                  <PendingLink
                    href={`/studio/novels/${encodeURIComponent(novel.slug)}`}
                    className={`${secondaryButtonClass} max-sm:w-full`}
                  >
                    {t.studioManage}
                  </PendingLink>
                </div>
              </div>
            </li>
          ))}
        </ul>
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
