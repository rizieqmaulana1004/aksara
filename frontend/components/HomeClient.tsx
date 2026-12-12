"use client";

import Link from "next/link";
import { NovelCover } from "@/components/NovelCover";
import { formatCount, genreLabel, relativeTime, useI18n } from "@/lib/i18n";
import { GENRES, LANGUAGES, type Genre, type HomeFeed, type Language, type Novel } from "@/lib/mock";

interface HomeClientProps {
  feed: HomeFeed;
  genre?: Genre;
  language?: Language;
}

function filterHref(genre?: Genre, language?: Language): string {
  const params = new URLSearchParams();
  if (genre) params.set("genre", genre);
  if (language) params.set("language", language);
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

function Chip({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-pressed={active}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
        active
          ? "border-navy bg-navy text-white"
          : "border-navy/25 bg-white text-navy hover:border-ember hover:text-ember"
      }`}
    >
      {label}
    </Link>
  );
}

function NovelCard({ novel }: { novel: Novel }) {
  const { t, lang } = useI18n();
  return (
    <article className="w-36 shrink-0 sm:w-44">
      <Link href={`/novel/${novel.slug}`} className="block">
        <NovelCover
          title={novel.title}
          coverUrl={novel.coverUrl}
          coverGradient={novel.coverGradient}
          className="aspect-[3/4] w-full shadow-card"
        />
        <h3 className="mt-2 line-clamp-2 font-display text-base font-bold leading-snug text-navy">
          {novel.title}
        </h3>
      </Link>
      <p className="text-sm text-ink/70">
        {t.by} {novel.author.displayName}
      </p>
      <p className="text-xs text-ink/60">
        {genreLabel(t, novel.genre)} · {novel.language.toUpperCase()} · ★{" "}
        {novel.ratingAvg.toFixed(1)} · {formatCount(novel.readsCount, lang)} {t.reads}
      </p>
    </article>
  );
}

export function HomeClient({ feed, genre, language }: HomeClientProps) {
  const { t, lang } = useI18n();
  const featured = feed.featured;

  return (
    <div className="pb-4">
      {feed.source === "mock" && (
        <p role="status" className="mt-4 rounded-md bg-ember/10 px-4 py-2 text-sm text-ember-deep">
          {t.mockNotice}
        </p>
      )}

      {/* Filter chips: genre + novel language (separate from UI language). */}
      <div className="mt-6 flex flex-col gap-3" aria-label="Filters">
        <div className="flex flex-wrap gap-2">
          <Chip href={filterHref(undefined, language)} active={!genre} label={t.allGenres} />
          {GENRES.map((g) => (
            <Chip
              key={g}
              href={filterHref(g, language)}
              active={genre === g}
              label={genreLabel(t, g)}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink/50">
            {t.novelLanguage}
          </span>
          <Chip href={filterHref(genre, undefined)} active={!language} label={t.allLanguages} />
          {LANGUAGES.map((l) => (
            <Chip
              key={l}
              href={filterHref(genre, l)}
              active={language === l}
              label={l === "id" ? t.languageId : t.languageEn}
            />
          ))}
        </div>
      </div>

      {!featured && (
        <p className="mt-16 text-center text-ink/60">{t.emptyFeed}</p>
      )}

      {featured && (
        <section aria-label={t.heroKicker} className="mt-6 overflow-hidden rounded-2xl bg-navy text-white shadow-card">
          <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-10">
            <div className="w-36 shrink-0 sm:w-44">
              <NovelCover
                title={featured.title}
                coverUrl={featured.coverUrl}
                coverGradient={featured.coverGradient}
                className="aspect-[3/4] w-full shadow-card"
              />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-ember-bright">
                {t.heroKicker} · {genreLabel(t, featured.genre)} · {featured.language.toUpperCase()}
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-5xl">
                {featured.title}
              </h1>
              <p className="mt-2 text-white/80">
                {t.by} {featured.author.displayName} · ★ {featured.ratingAvg.toFixed(1)} ·{" "}
                {formatCount(featured.readsCount, lang)} {t.reads} · {featured.totalChapters}{" "}
                {t.chapters}
              </p>
              <p className="mt-3 max-w-2xl text-white/90">{featured.synopsis}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href={`/novel/${featured.slug}/chapter/1`}
                  className="rounded-full bg-ember px-5 py-2.5 font-semibold text-white hover:bg-ember-deep"
                >
                  {t.readNow}
                </Link>
                <Link
                  href={`/novel/${featured.slug}`}
                  className="rounded-full border border-white/40 px-5 py-2.5 font-semibold hover:bg-white/10"
                >
                  {t.viewDetail}
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {feed.continueReading && (
        <section aria-label={t.continueReading} className="mt-10">
          <h2 className="font-display text-2xl font-bold text-navy">{t.continueReading}</h2>
          <Link
            href={`/novel/${feed.continueReading.novelSlug}/chapter/${feed.continueReading.chapterNumber}`}
            className="mt-3 block rounded-xl bg-white p-4 shadow-card hover:ring-1 hover:ring-ember"
          >
            <p className="font-display text-lg font-bold text-navy">
              {feed.continueReading.novelTitle}
            </p>
            <p className="text-sm text-ink/70">
              {t.chapter} {feed.continueReading.chapterNumber} — {feed.continueReading.chapterTitle}
            </p>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-navy/10"
              role="progressbar"
              aria-valuenow={feed.continueReading.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${feed.continueReading.percent}%`}
            >
              <div className="h-full bg-ember" style={{ width: `${feed.continueReading.percent}%` }} />
            </div>
            <p className="mt-1 text-xs text-ink/60">{feed.continueReading.percent}%</p>
          </Link>
        </section>
      )}

      {feed.popular.length > 0 && (
        <section id="popular" aria-label={t.popular} className="mt-10 scroll-mt-24">
          <h2 className="font-display text-2xl font-bold text-navy">{t.popular}</h2>
          <div className="mt-4 flex gap-5 overflow-x-auto pb-2">
            {feed.popular.map((novel) => (
              <NovelCard key={novel.id} novel={novel} />
            ))}
          </div>
        </section>
      )}

      {feed.recentlyUpdated.length > 0 && (
        <section id="updated" aria-label={t.recentlyUpdated} className="mt-10 scroll-mt-24">
          <h2 className="font-display text-2xl font-bold text-navy">{t.recentlyUpdated}</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {feed.recentlyUpdated.map((novel) => (
              <li key={novel.id} className="rounded-xl bg-white p-4 shadow-card">
                <div className="flex gap-4">
                  <Link href={`/novel/${novel.slug}`} className="w-16 shrink-0">
                    <NovelCover
                      title={novel.title}
                      coverUrl={novel.coverUrl}
                      coverGradient={novel.coverGradient}
                      className="aspect-[3/4] w-16"
                    />
                  </Link>
                  <div className="min-w-0">
                    <Link href={`/novel/${novel.slug}`}>
                      <h3 className="line-clamp-1 font-display text-lg font-bold text-navy">
                        {novel.title}
                      </h3>
                    </Link>
                    <p className="text-sm text-ink/70">
                      {t.by} {novel.author.displayName} · {genreLabel(t, novel.genre)}
                    </p>
                    {novel.latestChapterNumber !== null && (
                      <Link
                        href={`/novel/${novel.slug}/chapter/${novel.latestChapterNumber}`}
                        className="mt-1 block truncate text-sm font-semibold text-ember hover:underline"
                      >
                        {t.chapter} {novel.latestChapterNumber}
                        {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""}
                      </Link>
                    )}
                    <p className="text-xs text-ink/55">
                      {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
