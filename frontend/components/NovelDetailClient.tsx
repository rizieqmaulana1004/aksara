"use client";

import Link from "next/link";
import { NovelCover } from "@/components/NovelCover";
import type { NovelDetail } from "@/lib/api";
import { formatCount, genreLabel, relativeTime, useI18n } from "@/lib/i18n";

export function NovelDetailClient({ detail }: { detail: NovelDetail }) {
  const { t, lang } = useI18n();
  const { novel, chapters } = detail;

  return (
    <div className="animate-fade-up pb-4 pt-6">
      {detail.source === "mock" && (
        <p
          role="status"
          className="mb-5 rounded-2xl border border-ember/30 bg-ember-soft px-4 py-2.5 text-sm font-semibold text-ember-deep"
        >
          {t.mockNotice}
        </p>
      )}

      {/* Header band: blurred cover backdrop, cover + meta on top */}
      <section className="relative overflow-hidden rounded-4xl bg-navy-deeper text-white shadow-lift">
        {novel.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={novel.coverUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-md"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-navy-deeper via-navy-deeper/88 to-navy/45"
        />
        <div
          aria-hidden="true"
          className="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-ember/25 blur-3xl"
        />
        <div className="relative flex flex-col gap-7 p-6 sm:flex-row sm:p-10">
          <div className="w-44 shrink-0 sm:w-56">
            <NovelCover
              title={novel.title}
              author={novel.author.displayName}
              coverUrl={novel.coverUrl}
              coverGradient={novel.coverGradient}
              className="aspect-[3/4] w-full"
            />
          </div>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ember-bright">
              <span className="rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/25">
                {genreLabel(t, novel.genre)}
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/25">
                {novel.language.toUpperCase()}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ring-1 ${
                  novel.status === "completed"
                    ? "bg-gold/20 text-gold-bright ring-gold/50"
                    : "bg-emerald-400/15 text-emerald-300 ring-emerald-300/40"
                }`}
              >
                {novel.status === "completed" ? t.completed : t.ongoing}
              </span>
            </p>
            <h1 className="mt-4 font-display text-4xl font-black leading-[1.05] tracking-tight text-balance sm:text-5xl">
              {novel.title}
            </h1>
            <p className="mt-3 text-white/80">
              {t.by}{" "}
              <span className="font-display text-lg font-bold italic text-white">
                {novel.author.displayName}
              </span>
            </p>

            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/55">
                  ★
                </dt>
                <dd className="font-display text-2xl font-black text-gold-bright">
                  {novel.ratingAvg.toFixed(1)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/55">
                  {t.reads}
                </dt>
                <dd className="font-display text-2xl font-black">
                  {formatCount(novel.readsCount, lang)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/55">
                  {t.chapters}
                </dt>
                <dd className="font-display text-2xl font-black">{novel.totalChapters}</dd>
              </div>
              {novel.latestChapterNumber !== null && (
                <div>
                  <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/55">
                    {t.chapter} {novel.latestChapterNumber}
                  </dt>
                  <dd className="max-w-[14rem] truncate pt-1 font-semibold text-white/90">
                    {novel.latestChapterTitle ?? ""}
                    <span className="block text-xs font-semibold text-white/60">
                      {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)}
                    </span>
                  </dd>
                </div>
              )}
            </dl>

            {chapters.length > 0 && (
              <Link
                href={`/novel/${novel.slug}/chapter/${chapters[0].number}`}
                className="mt-7 inline-block rounded-full bg-gradient-to-b from-ember-bright to-ember px-6 py-3 font-bold text-white shadow-glow transition hover:brightness-110 active:scale-[0.98]"
              >
                {t.readNow} →
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Synopsis */}
      <section aria-label={t.synopsis} className="mt-10 max-w-3xl">
        <h2 className="aks-section-title">{t.synopsis}</h2>
        <span
          aria-hidden="true"
          className="mt-3 block h-1 w-14 rounded-full bg-gradient-to-r from-ember to-ember-bright"
        />
        <p className="mt-4 font-reader text-[19px] leading-[1.85] text-ink/90">{novel.synopsis}</p>
      </section>

      {/* Chapter list */}
      <section aria-label={t.chapterList} className="mt-12">
        <div className="flex items-end gap-4">
          <h2 className="aks-section-title">{t.chapterList}</h2>
          <span
            aria-hidden="true"
            className="mb-2 hidden h-px flex-1 bg-gradient-to-r from-ember/60 via-navy/20 to-transparent sm:block"
          />
          <span className="mb-1 text-sm font-bold text-ink/50">
            {chapters.length} {t.chapters}
          </span>
        </div>
        {chapters.length === 0 ? (
          <div className="aks-card mt-6 px-6 py-14 text-center">
            <p aria-hidden="true" className="font-display text-4xl text-navy/25">
              ❦
            </p>
            <p className="mt-2 font-semibold text-ink/60">{t.emptyFeed}</p>
          </div>
        ) : (
          <ul className="aks-card mt-6 divide-y divide-navy/10 overflow-hidden !rounded-3xl">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapter.number}`}
                  className="group flex items-center gap-x-4 gap-y-1 px-5 py-4 transition hover:bg-ember-soft/60"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy/10 font-display text-sm font-black text-navy transition group-hover:bg-navy group-hover:text-white">
                    {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[17px] font-bold text-navy transition group-hover:text-ember-deep">
                      {chapter.title}
                    </span>
                    <span className="block text-xs font-semibold text-ink/50">
                      {t.chapter} {chapter.number}
                      {chapter.wordCount > 0 &&
                        ` · ${formatCount(chapter.wordCount, lang)} ${t.words}`}
                    </span>
                  </span>
                  {chapter.isLocked ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-navy px-3 py-1 text-xs font-extrabold text-gold-bright shadow-card">
                      <span aria-hidden="true">🔒</span> {t.locked} · {chapter.unlockCostCoins}{" "}
                      {t.coins}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                      {t.free}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-bold text-navy/30 transition group-hover:translate-x-0.5 group-hover:text-ember"
                  >
                    →
                  </span>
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
    <div className="aks-card mx-auto my-16 max-w-lg px-6 py-16 text-center">
      <p aria-hidden="true" className="font-display text-6xl font-black text-navy/15">
        ❦
      </p>
      <h1 className="mt-4 font-display text-3xl font-black text-navy">{t.notFoundTitle}</h1>
      <p className="mt-2 font-semibold text-ink/65">{t.notFoundBody}</p>
      <Link href="/" className="aks-btn-primary mt-7">
        {t.backHome}
      </Link>
    </div>
  );
}
