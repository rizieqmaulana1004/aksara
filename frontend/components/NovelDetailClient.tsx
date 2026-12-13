"use client";

import Link from "next/link";
import {
  HeartIcon,
  LikeButton,
  formatLikeRating,
  formatRatingPercent,
} from "@/components/LikeButton";
import { LibraryToggleButton } from "@/components/LibraryToggleButton";
import { CreateFanficButton } from "@/components/FanficUi";
import { NovelCover } from "@/components/NovelCover";
import type { NovelDetail } from "@/lib/api";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, genreLabel, novelStatusLabel, relativeTime, useI18n, type Dict } from "@/lib/i18n";
import { FACET_ORDER, tagLabel } from "@/lib/tags";

const FACET_LABEL_KEY: Record<string, keyof Dict> = {
  mc_type: "facetMcType",
  trope: "facetTrope",
  theme: "facetTheme",
  setting: "facetSetting",
  mood: "facetMood",
  ending: "facetEnding",
  pov: "facetPov",
  mc_power: "facetMcPower",
  target_reader: "facetTargetReader",
  age_rating: "facetAgeRating",
  update_frequency: "facetUpdateFrequency",
};

function StarIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function countryName(code: string, lang: "id" | "en"): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function NovelDetailClient({ detail }: { detail: NovelDetail }) {
  const { t, lang } = useI18n();
  const { novel, chapters } = detail;

  return (
    <div className="pb-4 pt-6">
      {detail.source === "mock" && (
        <p
          role="status"
          className="mb-5 rounded-2xl border border-ice/30 bg-ice-soft dark:bg-ice/15 px-4 py-2.5 text-sm font-semibold text-ice-deep dark:text-ice-bright"
        >
          {t.mockNotice}
        </p>
      )}

      {/* Header band: blurred cover backdrop, cover + meta on top */}
      <section className="relative overflow-hidden rounded-3xl bg-white ring-1 ring-ice-deep/15 dark:bg-graphite dark:ring-white/10 text-ink dark:text-white shadow-lift">
        {novel.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={novel.coverUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-15 blur-md grayscale dark:opacity-25"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-ice-soft/70 dark:bg-graphite/85"
        />
        <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:gap-8 sm:p-10 lg:gap-10 lg:p-12">
          <div className="w-36 shrink-0 sm:w-60 lg:w-64">
            <NovelCover
              title={novel.title}
              author={novel.author.displayName}
              genre={genreLabel(t, novel.genre)}
              coverUrl={novel.coverUrl}
              coverTone={novel.coverTone}
              className="aspect-[3/4] w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
              <span className="rounded-full bg-ice-soft dark:bg-white/10 px-2.5 py-1 ring-1 ring-ice-deep/20 dark:ring-white/25">
                {genreLabel(t, novel.genre)}
              </span>
              <span className="rounded-full bg-ice-soft dark:bg-white/10 px-2.5 py-1 ring-1 ring-ice-deep/20 dark:ring-white/25">
                {novel.language === "id" && novel.country === "ID"
                  ? countryName(novel.country, lang)
                  : `${novel.language === "en" ? t.languageEn : t.languageId} · ${countryName(novel.country, lang)}`}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ring-1 ${
                  novel.status === "completed"
                    ? "bg-white/70 text-ice-deep ring-1 ring-ice-deep/30 dark:bg-white/10 dark:text-ice-bright dark:ring-ice-bright/40"
                    : "bg-ice-deep text-white ring-1 ring-ice-deep dark:bg-ice-bright dark:text-graphite dark:ring-ice-bright"
                }`}
              >
                {novelStatusLabel(t, novel.status)}
              </span>
            </p>
            <h1 className="mt-4 break-words font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-balance sm:text-5xl">
              {novel.title}
            </h1>
            <p className="mt-3 text-ink/80 dark:text-white/80">
              {t.by}{" "}
              <span className="font-display text-lg font-bold text-ink dark:text-white">
                {novel.author.displayName}
              </span>
            </p>
            {novel.fanficOf && (
              <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full bg-ice-soft px-3 py-1 text-sm font-bold text-ice-deep ring-1 ring-ice/40 dark:bg-ice/15 dark:text-ice-bright">
                {t.fanficOf}{" "}
                <Link href={`/novel/${novel.fanficOf.slug}`} className="underline-offset-2 hover:underline">
                  {novel.fanficOf.title}
                </Link>
                <span className="font-semibold opacity-80">
                  {t.fanficByOriginal.replace("{name}", novel.fanficOf.authorName)}
                </span>
              </p>
            )}

            <dl className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 dark:bg-white/5 dark:ring-white/10">
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/55 dark:text-white/55">
                  {t.mpRating}
                </dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-display text-2xl font-extrabold text-ice-deep dark:text-ice-bright">
                  <StarIcon className="h-5 w-5 shrink-0 text-ice-deep dark:text-ice-bright" />
                  {formatLikeRating(novel) ?? (
                    <span className="text-base font-bold text-ink/55 dark:text-white/55">
                      {t.mpNoRating}
                    </span>
                  )}
                </dd>
              </div>
              <div className="rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 dark:bg-white/5 dark:ring-white/10">
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/55 dark:text-white/55">
                  {t.likesLabel}
                </dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-display text-2xl font-extrabold">
                  <HeartIcon filled className="h-5 w-5 shrink-0 text-ice-deep dark:text-ice-bright" />
                  {formatCount(novel.likesCount, lang)}
                </dd>
              </div>
              <div className="rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 dark:bg-white/5 dark:ring-white/10">
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/55 dark:text-white/55">
                  {t.readersLabel}
                </dt>
                <dd className="mt-0.5 font-display text-2xl font-extrabold">
                  {formatCount(novel.readsCount, lang)}
                </dd>
              </div>
              <div className="rounded-2xl bg-ice-soft px-4 py-3 ring-1 ring-ice-deep/10 dark:bg-white/5 dark:ring-white/10">
                <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/55 dark:text-white/55">
                  {t.chapters}
                </dt>
                <dd className="mt-0.5 font-display text-2xl font-extrabold">{novel.totalChapters}</dd>
              </div>
            </dl>

            {novel.latestChapterNumber !== null && (
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 rounded-2xl px-1 text-[15px] text-ink/85 dark:text-white/85">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/55 dark:text-white/55">
                  {t.studioLatestChapter}
                </span>
                <span className="min-w-0 font-bold [overflow-wrap:anywhere]">
                  {formatChapterTitle(
                    novel.latestChapterLabel,
                    novel.latestChapterNumber,
                    novel.latestChapterTitle,
                  )}
                </span>
                <span aria-hidden="true" className="text-ice-deep/50 dark:text-ice-bright/60">·</span>
                <span className="text-sm font-semibold text-ink/60 dark:text-white/60">
                  {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)}
                </span>
              </p>
            )}

            <div className="mt-7 flex flex-wrap items-start gap-2.5 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-[calc(50%-5px)] sm:[&>*]:flex-none sm:[&>*]:basis-auto">
              {chapters.length > 0 && (
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapters[0].number}`}
                  className="inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-full bg-ice-deep px-6 font-bold text-white shadow-card transition hover:bg-navy active:scale-[0.98] dark:bg-ice-bright dark:text-graphite dark:hover:bg-white"
                >
                  {t.readNow} →
                </Link>
              )}
              <LibraryToggleButton novel={novel} />
              <LikeButton
                slug={novel.slug}
                initialLikes={novel.likesCount}
                initialLiked={novel.likedByMe}
              />
              {/* Fanfic CTA lives in the license section below (one
                  clear action, not a duplicate in the header). */}
            </div>
          </div>
        </div>
      </section>

      {/* Synopsis */}
      {novel.synopsis.trim() !== "" && (
      <section aria-label={t.synopsis} className="mt-10 max-w-3xl">
        <h2 className="aks-section-title">{t.synopsis}</h2>
        <span
          aria-hidden="true"
          className="mt-3 block h-1 w-14 rounded-full bg-ice-deep dark:bg-ice-bright"
        />
        <p className="mt-4 whitespace-pre-line break-words font-reader text-[19px] leading-[1.85] text-ink/90 dark:text-white/90">{novel.synopsis}</p>
      </section>
      )}

      {/* Fanfic license (Fase 3) */}
      {novel.fanficLicenseEnabled && (
        <section
          aria-label={t.fanficLicenseTitle}
          className="mt-10 max-w-3xl rounded-3xl border border-ice/40 bg-ice-soft/60 p-5 dark:bg-ice/10 sm:p-6"
        >
          <h2 className="font-display text-xl font-extrabold text-ice-deep dark:text-ice-bright">
            {t.fanficLicenseOpen}
          </h2>
          {novel.fanficAuthorSharePercent !== null &&
            novel.fanficAuthorSharePercent !== undefined && (
              <p className="mt-2 font-semibold text-ink/75 dark:text-white/75">
                {t.fanficListedRate.replace(
                  "{percent}",
                  String(novel.fanficAuthorSharePercent),
                )}
              </p>
            )}
          {novel.fanficLicenseTerms && (
            <p className="mt-2 text-sm font-semibold italic text-ink/60 dark:text-white/60">
              {novel.fanficLicenseTerms}
            </p>
          )}
          <div className="mt-4">
            <CreateFanficButton novel={novel} />
          </div>
        </section>
      )}

      {/* Classification: facet tags grouped, tidy rows */}
      {novel.tags.length > 0 && (
        <section aria-label={t.classification} className="mt-12">
          <h2 className="aks-section-title">{t.classification}</h2>
          <span aria-hidden="true" className="mt-3 block h-1 w-14 rounded-full bg-ice-deep dark:bg-ice-bright" />
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {FACET_ORDER.map((facet) => {
              const tags = novel.tags.filter((tag) => tag.facet === facet);
              if (tags.length === 0) return null;
              return (
                <div
                  key={facet}
                  className="rounded-2xl bg-ice-soft/60 p-4 ring-1 ring-ice-deep/10 transition duration-300 hover:bg-ice-soft dark:bg-white/5 dark:ring-white/10 dark:hover:bg-ice/10"
                >
                  <dt className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ink/50 dark:text-white/50">
                    {FACET_LABEL_KEY[facet] ? String(t[FACET_LABEL_KEY[facet]]) : facet.replace(/_/g, " ")}
                  </dt>
                  <dd className="mt-2.5 flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <Link
                        key={tag.slug}
                        href={`/?tags=${tag.slug}`}
                        className="inline-flex min-h-[44px] items-center rounded-full bg-ice-soft px-3 text-[13px] font-bold text-ice-deep ring-1 ring-ice/30 transition hover:bg-ice/25 active:scale-[0.97] dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/25 dark:hover:bg-ice/25"
                      >
                        {tagLabel(tag, lang)}
                      </Link>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}

      {/* Chapter list */}
      <section aria-label={t.chapterList} className="mt-12">
        <div className="flex items-end gap-4">
          <h2 className="aks-section-title">{t.chapterList}</h2>
          <span
            aria-hidden="true"
            className="mb-2 hidden h-px flex-1 bg-ice-soft dark:bg-white/15 sm:block"
          />
          <span className="mb-1 text-sm font-bold text-ink/50 dark:text-white/50">
            {chapters.length} {t.chapters}
          </span>
        </div>
        {chapters.length === 0 ? (
          <div className="aks-card mt-6 px-6 py-14 text-center">
            <p aria-hidden="true" className="font-display text-4xl text-navy/25 dark:text-white/25">
              ❦
            </p>
            <p className="mt-2 font-semibold text-ink/60 dark:text-white/60">{t.noChaptersYet}</p>
          </div>
        ) : (
          <ul className="aks-card mt-6 divide-y divide-ice-deep/15 dark:divide-white/10 overflow-hidden !rounded-3xl">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapter.number}`}
                  className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 transition hover:bg-ice-soft/60 dark:hover:bg-ice/10"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ice-soft dark:bg-white/10 font-display text-sm font-extrabold text-navy dark:text-white transition group-hover:bg-navy group-hover:text-white dark:group-hover:bg-ice-bright dark:group-hover:text-graphite">
                    {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-display text-[17px] font-bold text-navy dark:text-white transition group-hover:text-ice-deep dark:group-hover:text-ice-bright">
                      {formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
                    </span>
                    {(chapter.wordCount > 0 || chapter.publishedAt) && (
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-ink/50 dark:text-white/50">
                        {chapter.wordCount > 0 && (
                          <span>
                            {formatCount(chapter.wordCount, lang)} {t.words}
                          </span>
                        )}
                        {chapter.wordCount > 0 && chapter.publishedAt && (
                          <span aria-hidden="true" className="text-ice">·</span>
                        )}
                        {chapter.publishedAt && (
                          <span>{relativeTime(chapter.publishedAt, lang)}</span>
                        )}
                      </span>
                    )}
                  </span>
                  {chapter.isLocked ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ice-soft px-3 py-1 text-xs font-extrabold text-ice-deep shadow-card ring-1 ring-ice/40 dark:bg-graphite-raised dark:text-ice-bright dark:ring-ice/30">
                      <LockIcon /> {t.locked} · {chapter.unlockCostCoins}{" "}
                      {t.coins}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-ice-soft dark:bg-ice/15 px-3 py-1 text-xs font-extrabold text-ice-deep dark:text-ice-bright">
                      {t.free}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-bold text-navy/30 dark:text-white/30 transition group-hover:translate-x-0.5 group-hover:text-ice"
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
      <p aria-hidden="true" className="font-display text-6xl font-extrabold text-navy/15 dark:text-white/15">
        ❦
      </p>
      <h1 className="mt-4 font-display text-3xl font-extrabold text-navy dark:text-white">{t.notFoundTitle}</h1>
      <p className="mt-2 font-semibold text-ink/65 dark:text-white/65">{t.notFoundBody}</p>
      <Link href="/" className="aks-btn-primary mt-7">
        {t.backHome}
      </Link>
    </div>
  );
}
