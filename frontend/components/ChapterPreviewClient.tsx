"use client";

// Dedicated chapter preview page (Maulana, 2026-12-15): preview is
// its own full page like the reader, not a modal over the editor.
// Sticky header carries Kembali ke Editor + Terbitkan (the existing
// publish flow: free/locked dialog, 700-word minimum enforced by
// PublishDialog and again server-side).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublishDialog } from "@/components/PublishDialog";
import {
  FormattedBlock,
  countWords,
  formatChapterTitle,
  shouldIndentParagraph,
  stripChapterTitlePrefix,
} from "@/lib/formatChapter";
import { useI18n } from "@/lib/i18n";
import {
  chapterPreviewKey,
  type ChapterPreviewPayload,
} from "@/lib/chapterPreview";
import { fetchMyNovels, fetchStudioChapter, patchChapter } from "@/lib/studio";

export function ChapterPreviewClient({
  slug,
  chapterParam,
}: {
  slug: string;
  chapterParam: string;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [payload, setPayload] = useState<ChapterPreviewPayload | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const editorHref = `/studio/write/${slug}/${chapterParam}`;
  const chapterNumber = Number.parseInt(chapterParam, 10);
  // Private documents (doc-<uuid>: Struktur Konflik/Outline/Catatan/
  // Tokoh) are not chapters — never preview or publish them, even
  // via a direct URL or a stale sessionStorage payload.
  const isDocument = chapterParam.startsWith("doc-");

  useEffect(() => {
    if (isDocument) return;
    let cancelled = false;
    try {
      const raw = sessionStorage.getItem(chapterPreviewKey(slug, chapterParam));
      if (raw) {
        setPayload(JSON.parse(raw) as ChapterPreviewPayload);
        return;
      }
    } catch {
      // Fall through to the API fetch below.
    }
    if (!Number.isFinite(chapterNumber)) {
      setLoadError(true);
      return;
    }
    void (async () => {
      try {
        const [chapter, novels] = await Promise.all([
          fetchStudioChapter(slug, chapterNumber),
          fetchMyNovels().catch(() => []),
        ]);
        if (cancelled) return;
        const clean = stripChapterTitlePrefix(chapter.title);
        setPayload({
          novelTitle: novels.find((n) => n.slug === slug)?.title ?? "",
          heading: formatChapterTitle(
            chapter.chapterLabel || "Bab",
            chapter.number,
            clean || t.wrUntitled,
          ),
          body: chapter.body,
          authorNote: chapter.authorNote,
          wordCount: chapter.wordCount || countWords(chapter.body),
          isChapter: true,
          isPublished: chapter.isPublished,
          isLocked: chapter.isLocked,
          unlockCostCoins: chapter.unlockCostCoins,
          scheduledAt: chapter.scheduledAt,
        });
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // t only supplies the untitled fallback label.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, chapterParam, chapterNumber, isDocument]);

  const confirmPublish = useCallback(
    async (locked: boolean, price: number, scheduledAt: string | null) => {
      if (!Number.isFinite(chapterNumber)) return;
      setShowPublish(false);
      setPublishing(true);
      setPublishError(null);
      try {
        await patchChapter(slug, chapterNumber, {
          isPublished: true,
          isLocked: locked,
          unlockCostCoins: price,
          scheduledAt,
        });
        setPayload((prev) =>
          prev
            ? {
                ...prev,
                isPublished: true,
                isLocked: locked,
                unlockCostCoins: price,
                scheduledAt,
              }
            : prev,
        );
      } catch {
        setPublishError(t.wrSaveError);
      } finally {
        setPublishing(false);
      }
    },
    [chapterNumber, slug, t],
  );

  const lines = (payload?.body ?? "")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  return (
    <div className="min-h-dvh bg-white text-ink dark:bg-graphite dark:text-white">
      <header className="sticky top-0 z-20 border-b border-ink/10 bg-white dark:border-white/10 dark:bg-graphite">
        <div className="mx-auto flex min-h-[56px] w-full max-w-[820px] items-center gap-2 px-4 py-2 [padding-top:calc(0.5rem+env(safe-area-inset-top))] sm:px-6">
          <Link
            href={editorHref}
            className="aks-btn-ghost aks-btn-sm shrink-0"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
            {t.wrBackToEditor}
          </Link>
          <span className="aks-kicker hidden min-w-0 flex-1 truncate text-center sm:block">
            {t.wrPreview}
          </span>
          <span className="flex-1 sm:hidden" />
          {!isDocument && payload?.isChapter &&
            (payload.isPublished &&
            !(
              payload.scheduledAt &&
              new Date(payload.scheduledAt).getTime() > Date.now()
            ) ? (
              <span className="aks-badge shrink-0 bg-ice-soft px-2 py-1 text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5"><path d="m5 13 4 4L19 7" /></svg>
                {t.wrPublishedBtn}
              </span>
            ) : (
              <button
                type="button"
                disabled={publishing || !Number.isFinite(chapterNumber)}
                onClick={() => setShowPublish(true)}
                className="aks-btn-primary shrink-0"
              >
                {publishing ? t.wrSaving : t.wrPublish}
              </button>
            ))}
        </div>
        {publishError && (
          <p
            role="alert"
            className="mx-auto w-full max-w-[820px] px-4 pb-3 text-sm font-medium text-danger dark:text-danger-bright sm:px-6"
          >
            {publishError}
          </p>
        )}
      </header>

      <main className="mx-auto w-full max-w-[760px] px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-10 sm:px-8">
        {isDocument ? (
          <div className="aks-empty">
            <p className="aks-empty-title">{t.wrPreviewDocumentOnly}</p>
            <button
              type="button"
              onClick={() => router.push(editorHref)}
              className="aks-btn-primary mt-5"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
              {t.wrBackToEditor}
            </button>
          </div>
        ) : loadError ? (
          <div className="aks-empty">
            <p className="aks-empty-title">
              {t.wrPreviewLoadError}
            </p>
            <button
              type="button"
              onClick={() => router.push(editorHref)}
              className="aks-btn-primary mt-5"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
              {t.wrBackToEditor}
            </button>
          </div>
        ) : !payload ? (
          <p className="py-16 text-center text-sm text-ink/50 dark:text-white/50">
            {t.wrPreview}…
          </p>
        ) : (
          <>
            {payload.novelTitle && (
              <p className="aks-kicker block w-full min-w-0 break-words text-center">
                {payload.novelTitle}
              </p>
            )}
            <h1 className="mt-3 block w-full min-w-0 break-words text-center font-reader text-[30px] font-bold leading-[1.15] tracking-[-0.01em] text-ink dark:text-white sm:text-[36px]">
              {payload.heading}
            </h1>
            <div className="mt-10 space-y-6 font-reader text-[19px] leading-[1.85] text-ink/95 dark:text-white/95">
              {lines.map((line, i) => (
                <FormattedBlock
                  key={i}
                  line={line}
                  lang={lang}
                  indent={shouldIndentParagraph(i === 0 ? null : lines[i - 1])}
                />
              ))}
            </div>
            {payload.authorNote.trim() && (
              <aside className="mt-12 border-t border-ink/10 pt-6 dark:border-white/10">
                <p className="aks-kicker">{t.wrAuthorNote}</p>
                <p className="mt-2 whitespace-pre-wrap font-reader text-[17px] italic leading-[1.7] text-ink/80 dark:text-white/80">
                  {payload.authorNote}
                </p>
              </aside>
            )}
            <div className="mt-14 flex flex-wrap items-center justify-center gap-2 border-t border-ink/10 pt-8 dark:border-white/10">
              <Link
                href={editorHref}
                className="aks-btn-secondary"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
                {t.wrBackToEditor}
              </Link>
              {!isDocument && payload.isChapter &&
                (!payload.isPublished ||
                  (payload.scheduledAt &&
                    new Date(payload.scheduledAt).getTime() > Date.now())) && (
                <button
                  type="button"
                  disabled={publishing || !Number.isFinite(chapterNumber)}
                  onClick={() => setShowPublish(true)}
                  className="aks-btn-primary"
                >
                  {publishing ? t.wrSaving : t.wrPublish}
                </button>
              )}
            </div>
          </>
        )}
      </main>

      {!isDocument && showPublish && payload && (
        <PublishDialog
          initialLocked={payload.isLocked}
          initialPrice={payload.unlockCostCoins}
          initialScheduledAt={payload.scheduledAt}
          wordCount={payload.wordCount}
          onCancel={() => setShowPublish(false)}
          onConfirm={(locked, price, scheduledAt) =>
            void confirmPublish(locked, price, scheduledAt)
          }
        />
      )}
    </div>
  );
}
