"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  HeartIcon,
  LikeButton,
  formatLikeRating,
} from "@/components/LikeButton";
import { AdultBadge } from "@/components/AdultBadge";
import { LibraryToggleButton } from "@/components/LibraryToggleButton";
import { CreateFanficButton } from "@/components/FanficUi";
import { AudiobookPlayer } from "@/components/AudiobookPlayer";
import { NovelCover } from "@/components/NovelCover";
import { ReportButton } from "@/components/ReportButton";
import { PlagiarismClaimButton } from "@/components/PlagiarismClaim";
import { SynopsisText } from "@/components/SynopsisText";
import { fetchNovelAuthed, type NovelDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isAdultNovel, type Novel } from "@/lib/mock";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, genreLabel, novelStatusLabel, relativeTime, useI18n, type Dict } from "@/lib/i18n";
import { FACET_ORDER, tagLabel } from "@/lib/tags";
import { siteUrl } from "@/lib/site";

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
  const router = useRouter();
  const { user } = useAuth();
  const { chapters } = detail;
  // SSR detail is anonymous, so fanfic-license deal metadata
  // (share/terms) arrives redacted; a logged-in reader re-fetches
  // with auth so the license section/dialog show the real terms.
  const [novel, setNovel] = useState<Novel>(detail.novel);
  useEffect(() => {
    setNovel(detail.novel);
  }, [detail.novel]);
  useEffect(() => {
    if (!user || detail.source !== "api" || !detail.novel.fanficLicenseEnabled) {
      return;
    }
    let cancelled = false;
    fetchNovelAuthed(detail.novel.slug)
      .then((fresh) => {
        if (!cancelled && fresh.slug === detail.novel.slug) setNovel(fresh);
      })
      .catch(() => {
        // Keep the redacted SSR copy; the dialog still works and
        // the backend enforces the real listed rate on submit.
      });
    return () => {
      cancelled = true;
    };
  }, [user, detail.source, detail.novel.slug, detail.novel.fanficLicenseEnabled]);

  const bookJsonLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: novel.title,
    author: { "@type": "Person", name: novel.author.displayName },
    inLanguage: novel.language,
    genre: genreLabel(t, novel.genre),
    ...(novel.synopsis.trim()
      ? { description: novel.synopsis.trim().slice(0, 500) }
      : {}),
    url: siteUrl(`/novel/${novel.slug}`),
    ...(novel.coverUrl ? { image: novel.coverUrl } : {}),
  };

  return (
    <div className="pb-4 pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(bookJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      {detail.source === "mock" && (
        <p
          role="status"
          className="mb-5 border-l-2 border-ice-deep/60 py-1 pl-3 text-sm font-medium text-ink/70 dark:border-ice-bright/60 dark:text-white/70"
        >
          {t.mockNotice}
        </p>
      )}

      {/* Header: flat ground, cover + meta. No blurred backdrop. */}
      <section className="border-b border-ink/15 pb-8 text-ink dark:border-white/15 dark:text-white">
        <div className="flex flex-col gap-6 sm:flex-row sm:gap-8 lg:gap-10">
          <div className="relative w-36 shrink-0 sm:w-52 lg:w-56">
            <NovelCover
              title={novel.title}
              author={novel.author.displayName}
              genre={genreLabel(t, novel.genre)}
              coverUrl={novel.coverUrl}
              coverTone={novel.coverTone}
              reserveTopRight={isAdultNovel(novel)}
              className="aspect-[3/4] w-full"
            />
            {isAdultNovel(novel) && (
              <AdultBadge className="absolute right-2 top-2" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ice-deep dark:text-ice-bright">
              {`${genreLabel(t, novel.genre)} · `}
              <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
                {`${novel.language === "id" && novel.country === "ID" ? countryName(novel.country, lang) : `${novel.language === "en" ? t.languageEn : t.languageId} · ${countryName(novel.country, lang)}`} · ${novelStatusLabel(t, novel.status)}`}
              </span>
            </p>
            <h1 className="mt-3 break-words font-reader text-[32px] font-bold leading-[1.12] tracking-[-0.015em] text-balance sm:text-[44px]">
              {novel.title}
            </h1>
            <p className="mt-3 text-[15px] text-ink/70 dark:text-white/70">
              {`${t.by} `}
              {novel.author.id ? (
                <Link
                  href={`/users/${novel.author.id}`}
                  className="font-semibold text-ink underline-offset-4 hover:text-ice-deep hover:underline dark:text-white dark:hover:text-ice-bright"
                >
                  {novel.author.displayName}
                </Link>
              ) : (
                <span className="font-semibold text-ink dark:text-white">
                  {novel.author.displayName}
                </span>
              )}
            </p>
            {novel.fanficOf && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ice-deep dark:text-ice-bright">
                {`${t.fanficOf} `}
                <Link href={`/novel/${novel.fanficOf.slug}`} className="underline-offset-2 hover:underline">
                  {novel.fanficOf.title}
                </Link>
                <span className="font-semibold opacity-80">
                  {t.fanficByOriginal.replace("{name}", novel.fanficOf.authorName)}
                </span>
              </p>
            )}

            {novel.isPublic === false && (
              <p role="status" className="mt-4 inline-flex rounded-md bg-ice-soft px-3 py-1.5 text-[13px] font-medium leading-5 text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                {lang === "id"
                  ? "Draf privat — hanya kamu yang bisa melihat halaman ini. Novel tampil publik setelah bab pertama terbit."
                  : "Private draft — only you can see this page. It goes public when the first chapter is published."}
              </p>
            )}
            {novel.totalChapters === 0 && novel.readsCount === 0 && novel.likesCount === 0 ? (
              <p className="mt-6 border-t border-ink/10 pt-5 font-reader text-[17px] italic text-ink/65 dark:border-white/10 dark:text-white/65">
                {lang === "id"
                  ? "Belum ada bab terbit — cerita ini masih disiapkan penulisnya."
                  : "No published chapters yet — this story is still being prepared."}
              </p>
            ) : (
            <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-t border-ink/10 pt-5 dark:border-white/10">
              <div>
                <dt className="aks-stat-label">
                  {t.mpRating}
                </dt>
                <dd className="aks-stat-num mt-1 flex items-center gap-1.5 text-ice-deep dark:text-ice-bright">
                  <StarIcon className="h-5 w-5 shrink-0" />
                  {formatLikeRating(novel) ?? (
                    <span className="text-base font-semibold text-ink/55 dark:text-white/55">
                      {t.mpNoRating}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="aks-stat-label">
                  {t.likesLabel}
                </dt>
                <dd className="aks-stat-num mt-1 flex items-center gap-1.5">
                  <HeartIcon filled className="h-5 w-5 shrink-0 text-ice-deep dark:text-ice-bright" />
                  {formatCount(novel.likesCount, lang)}
                </dd>
              </div>
              <div>
                <dt className="aks-stat-label">
                  {t.readersLabel}
                </dt>
                <dd className="aks-stat-num mt-1">
                  {formatCount(novel.readsCount, lang)}
                </dd>
              </div>
              <div>
                <dt className="aks-stat-label">
                  {t.chapters}
                </dt>
                <dd className="aks-stat-num mt-1">{novel.totalChapters}</dd>
              </div>
            </dl>
            )}

            {novel.latestChapterNumber !== null && (
              <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[15px] text-ink/85 dark:text-white/85">
                <span className="aks-meta">
                  {t.studioLatestChapter}
                </span>
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                  {formatChapterTitle(
                    novel.latestChapterLabel,
                    novel.latestChapterNumber,
                    novel.latestChapterTitle,
                  )}
                </span>
                <span aria-hidden="true" className="text-ice-deep/50 dark:text-ice-bright/60">{" · "}</span>
                <span className="aks-meta">
                  {relativeTime(novel.latestChapterPublishedAt ?? novel.updatedAt, lang)}
                </span>
              </p>
            )}

            <div className="mt-7 flex flex-wrap items-start gap-2.5 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-[calc(50%-5px)] sm:[&>*]:flex-none sm:[&>*]:basis-auto">
              {chapters.length > 0 && (
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapters[0].number}`}
                  className="aks-btn-primary whitespace-nowrap"
                >
                  {`${t.readNow} →`}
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
            <div className="mt-2 flex flex-wrap items-center gap-x-4">
              <ReportButton targetType="novel" targetId={novel.id} />
              <PlagiarismClaimButton
                novelId={novel.id}
                slug={novel.slug}
                title={novel.title}
                authorId={novel.author.id}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Body: synopsis + fanfic license in the reading column,
          classification beside it on wide screens instead of a
          narrow left stack with an empty right half. */}
      <div
        className={
          novel.tags.length > 0 &&
          (novel.synopsis.trim() !== "" || novel.fanficLicenseEnabled)
            ? "grid gap-x-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
            : undefined
        }
      >
        <div className="min-w-0">
      {/* Synopsis */}
      {novel.synopsis.trim() !== "" && (
      <section aria-label={t.synopsis} className="mt-10 max-w-3xl">
        <h2 className="aks-section-title">{t.synopsis}</h2>
        <div className="mt-3">
          <SynopsisText
            text={novel.synopsis}
            clampClass="line-clamp-5"
            expandThreshold={420}
            className="font-reader text-[18px] leading-[1.8] text-ink/90 dark:text-white/90"
          />
        </div>
      </section>
      )}

      {/* Fanfic license (Fase 3) */}
      {novel.fanficLicenseEnabled && (
        <section
          aria-label={t.fanficLicenseTitle}
          className="mt-10 max-w-3xl border-l-2 border-ice-deep/50 py-1 pl-5 dark:border-ice-bright/50"
        >
          <h2 className="aks-h2">
            {t.fanficLicenseOpen}
          </h2>
          {novel.fanficAuthorSharePercent !== null &&
            novel.fanficAuthorSharePercent !== undefined && (
              <p className="mt-2 text-[15px] leading-6 text-ink/75 dark:text-white/75">
                {t.fanficListedRate.replace(
                  "{percent}",
                  String(novel.fanficAuthorSharePercent),
                )}
              </p>
            )}
          {novel.fanficLicenseTerms && (
            <p className="aks-meta mt-2 italic">
              {novel.fanficLicenseTerms}
            </p>
          )}
          <div className="mt-4">
            <CreateFanficButton novel={novel} />
          </div>
        </section>
      )}

        </div>
      {/* Classification: one compact definition list — facet name in
          the left column, its tags as plain links on the right. */}
      {novel.tags.length > 0 && (
        <section aria-label={t.classification} className="mt-12 min-w-0 lg:mt-10">
          <h2 className="aks-section-title">{t.classification}</h2>
          <dl
            className={`mt-4 border-t border-ink/10 dark:border-white/10 ${
              novel.synopsis.trim() === "" && !novel.fanficLicenseEnabled
                ? "lg:grid lg:grid-cols-2 lg:gap-x-14"
                : ""
            }`}
          >
            {[
              // Known facets first in canonical order, then any
              // admin-added facet present on this novel (genre is
              // the primary category, shown separately).
              ...FACET_ORDER,
              ...[...new Set(novel.tags.map((tag) => tag.facet))].filter(
                (facet) =>
                  facet !== "genre" &&
                  !(FACET_ORDER as readonly string[]).includes(facet),
              ),
            ].map((facet) => {
              const tags = novel.tags.filter((tag) => tag.facet === facet);
              if (tags.length === 0) return null;
              return (
                <div
                  key={facet}
                  className="grid gap-1 border-b border-ink/[0.07] py-3 dark:border-white/[0.07] sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5"
                >
                  <dt className="aks-stat-label pt-1">
                    {FACET_LABEL_KEY[facet] ? String(t[FACET_LABEL_KEY[facet]]) : facet.replace(/_/g, " ")}
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-x-1 text-[15px] font-medium text-ink/85 dark:text-white/85">
                    {tags.map((tag, i) => (
                      <span key={tag.slug} className="inline-flex items-baseline">
                        {i > 0 && (
                          <span aria-hidden="true" className="mx-1.5 text-ink/30 dark:text-white/30">{" · "}</span>
                        )}
                        <Link
                          href={`/?tags=${tag.slug}`}
                          className="inline-flex min-h-[34px] items-center underline-offset-4 transition hover:text-ice-deep hover:underline dark:hover:text-ice-bright"
                        >
                          {tagLabel(tag, lang)}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}

      </div>

      <AudiobookPlayer slug={novel.slug} />

      {/* Chapter list */}
      <section aria-label={t.chapterList} className="mt-12">
        <div className="flex items-end gap-4">
          <h2 className="aks-section-title">{t.chapterList}</h2>
          <span
            aria-hidden="true"
            className="mb-2 hidden h-px flex-1 bg-ink/10 dark:bg-white/10 sm:block"
          />
          {!detail.chaptersError && (
            <span className="aks-meta mb-1 tabular-nums">
              {`${chapters.length} ${t.chapters}`}
            </span>
          )}
        </div>
        {detail.chaptersError ? (
          <div role="alert" className="aks-empty mt-6">
            <p className="aks-empty-title">{t.chaptersLoadError}</p>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="aks-btn-primary mt-5"
            >
              {t.retry}
            </button>
          </div>
        ) : chapters.length === 0 ? (
          <div className="aks-empty mt-6">
            <p className="aks-empty-title">{t.noChaptersYet}</p>
          </div>
        ) : (
          <ul className="mt-4 grid border-t border-ink/10 dark:border-white/10 lg:grid-cols-2 lg:gap-x-14">
            {chapters.map((chapter) => (
              <li key={chapter.id} className="border-b border-ink/[0.07] dark:border-white/[0.07]">
                <Link
                  href={`/novel/${novel.slug}/chapter/${chapter.number}`}
                  className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3 transition-colors hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]"
                >
                  <span className="w-10 shrink-0 text-center font-reader text-[17px] font-semibold tabular-nums text-ink/40 transition group-hover:text-ice-deep dark:text-white/40 dark:group-hover:text-ice-bright">
                    {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink transition group-hover:text-ice-deep dark:text-white dark:group-hover:text-ice-bright">
                      {formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
                    </span>
                    {(chapter.wordCount > 0 || chapter.publishedAt) && (
                      <span className="aks-meta mt-0.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                        {chapter.wordCount > 0 && (
                          <span>
                            {`${formatCount(chapter.wordCount, lang)} ${t.words}`}
                          </span>
                        )}
                        {chapter.wordCount > 0 && chapter.publishedAt && (
                          <span aria-hidden="true" className="text-ice">{" · "}</span>
                        )}
                        {chapter.publishedAt && (
                          <span>{relativeTime(chapter.publishedAt, lang)}</span>
                        )}
                      </span>
                    )}
                  </span>
                  {chapter.isLocked ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-ice-deep dark:text-ice-bright">
                      <LockIcon /> {`${t.locked} · ${chapter.unlockCostCoins} ${t.coins}`}
                    </span>
                  ) : (
                    <span className="aks-badge shrink-0 bg-ink/[0.05] text-ink/55 dark:bg-white/[0.07] dark:text-white/55">
                      {t.free}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-semibold text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-white/30 dark:group-hover:text-ice-bright"
                  >
                    {" →"}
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
    <div className="aks-empty mx-auto my-16 max-w-lg">
      <h1 className="aks-page-title">{t.notFoundTitle}</h1>
      <p className="aks-page-sub">{t.notFoundBody}</p>
      <Link href="/" className="aks-btn-primary mt-7">
        {t.backHome}
      </Link>
    </div>
  );
}
