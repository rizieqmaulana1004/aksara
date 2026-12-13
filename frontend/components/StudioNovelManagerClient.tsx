"use client";

// Novel manager: metadata edit (PATCH, tags replace whole set) and
// chapter management (list incl. drafts, create, edit with body load,
// delete with confirm). Owner-only page; the API enforces ownership.

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, fetchTags } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  createChapter,
  deleteChapter,
  fetchMyNovels,
  fetchStudioChapter,
  fetchStudioChapters,
  patchChapter,
  patchNovel,
  removeNovelCover,
  uploadNovelCover,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import type { TagFacet } from "@/lib/tags";
import { CoverJobForm } from "./CoverJobForm";
import { FanficLicenseSection, FanficOffersInbox } from "./FanficUi";
import { CoverUpload } from "./CoverUpload";
import { StudioEmptyState } from "./StudioEmptyState";
import { ErrorBox, LoginPrompt, StatusBadge, SuccessBox } from "./MarketplaceUi";
import {
  ChapterEditorForm,
  LoadingCards,
  NovelFormFields,
  NovelStatusBadge,
  StudioHeader,
  StudioSection,
  primaryButtonClass,
  secondaryButtonClass,
  studioErrorMessage,
  validateNovelForm,
  type ChapterFormValue,
  type NovelFormValue,
} from "./StudioUi";
import { PendingLink } from "./PendingLink";

export function StudioNovelManagerClient({ slug }: { slug: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [novel, setNovel] = useState<StudioNovel | null>(null);
  const [form, setForm] = useState<NovelFormValue | null>(null);
  const [facets, setFacets] = useState<TagFacet[]>([]);
  const [chapters, setChapters] = useState<StudioChapterMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [editing, setEditing] = useState<ChapterFormValue | null>(null);
  const [editingNumber, setEditingNumber] = useState<number | null>(null);
  const [showNewChapter, setShowNewChapter] = useState(false);
  const [showCoverJob, setShowCoverJob] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    setNotFound(false);
    setNeedsLogin(false);
    const [novelsResult, chaptersResult, tags] = await Promise.allSettled([
      fetchMyNovels(),
      fetchStudioChapters(slug),
      fetchTags(),
    ]);
    if (tags.status === "fulfilled") setFacets(tags.value);
    if (novelsResult.status === "fulfilled") {
      const found = novelsResult.value.find((n) => n.slug === slug) ?? null;
      setNovel(found);
      if (!found) setNotFound(true);
      else {
        setForm({
          title: found.title,
          synopsis: found.synopsis,
          genre: found.genre,
          language: found.language,
          country: found.country,
          status: found.status,
          coverUrl: found.coverUrl ?? "",
          tags: found.tags.map((tag) => tag.slug),
        });
      }
    } else if (
      novelsResult.reason instanceof ApiError &&
      novelsResult.reason.status === 401
    ) {
      setNeedsLogin(true);
    } else {
      setError(studioErrorMessage(t, novelsResult.reason));
    }
    if (chaptersResult.status === "fulfilled") {
      setChapters(chaptersResult.value);
    } else if (
      chaptersResult.reason instanceof ApiError &&
      chaptersResult.reason.status === 404
    ) {
      setNotFound(true);
      setChapters([]);
    } else if (
      !(
        chaptersResult.reason instanceof ApiError &&
        chaptersResult.reason.status === 401
      )
    ) {
      setChapters([]);
      setError((prev) => prev ?? studioErrorMessage(t, chaptersResult.reason));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const header = (
    <StudioHeader
      title={novel?.title ?? t.studioMetadataTitle}
      subtitle={novel ? undefined : t.studioNovelsSubtitle}
      actions={
        <>
          <PendingLink href="/studio" className={secondaryButtonClass}>
            {t.studioBackToStudio}
          </PendingLink>
          <PendingLink href="/studio/novels" className={secondaryButtonClass}>
            {t.studioOpenWriter}
          </PendingLink>
          {novel && (
            <PendingLink
              href={`/novel/${encodeURIComponent(novel.slug)}`}
              className={secondaryButtonClass}
            >
              {t.studioViewPublic}
            </PendingLink>
          )}
        </>
      }
    />
  );

  if (authLoading || (user && novel === null && !error && !notFound && !needsLogin)) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards count={2} />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next={`/studio/novels/${slug}`} />
      </div>
    );
  }
  if (notFound && !novel) {
    return (
      <div className="pb-4">
        {header}
        <div className="mt-6">
          <StudioEmptyState
            variant="bookshelf"
            title={t.notFoundTitle}
            hint={t.errNovelNotFound}
          >
            <div className="mt-5">
              <Link href="/studio/novels" className={primaryButtonClass}>
                {t.studioOpenWriter}
              </Link>
            </div>
          </StudioEmptyState>
        </div>
      </div>
    );
  }

  const nextNumber =
    chapters && chapters.length > 0
      ? Math.max(...chapters.map((c) => c.number)) + 1
      : 1;

  async function onSaveMeta(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const validation = validateNovelForm(t, { ...form, coverUrl: "" });
    if (validation) {
      setError(validation);
      return;
    }
    setSavingMeta(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await patchNovel(slug, {
        title: form.title,
        genre: form.genre,
        language: form.language,
        country: form.country,
        synopsis: form.synopsis,
        status: form.status,
        tags: form.tags,
      });
      setNovel((prev) => (prev ? { ...prev, ...updated } : updated));
      setNotice(t.studioSaved);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setSavingMeta(false);
    }
  }

  async function onEditChapter(chapter: StudioChapterMeta) {
    setError(null);
    setNotice(null);
    try {
      const full = await fetchStudioChapter(slug, chapter.number);
      setEditing({
        number: full.number,
        title: full.title,
        body: full.body,
        isLocked: full.isLocked,
        isPublished: full.isPublished,
        unlockCostCoins: full.unlockCostCoins,
      });
      setEditingNumber(full.number);
      setShowNewChapter(false);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    }
  }

  async function onDeleteChapter(chapter: StudioChapterMeta) {
    const message = t.studioConfirmDeleteChapter
      .replace("{number}", String(chapter.number))
      .replace("{title}", chapter.title);
    if (!window.confirm(message)) return;
    setError(null);
    setNotice(null);
    try {
      await deleteChapter(slug, chapter.number);
      setChapters((prev) => (prev ?? []).filter((c) => c.number !== chapter.number));
      if (editingNumber === chapter.number) {
        setEditing(null);
        setEditingNumber(null);
      }
      setNotice(t.studioChapterDeleted);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    }
  }

  return (
    <div className="pb-4">
      {header}
      {novel && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <NovelStatusBadge status={novel.status} />
          <span className="text-sm font-semibold text-ink/60 dark:text-white/60">
            {formatCount(novel.readsCount, lang)} {t.readersLabel} ·{" "}
            <HeartIcon filled className="inline h-4 w-4 align-[-2px] text-ice-deep dark:text-ice-bright" />{" "}
            {formatLikeRating(novel) ?? "—"} ·{" "}
            {formatCount(novel.earningsCoins, lang)} {t.coins} {t.studioEarnings.toLowerCase()}
          </span>
        </div>
      )}
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {form && (
        <StudioSection title={t.studioMetadataTitle}>
          <form onSubmit={onSaveMeta} noValidate>
            <NovelFormFields
              value={form}
              onChange={(patch) => setForm((v) => (v ? { ...v, ...patch } : v))}
              facets={facets}
              showCover={false}
              idPrefix="edit-novel"
            />
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={savingMeta} aria-busy={savingMeta} className={primaryButtonClass}>
                {savingMeta && (
                  <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                )}
                {savingMeta ? t.studioSaving : t.studioSaveChanges}
              </button>
              {notice && (
                <span role="status" className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  ✓ {notice}
                </span>
              )}
              {error && (
                <span role="alert" className="text-sm font-bold text-red-700 dark:text-red-300">
                  {error}
                </span>
              )}
            </div>
          </form>
        </StudioSection>
      )}

      {novel && (
        <StudioSection title={t.studioCoverUpload}>
          <CoverUpload
            currentUrl={novel.coverUrl}
            onUpload={async (file) => {
              const url = await uploadNovelCover(novel.slug, file);
              setNovel((prev) => (prev ? { ...prev, coverUrl: url } : prev));
              setNotice(t.studioSaved);
              return url;
            }}
            onRemove={
              novel.coverUrl
                ? async () => {
                    await removeNovelCover(novel.slug);
                    setNovel((prev) =>
                      prev ? { ...prev, coverUrl: null } : prev,
                    );
                  }
                : undefined
            }
            onNoCover={() => setShowCoverJob((v) => !v)}
          />
          {showCoverJob && (
            <div className="mt-6 border-t border-ice-deep/10 pt-6 dark:border-white/10">
              <h3 className="mb-1 font-display text-lg font-bold text-navy dark:text-white">
                {t.illPostJob}
              </h3>
              <p className="mb-4 text-sm text-ink/65 dark:text-white/65">
                {t.illPostJobHint}
              </p>
              <CoverJobForm novelSlug={novel.slug} />
            </div>
          )}
        </StudioSection>
      )}

      {novel && !novel.fanficOf && (
        <div className="mt-6 grid gap-6">
          <FanficLicenseSection slug={novel.slug} />
          <FanficOffersInbox />
        </div>
      )}
      {novel?.fanficOf && (
        <div className="mt-6">
          <FanficOffersInbox />
        </div>
      )}

      <StudioSection
        title={t.studioChaptersTitle}
        actions={
          <span className="flex flex-wrap gap-2">
            <Link
              href={`/studio/write/${encodeURIComponent(slug)}/new`}
              className={primaryButtonClass}
            >
              {t.wrOpenEditor} — {t.wrAddChapter}
            </Link>
            {!showNewChapter && editing === null && (
              <button
                type="button"
                onClick={() => setShowNewChapter(true)}
                className={secondaryButtonClass}
              >
                {t.studioNewChapter}
              </button>
            )}
          </span>
        }
      >
        {chapters === null ? (
          <LoadingCards count={2} />
        ) : chapters.length === 0 ? (
          <StudioEmptyState
            compact
            variant="reading"
            title={t.studioNoChapters}
          >
            <div className="mt-5">
              <Link
                href={`/studio/write/${encodeURIComponent(slug)}/new`}
                className={primaryButtonClass}
              >
                {t.wrOpenEditor} — {t.wrAddChapter}
              </Link>
            </div>
          </StudioEmptyState>
        ) : (
          <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
            {chapters.map((chapter) => (
              <li
                key={chapter.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
              >
                <span className="w-14 shrink-0 font-display text-lg font-extrabold text-ice-deep dark:text-ice-bright">
                  {chapter.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold leading-snug text-navy dark:text-white">
                    {formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
                  </span>
                  <span className="block text-[13px] font-medium text-ink/55 dark:text-white/55">
                    {formatCount(chapter.wordCount, lang)} {t.words}
                    {chapter.isLocked &&
                      ` · ${t.unlockFor} ${chapter.unlockCostCoins} ${t.coins}`}
                  </span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  <StatusBadge
                    label={
                      chapter.isPublished &&
                      chapter.scheduledAt &&
                      new Date(chapter.scheduledAt).getTime() > Date.now()
                        ? t.wrScheduledAt.replace(
                            "{date}",
                            new Date(chapter.scheduledAt).toLocaleString(
                              lang === "id" ? "id-ID" : "en-US",
                            ),
                          )
                        : chapter.isPublished
                          ? t.studioPublished
                          : t.studioDraft
                    }
                    tone={chapter.isPublished ? "green" : "muted"}
                  />
                  <StatusBadge
                    label={chapter.isLocked ? t.locked : t.free}
                    tone={chapter.isLocked ? "ice" : "navy"}
                  />
                </span>
                <span className="flex gap-2">
                  <Link
                    href={`/studio/write/${encodeURIComponent(slug)}/${chapter.number}`}
                    className="inline-flex min-h-[44px] items-center rounded-full bg-ice px-4 text-sm font-extrabold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
                  >
                    {t.wrOpenEditor}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void onEditChapter(chapter)}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-ice-deep/25 px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep dark:border-white/20 dark:text-white dark:hover:text-ice-bright"
                  >
                    {t.studioEdit}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t.studioDeleteChapter}: ${chapter.number}`}
                    onClick={() => void onDeleteChapter(chapter)}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-red-300 px-4 text-sm font-bold text-red-700 transition hover:bg-red-50 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
                  >
                    {t.studioDelete}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {editing && editingNumber !== null && (
          <div className="mt-6 border-t border-ice-deep/10 pt-6 dark:border-white/10">
            <h3 className="mb-4 font-display text-lg font-bold text-navy dark:text-white">
              {t.studioEditChapter} — {t.chapter} {editingNumber}
            </h3>
            <ChapterEditorForm
              key={editingNumber}
              initial={editing}
              mode="edit"
              submitLabel={t.studioSaveChapter}
              idPrefix="edit-chapter"
              onCancel={() => {
                setEditing(null);
                setEditingNumber(null);
              }}
              onSubmit={async (value) => {
                const updated = await patchChapter(slug, editingNumber, {
                  title: value.title,
                  body: value.body,
                  isLocked: value.isLocked,
                  isPublished: value.isPublished,
                  unlockCostCoins: value.unlockCostCoins,
                });
                setChapters((prev) =>
                  (prev ?? []).map((c) => (c.number === updated.number ? updated : c)),
                );
                setEditing(null);
                setEditingNumber(null);
                setNotice(t.studioChapterSaved);
              }}
            />
          </div>
        )}

        {showNewChapter && (
          <div className="mt-6 border-t border-ice-deep/10 pt-6 dark:border-white/10">
            <h3 className="mb-4 font-display text-lg font-bold text-navy dark:text-white">
              {t.studioNewChapter}
            </h3>
            <ChapterEditorForm
              key={nextNumber}
              initial={{
                number: nextNumber,
                title: "",
                body: "",
                isLocked: false,
                isPublished: false,
                unlockCostCoins: 10,
              }}
              mode="create"
              submitLabel={t.studioCreateChapter}
              idPrefix="new-chapter"
              onCancel={() => setShowNewChapter(false)}
              onSubmit={async (value) => {
                const created = await createChapter(slug, {
                  number: value.number,
                  title: value.title,
                  body: value.body,
                  isLocked: value.isLocked,
                  isPublished: value.isPublished,
                  unlockCostCoins: value.unlockCostCoins,
                });
                setChapters((prev) =>
                  [...(prev ?? []), created].sort((a, b) => a.number - b.number),
                );
                setShowNewChapter(false);
                setNotice(t.studioChapterCreated);
              }}
            />
          </div>
        )}
      </StudioSection>
    </div>
  );
}
