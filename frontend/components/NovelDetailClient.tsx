"use client";

import Link from "next/link";
import { NovelCover } from "@/components/NovelCover";
import type { NovelDetail } from "@/lib/api";
import { formatCount, genreLabel, relativeTime, useI18n } from "@/lib/i18n";

export function NovelDetailClient({ detail }: { detail: NovelDetail }) {
  const { t, lang } = useI18n();
  const { novel, chapters } = detail;

  return (
    <div className="pb-4 pt-6">
      {detail.source === "mock" && (
        <p role="status" className="mb-4 rounded-md bg-ember/10 px-4 py-2 text-sm text-ember-deep">
          {t.mockNotice}
        </p>
      )}
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="w-40 shrink-0 sm:w-52">
          <NovelCover
            title={novel.title}
            coverUrl={novel.coverUrl}
            coverGradient={novel.coverGradient}
            className="aspect-[3/4] w-full shadow-card"
          />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-ember">
            {genreLabel(t, novel.genre)} · {novel.language.toUpperCase()} ·{" "}
            {novel.status === "completed" ? t.completed : t.ongoing}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-navy sm:text-4xl">
            {novel.title}
          </h1>
          <p className="mt-2 text-ink/75">
            {t.by} <span className="font-semibold">{novel.author.displayName}</span>
          </p>
          <p className="mt-1 text-sm text-ink/65">
            ★ {novel.ratingAvg.toFixed(1)} · {formatCount(novel.readsCount, lang)} {t.reads} ·{" "}
            {novel.totalChapters} {t.chapters}
            {novel.latestChapterNumber !== null && (
              <>
                {" "}· {t.chapter} {novel.latestChapterNumber}
                {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""} (
                {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)})
              </>
            )}
          </p>
          <h2 className="mt-5 font-display text-xl font-bold text-navy">{t.synopsis}</h2>
          <p className="mt-1 max-w-2xl leading-relaxed text-ink/85">{novel.synopsis}</p>
          {chapters.length > 0 && (
            <Link
              href={`/novel/${novel.slug}/chapter/${chapters[0].number}`}
              className="mt-5 inline-block rounded-full bg-ember px-5 py-2.5 font-semibold text-white hover:bg-ember-deep"
            >
              {t.readNow}
            </Link>
          )}
        </div>
      </div>

      <section aria-label={t.chapterList} className="mt-10">
        <h2 className="font-display text-2xl font-bold text-navy">{t.chapterList}</h2>
        {chapters.length === 0 ? (
          <p className="mt-3 text-ink/60">{t.emptyFeed}</p>
        ) : (
          <ul className="mt-4 divide-y divide-navy/10 rounded-xl bg-white shadow-card">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapter.number}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 hover:bg-paper"
                >
                  <span className="font-semibold text-navy">
                    {t.chapter} {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{chapter.title}</span>
                  {chapter.wordCount > 0 && (
                    <span className="text-xs text-ink/55">
                      {formatCount(chapter.wordCount, lang)} {t.words}
                    </span>
                  )}
                  {chapter.isLocked ? (
                    <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-semibold text-white">
                      🔒 {t.locked} · {chapter.unlockCostCoins} {t.coins}
                    </span>
                  ) : (
                    <span className="rounded-full bg-ember/15 px-2.5 py-0.5 text-xs font-semibold text-ember-deep">
                      {t.free}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function NovelNotFound() {
  const { t } = useI18n();
  return (
    <div className="py-20 text-center">
      <h1 className="font-display text-3xl font-bold text-navy">{t.notFoundTitle}</h1>
      <p className="mt-2 text-ink/70">{t.notFoundBody}</p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-full bg-ember px-5 py-2.5 font-semibold text-white hover:bg-ember-deep"
      >
        {t.backHome}
      </Link>
    </div>
  );
}
