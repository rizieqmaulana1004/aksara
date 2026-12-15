"use client";

// Dedicated chapter preview page (Maulana, 2026-12-15): preview is
// its own full page like the reader, not a modal over the editor.
// Sticky header carries Kembali ke Editor + Terbitkan (the existing
// publish flow: free/locked dialog, 1,000-word minimum enforced by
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

  useEffect(() => {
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
  }, [slug, chapterParam, chapterNumber]);

  const confirmPublish = useCallback(
    async (locked: boolean, price: number) => {
      if (!Number.isFinite(chapterNumber)) return;
      setShowPublish(false);
      setPublishing(true);
      setPublishError(null);
      try {
        await patchChapter(slug, chapterNumber, {
          isPublished: true,
          isLocked: locked,
          unlockCostCoins: price,
        });
        setPayload((prev) =>
          prev
            ? { ...prev, isPublished: true, isLocked: locked, unlockCostCoins: price }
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
      <header className="sticky top-0 z-20 border-b border-ice-deep/10 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-graphite/95">
        <div className="mx-auto flex min-h-[56px] w-full max-w-[820px] items-center gap-2 px-4 py-2 [padding-top:calc(0.5rem+env(safe-area-inset-top))]">
          <Link
            href={editorHref}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-extrabold text-ice-deep transition hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
          >
            ← {t.wrBackToEditor}
          </Link>
          <span className="aks-kicker hidden min-w-0 flex-1 truncate text-center sm:block">
            {t.wrPreview}
          </span>
          <span className="flex-1 sm:hidden" />
          {payload?.isChapter &&
            (payload.isPublished ? (
              <span className="inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-ice-soft px-4 text-sm font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                ✓ {t.wrPublishedBtn}
              </span>
            ) : (
              <button
                type="button"
                disabled={publishing || !Number.isFinite(chapterNumber)}
                onClick={() => setShowPublish(true)}
                className="aks-btn-primary min-h-[44px] shrink-0 disabled:opacity-50"
              >
                {publishing ? t.wrSaving : t.wrPublish}
              </button>
            ))}
        </div>
        {publishError && (
          <p
            role="alert"
            className="mx-auto w-full max-w-[820px] px-4 pb-3 text-sm font-bold text-red-700 dark:text-red-300"
          >
            {publishError}
          </p>
        )}
      </header>

      <main className="mx-auto w-full max-w-[760px] px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-10 sm:px-8">
        {loadError ? (
          <div className="py-16 text-center">
            <p className="font-bold text-ink/70 dark:text-white/70">
              {t.wrPreviewLoadError}
            </p>
            <button
              type="button"
              onClick={() => router.push(editorHref)}
              className="aks-btn-primary mt-5 min-h-[44px]"
            >
              ← {t.wrBackToEditor}
            </button>
          </div>
        ) : !payload ? (
          <p className="py-16 text-center font-bold text-ink/50 dark:text-white/50">
            {t.wrPreview}…
          </p>
        ) : (
          <>
            {payload.novelTitle && (
              <p className="text-center text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
                {payload.novelTitle}
              </p>
            )}
            <h1 className="mt-3 text-center font-display text-[28px] font-extrabold leading-[1.15] tracking-tight text-navy dark:text-white sm:text-4xl">
              {payload.heading}
            </h1>
            <div className="mt-10 space-y-6 font-reader text-lg leading-[1.85] text-ink/95 dark:text-white/95 sm:text-xl sm:leading-[1.9]">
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
              <aside className="mt-12 border-t border-ice-deep/15 pt-6 dark:border-white/10">
                <p className="aks-kicker">{t.wrAuthorNote}</p>
                <p className="mt-2 whitespace-pre-wrap font-reader text-[17px] italic leading-relaxed text-ink/85 dark:text-white/85">
                  {payload.authorNote}
                </p>
              </aside>
            )}
            <div className="mt-14 flex flex-wrap justify-center gap-3 border-t border-ice-deep/10 pt-8 dark:border-white/10">
              <Link
                href={editorHref}
                className="aks-btn-secondary inline-flex min-h-[44px] items-center"
              >
                ← {t.wrBackToEditor}
              </Link>
              {payload.isChapter && !payload.isPublished && (
                <button
                  type="button"
                  disabled={publishing || !Number.isFinite(chapterNumber)}
                  onClick={() => setShowPublish(true)}
                  className="aks-btn-primary min-h-[44px] disabled:opacity-50"
                >
                  {publishing ? t.wrSaving : t.wrPublish}
                </button>
              )}
            </div>
          </>
        )}
      </main>

      {showPublish && payload && (
        <PublishDialog
          initialLocked={payload.isLocked}
          initialPrice={payload.unlockCostCoins}
          wordCount={payload.wordCount}
          onCancel={() => setShowPublish(false)}
          onConfirm={(locked, price) => void confirmPublish(locked, price)}
        />
      )}
    </div>
  );
}
