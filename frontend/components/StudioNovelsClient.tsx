"use client";

// Studio novels: my-novels list/table and the create-novel form.
// Reader-role users get the become-author path first (server enforces too).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { ApiError, fetchTags } from "@/lib/api";
import { formatChapterTitle } from "@/lib/formatChapter";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  becomeAuthor,
  createNovel,
  fetchMyNovels,
  type StudioNovel,
} from "@/lib/studio";
import type { TagFacet } from "@/lib/tags";
import { ErrorBox, LoginPrompt, SuccessBox, languageName } from "./MarketplaceUi";
import { NovelCover } from "./NovelCover";
import {
  EmptyState,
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

const COVER_TONE = "bg-[#1D6FA5]";

function BecomeAuthorGate({ next }: { next: string }) {
  const { t } = useI18n();
  const { user, updateUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return <LoginPrompt next={next} />;

  async function onBecomeAuthor() {
    setBusy(true);
    setError(null);
    try {
      updateUser(await becomeAuthor());
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="aks-card mx-auto my-10 max-w-md px-6 py-12 text-center">
      <p aria-hidden="true" className="font-display text-4xl text-navy/20 dark:text-white/20">
        ❦
      </p>
      <p className="aks-section-title mt-3">{t.studioRoleWriterDesc}</p>
      <button
        type="button"
        disabled={busy}
        onClick={onBecomeAuthor}
        className={`${primaryButtonClass} mt-5`}
      >
        {busy ? t.studioActivating : t.studioBecomeAuthor}
      </button>
      {error && <ErrorBox message={error} />}
    </div>
  );
}

export function StudioNovelsClient() {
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
    if (user && user.role !== "reader") void load();
  }, [user, load]);

  const header = (
    <StudioHeader
      title={t.studioNovelsTitle}
      subtitle={t.studioNovelsSubtitle}
      actions={
        user && user.role !== "reader" ? (
          <Link href="/studio/novels/new" className={primaryButtonClass}>
            {t.studioNewNovel}
          </Link>
        ) : undefined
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
  if (user.role === "reader") {
    return (
      <div className="pb-4">
        {header}
        <BecomeAuthorGate next="/studio/novels" />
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
          <EmptyState
            title={t.studioNovelsEmpty}
            hint={t.studioNovelsEmptyHint}
            action={
              <Link href="/studio/novels/new" className={primaryButtonClass}>
                {t.studioWriteNew}
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-6 grid gap-4">
          {novels.map((novel) => (
            <li key={novel.id} className="aks-card p-4 sm:p-5">
              <div className="flex gap-4">
                <NovelCover
                  title={novel.title}
                  coverUrl={novel.coverUrl}
                  coverTone={COVER_TONE}
                  bare
                  className="aspect-[3/4] w-16 shrink-0 sm:w-20"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <NovelStatusBadge status={novel.status} />
                    <span className="text-xs font-bold uppercase tracking-wide text-ink/50 dark:text-white/50">
                      {studioGenreLabel(t, novel.genre)} · {languageName(novel.language, lang)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 truncate font-display text-xl font-bold text-navy dark:text-white">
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
                      <dt className="sr-only">{t.reads}</dt>
                      <dd>
                        <strong className="text-navy dark:text-white">
                          {formatCount(novel.readsCount, lang)}
                        </strong>{" "}
                        {t.reads}
                      </dd>
                    </span>
                    <span>
                      <dt className="sr-only">{t.studioRating}</dt>
                      <dd>
                        <HeartIcon filled className="inline h-4 w-4 align-[-2px] text-rose-500" />{" "}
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
                <div className="shrink-0 self-center">
                  <Link
                    href={`/studio/novels/${encodeURIComponent(novel.slug)}`}
                    className={secondaryButtonClass}
                  >
                    {t.studioManage}
                  </Link>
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
        <Link href="/studio/novels" className={secondaryButtonClass}>
          {t.studioOpenWriter}
        </Link>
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
  if (user.role === "reader") {
    return (
      <div className="pb-4">
        {header}
        <BecomeAuthorGate next="/studio/novels/new" />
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
          <Link href="/studio/novels" className={secondaryButtonClass}>
            {t.studioCancel}
          </Link>
        </div>
      </form>
    </div>
  );
}
