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
      className={`inline-flex min-h-[40px] items-center rounded-full px-4 text-sm font-bold transition active:scale-[0.97] ${
        active
          ? "bg-ice text-navy-deeper shadow-accent ring-1 ring-ice"
          : "bg-white dark:bg-graphite-surface text-navy dark:text-white ring-1 ring-ice-deep/15 dark:ring-white/20 hover:-translate-y-px hover:text-ice-deep dark:hover:text-ice-bright hover:ring-ice/60"
      }`}
    >
      {label}
    </Link>
  );
}

function SectionHeading({ title, kicker }: { title: string; kicker?: string }) {
  return (
    <div className="flex items-end gap-4">
      <div>
        {kicker && <p className="aks-kicker">{kicker}</p>}
        <h2 className="aks-section-title mt-1">{title}</h2>
      </div>
      <span
        aria-hidden="true"
        className="mb-2 hidden h-px flex-1 bg-ice-soft dark:bg-white/15 sm:block"
      />
    </div>
  );
}

function NovelCard({ novel, rank }: { novel: Novel; rank?: number }) {
  const { t, lang } = useI18n();
  return (
    <article className="group w-36 shrink-0 snap-start sm:w-48">
      <Link href={`/novel/${novel.slug}`} className="block">
        <span className="relative block transition duration-300 ease-out group-hover:-translate-y-0.5">
          <NovelCover
            title={novel.title}
            author={novel.author.displayName}
            coverUrl={novel.coverUrl}
            coverTone={novel.coverTone}
            className="aspect-[3/4] w-full"
          />
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className="absolute -left-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ice font-display text-sm font-extrabold text-navy-deeper shadow-accent ring-2 ring-white dark:ring-graphite"
            >
              {rank}
            </span>
          )}
          <span className="absolute right-2 top-2 rounded-full bg-navy-deeper/75 px-2 py-0.5 text-[11px] font-extrabold text-ice-bright backdrop-blur">
            ★ {novel.ratingAvg.toFixed(1)}
          </span>
        </span>
        <h3 className="mt-3 line-clamp-2 font-display text-[17px] font-bold leading-snug text-navy dark:text-white transition group-hover:text-ice-deep dark:group-hover:text-ice-bright">
          {novel.title}
        </h3>
      </Link>
      <p className="mt-0.5 truncate text-sm font-semibold text-ink/65 dark:text-white/65">
        {t.by} {novel.author.displayName}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-ink/55 dark:text-white/55">
        <span className="rounded-full bg-ice-soft dark:bg-white/10 px-2 py-0.5 text-navy dark:text-white">
          {genreLabel(t, novel.genre)}
        </span>
        <span>{novel.language.toUpperCase()}</span>
        <span aria-hidden="true">·</span>
        <span>
          {formatCount(novel.readsCount, lang)} {t.reads}
        </span>
      </p>
      {novel.latestChapterNumber !== null && (
        <p className="mt-1.5 truncate text-xs font-bold text-ice-deep dark:text-ice-bright">
          {t.chapter} {novel.latestChapterNumber}
          {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""}
        </p>
      )}
    </article>
  );
}

export function HomeClient({ feed, genre, language }: HomeClientProps) {
  const { t, lang } = useI18n();
  const featured = feed.featured;

  return (
    <div className="animate-fade-up pb-4">
      {feed.source === "mock" && (
        <p
          role="status"
          className="mt-5 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright"
        >
          {t.mockNotice}
        </p>
      )}

      {/* Filter chips: genre + novel language (separate from UI language). */}
      <div className="mt-7 flex flex-col gap-3" aria-label="Filters">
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
          <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/45 dark:text-white/45">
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
        <div className="aks-card mt-14 px-6 py-16 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ❦
          </p>
          <p className="mt-3 font-semibold text-ink/60 dark:text-white/60">{t.emptyFeed}</p>
        </div>
      )}

      {featured && (
        <section
          aria-label={t.heroKicker}
          className="relative mt-7 overflow-hidden rounded-3xl bg-white ring-1 ring-ice-deep/15 dark:bg-graphite dark:ring-white/10 text-ink dark:text-white shadow-lift"
        >
          {/* Blurred cover backdrop + navy/ice atmosphere */}
          {featured.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={featured.coverUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full scale-110 object-cover opacity-0 blur-md dark:opacity-45"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-white dark:bg-graphite/80"
          />
          <div
            aria-hidden="true"
          />
          <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:gap-7 sm:p-10 lg:p-12">
            <Link
              href={`/novel/${featured.slug}`}
              className="w-36 shrink-0 transition duration-300 hover:-translate-y-0.5 sm:w-52"
            >
              <NovelCover
                title={featured.title}
                author={featured.author.displayName}
                coverUrl={featured.coverUrl}
                coverTone={featured.coverTone}
                className="aspect-[3/4] w-full"
              />
            </Link>
            <div className="min-w-0">
              <p className="inline-flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
                <span className="rounded-full bg-ice px-2.5 py-1 text-navy-deeper shadow-accent">
                  {t.heroKicker}
                </span>
                <span>
                  {genreLabel(t, featured.genre)} · {featured.language.toUpperCase()}
                </span>
              </p>
              <h1 className="mt-4 font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-balance sm:text-5xl lg:text-6xl">
                {featured.title}
              </h1>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-ink/85 dark:text-white/85">
                <span>
                  {t.by} <span className="text-ink dark:text-white">{featured.author.displayName}</span>
                </span>
                <span className="text-ice-deep dark:text-ice-bright">★ {featured.ratingAvg.toFixed(1)}</span>
                <span>
                  {formatCount(featured.readsCount, lang)} {t.reads}
                </span>
                <span>
                  {featured.totalChapters} {t.chapters}
                </span>
              </p>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink/85 dark:text-white/85 sm:text-[17px]">
                {featured.synopsis}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={`/novel/${featured.slug}/chapter/1`}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-ice px-6 font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] sm:flex-none"
                >
                  {t.readNow} →
                </Link>
                <Link
                  href={`/novel/${featured.slug}`}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-ice-soft dark:bg-white/10 px-6 font-bold ring-1 ring-ice-deep/20 dark:ring-white/35 backdrop-blur transition hover:bg-ice/25 dark:hover:bg-white/20 active:scale-[0.98] sm:flex-none"
                >
                  {t.viewDetail}
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {feed.continueReading && (
        <section aria-label={t.continueReading} className="mt-12">
          <SectionHeading title={t.continueReading} />
          <Link
            href={`/novel/${feed.continueReading.novelSlug}/chapter/${feed.continueReading.chapterNumber}`}
            className="aks-card group mt-5 block p-5 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift hover:ring-ice/40 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-display text-xl font-bold text-navy dark:text-white group-hover:text-ice-deep dark:group-hover:text-ice-bright">
                {feed.continueReading.novelTitle}
              </p>
              <p className="text-sm font-bold text-ice-deep dark:text-ice-bright">{feed.continueReading.percent}%</p>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink/65 dark:text-white/65">
              {t.chapter} {feed.continueReading.chapterNumber} — {feed.continueReading.chapterTitle}
            </p>
            <div
              className="mt-4 h-2.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
              role="progressbar"
              aria-valuenow={feed.continueReading.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${feed.continueReading.percent}%`}
            >
              <div
                className="h-full rounded-full bg-ice"
                style={{ width: `${feed.continueReading.percent}%` }}
              />
            </div>
          </Link>
        </section>
      )}

      {feed.popular.length > 0 && (
        <section id="popular" aria-label={t.popular} className="mt-14 scroll-mt-28">
          <SectionHeading title={t.popular} />
          <div className="aks-rail -mx-4 mt-6 flex gap-4 overflow-x-auto px-4 pb-3 pt-2 sm:-mx-6 sm:gap-6 sm:px-6 lg:-mx-8 lg:px-8">
            {feed.popular.map((novel, i) => (
              <NovelCard key={novel.id} novel={novel} rank={i + 1} />
            ))}
          </div>
        </section>
      )}

      {feed.recentlyUpdated.length > 0 && (
        <section id="updated" aria-label={t.recentlyUpdated} className="mt-12 scroll-mt-28">
          <SectionHeading title={t.recentlyUpdated} />
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {feed.recentlyUpdated.map((novel) => (
              <li
                key={novel.id}
                className="aks-card group p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex gap-4">
                  <Link
                    href={`/novel/${novel.slug}`}
                    className="w-[4.5rem] shrink-0 transition duration-300 group-hover:-translate-y-0.5"
                  >
                    <NovelCover
                      title={novel.title}
                      coverUrl={novel.coverUrl}
                      coverTone={novel.coverTone}
                      className="aspect-[3/4] w-full"
                      bare
                    />
                  </Link>
                  <div className="min-w-0 py-0.5">
                    <Link href={`/novel/${novel.slug}`}>
                      <h3 className="line-clamp-1 font-display text-lg font-bold text-navy dark:text-white transition group-hover:text-ice-deep dark:group-hover:text-ice-bright">
                        {novel.title}
                      </h3>
                    </Link>
                    <p className="mt-0.5 truncate text-sm font-semibold text-ink/65 dark:text-white/65">
                      {t.by} {novel.author.displayName} · {genreLabel(t, novel.genre)}
                    </p>
                    {novel.latestChapterNumber !== null && (
                      <Link
                        href={`/novel/${novel.slug}/chapter/${novel.latestChapterNumber}`}
                        className="mt-2 block truncate text-sm font-extrabold text-ice-deep dark:text-ice-bright hover:underline"
                      >
                        {t.chapter} {novel.latestChapterNumber}
                        {novel.latestChapterTitle ? ` — ${novel.latestChapterTitle}` : ""}
                      </Link>
                    )}
                    <p className="mt-1 text-xs font-semibold text-ink/50 dark:text-white/50">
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
