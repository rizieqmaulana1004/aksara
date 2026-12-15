"use client";

// Homepage hero carousel — Novelovia's promo space. Rotates featured-novel
// slides and promo slides (events, marketplace) in one sliding banner.
// Polite rotation: a long interval, pausing on hover, keyboard focus,
// touch/drag, and for a good while after any manual navigation, plus
// an explicit pause/play button; prefers-reduced-motion disables
// auto-advance entirely. Supports dots, swipe/drag (touch + desktop
// mouse), and keyboard navigation. No prev/next arrows by design
// (Maulana, 2026-12-13).

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { AdultBadge } from "@/components/AdultBadge";
import { HeartIcon, formatLikeRating } from "@/components/LikeButton";
import { NovelCover } from "@/components/NovelCover";
import { formatCount, genreLabel, novelStatusLabel, useI18n } from "@/lib/i18n";
import type { PromoSlide } from "@/lib/heroSlides";
import { isAdultNovel, type Novel } from "@/lib/mock";

export type HeroSlide =
  | { kind: "novel"; novel: Novel }
  | PromoSlide;

export function StarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

const AUTO_ADVANCE_MS = 9000;
/** After manual navigation, stay put this long before resuming. */
const INTERACTION_PAUSE_MS = 20000;
const SWIPE_THRESHOLD_PX = 48;

function NovelSlide({ novel }: { novel: Novel }) {
  const { t, lang } = useI18n();
  const stats = [
    {
      label: t.mpRating,
      value: formatLikeRating(novel, lang) ?? t.mpNoRating,
      icon: <StarIcon className="h-4 w-4 shrink-0 text-ice-deep dark:text-ice-bright" />,
    },
    {
      label: t.likesLabel,
      value: formatCount(novel.likesCount, lang),
      icon: <HeartIcon filled className="h-4 w-4 shrink-0 text-ice-deep dark:text-ice-bright" />,
    },
    { label: t.readersLabel, value: formatCount(novel.readsCount, lang), icon: null },
    { label: t.chapters, value: formatCount(novel.totalChapters, lang), icon: null },
  ];
  return (
    <div className="relative flex h-full flex-col gap-4 bg-white p-5 pb-14 dark:bg-graphite sm:flex-row sm:items-center sm:gap-8 sm:p-10 sm:pb-16 lg:gap-12 lg:p-12 lg:pb-16">
      <Link
        href={`/novel/${novel.slug}`}
        className="group relative w-40 shrink-0 self-start sm:self-center transition duration-300 hover:-translate-y-1 sm:w-52 lg:w-60"
      >
        <NovelCover
          title={novel.title}
          author={novel.author.displayName}
          genre={genreLabel(t, novel.genre)}
          coverUrl={novel.coverUrl}
          coverTone={novel.coverTone}
          className="aspect-[3/4] w-full"
        />
        {isAdultNovel(novel) && (
          <AdultBadge className="absolute right-2 top-2" />
        )}
      </Link>
      <div className="relative min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11px] font-bold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
          <span>{t.heroKicker}</span>
          <span aria-hidden="true" className="hidden h-px w-10 self-center bg-ice-deep/40 dark:bg-ice-bright/40 sm:block" />
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {`${genreLabel(t, novel.genre)} · ${novel.language === "en" ? t.languageEn : t.languageId} · ${novelStatusLabel(t, novel.status)}`}
          </span>
        </p>
        <h2 className="mt-3 break-words font-reader text-[28px] font-semibold leading-[1.12] text-balance sm:text-[42px] lg:text-[52px]">
          {novel.title}
        </h2>
        <p className="mt-2.5 font-semibold text-ink/75 dark:text-white/75">
          <span className="text-ink dark:text-white">{`${t.by} ${novel.author.displayName}`}</span>
        </p>
        <p className="mt-4 line-clamp-2 max-w-xl break-words pr-2 font-reader text-[17px] leading-relaxed text-ink/85 dark:text-white/85">
          {novel.synopsis}
        </p>
        <dl className="mt-5 grid max-w-2xl grid-cols-4 gap-x-3 gap-y-3 border-t sm:flex sm:flex-wrap sm:gap-x-8 border-ice-deep/15 pt-4 dark:border-white/10">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                {stat.label}
              </dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-display text-base font-extrabold sm:text-lg tabular-nums text-ink dark:text-white">
                {stat.icon}
                <span className="truncate">{stat.value}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-col gap-2.5 min-[420px]:flex-row sm:flex-wrap sm:gap-3">
          {(novel.totalChapters > 0 || novel.latestChapterNumber !== null) && (
            <Link href={`/novel/${novel.slug}/chapter/1`} className="aks-btn-primary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-6">
              {`${t.readNow} →`}
            </Link>
          )}
          <Link href={`/novel/${novel.slug}`} className="aks-btn-secondary min-h-[44px] min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-5">
            {t.viewDetail}
          </Link>
        </div>
      </div>
    </div>
  );
}

function PromoSlideView({ slide }: { slide: PromoSlide }) {
  const { lang } = useI18n();
  const id = lang === "id";
  // The right column is real content, not decoration: marketplace
  // promos list the four creator roles with their studios; event /
  // writing promos list how taking part works; anything else (admin
  // custom slides) falls back to its own CTA pair as a plain list.
  const isMarketplace = slide.ctaHref.startsWith("/marketplace");
  const rows: { label: string; hint: string; href?: string }[] = isMarketplace
    ? [
        { label: id ? "Penerjemah" : "Translator", hint: id ? "Per 1.000 kata, bagi hasil, atau lelang" : "Per 1,000 words, revenue share, or auction", href: "/studio/translator" },
        { label: "Editor", hint: id ? "Retainer bulanan + bagi hasil" : "Monthly retainer + revenue share", href: "/studio/editor" },
        { label: id ? "Ilustrator" : "Illustrator", hint: id ? "Cover novel lewat lelang tawaran" : "Novel covers via bidding", href: "/studio/illustrator" },
        { label: "Voice Over", hint: id ? "Audiobook dari bab-babmu" : "Audiobooks from your chapters", href: "/studio/voice" },
      ]
    : slide.ctaHref.startsWith("/register") || slide.id.includes("event") || slide.id.includes("lomba")
      ? [
          { label: id ? "Tulis bab pertama" : "Write chapter one", hint: id ? "Gratis untuk semua peserta" : "Free for every entrant", href: "/studio" },
          { label: id ? "Terbitkan berseri" : "Publish in serial", hint: id ? "Bab berikutnya terkunci koin" : "Later chapters unlock with coins", href: "/panduan#terbit" },
          { label: id ? "Menangkan koin" : "Win coins", hint: id ? "Plus peluang diterjemahkan" : "Plus a chance to be translated", href: "/marketplace" },
        ]
      : [
          { label: slide.ctaLabel[lang], hint: slide.kicker[lang], href: slide.ctaHref },
          ...(slide.secondaryLabel && slide.secondaryHref
            ? [{ label: slide.secondaryLabel[lang], hint: "Novelovia", href: slide.secondaryHref }]
            : []),
        ];
  return (
    <div className="relative flex h-full flex-col justify-center bg-ice-soft/60 p-5 pb-16 dark:bg-graphite-surface sm:p-10 sm:pb-16 lg:p-12 lg:pb-16">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
        <div className="min-w-0">
          <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
            <span aria-hidden="true" className="h-px w-10 bg-ice-deep/50 dark:bg-ice-bright/50" />
            {slide.kicker[lang]}
          </p>
          <h2 className="mt-3 font-reader text-[28px] font-semibold leading-[1.12] text-balance text-ink dark:text-white sm:text-[42px] lg:text-[52px]">
            {slide.title[lang]}
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink/80 dark:text-white/80 sm:text-[17px]">
            {slide.body[lang]}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 min-[420px]:flex-row sm:flex-wrap sm:gap-3">
            <Link href={slide.ctaHref} className="aks-btn-primary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-6">
              {`${slide.ctaLabel[lang]} →`}
            </Link>
            {slide.secondaryLabel && slide.secondaryHref && (
              <Link href={slide.secondaryHref} className="aks-btn-secondary min-h-[44px] min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-5">
                {slide.secondaryLabel[lang]}
              </Link>
            )}
          </div>
        </div>
        <div className="border-t-2 border-ice-deep/70 pt-1 dark:border-ice-bright/70 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0 dark:lg:border-white/15">
          <ul className="divide-y divide-ice-deep/15 dark:divide-white/10">
            {rows.map((row, i) => {
              const inner = (
                <>
                  <span aria-hidden="true" className="w-6 shrink-0 font-display text-sm font-extrabold text-ice-deep/60 dark:text-ice-bright/70">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[15px] font-bold leading-snug text-ink dark:text-white">
                      {row.label}
                    </span>{" "}
                    <span className="block text-[13px] font-medium leading-snug text-ink/60 dark:text-white/60">
                      {row.hint}
                    </span>
                  </span>
                  {row.href && (
                    <span aria-hidden="true" className="shrink-0 font-bold text-ice-deep/50 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-ice-bright/60 dark:group-hover:text-ice-bright">{" →"}</span>
                  )}
                </>
              );
              return (
                <li key={row.label}>
                  {row.href ? (
                    <Link href={row.href} className="group flex min-h-[52px] items-center gap-3 py-2.5">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-[52px] items-center gap-3 py-2.5">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const { t, lang } = useI18n();
  const [index, setIndex] = useState(0);
  // Separate pause sources so leaving with the mouse cannot cancel a
  // pause the reader asked for by navigating or pressing pause.
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [resumeAt, setResumeAt] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null);
  // Slide that is on its way out during a transition. Every other
  // inactive slide is fully invisible: at opacity-40 the neighbouring
  // slides showed through mid-transition and their text overlapped
  // the active slide's (audit 2026-12-14).
  const [prevIndex, setPrevIndex] = useState<number | null>(null);
  const dragStartX = useRef<number | null>(null);
  const draggedRef = useRef(false);
  const count = slides.length;

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      const target = ((next % count) + count) % count;
      if (target !== index) setPrevIndex(index);
      setIndex(target);
    },
    [count, index],
  );

  // The outgoing slide stays visible only for the track transition,
  // then hides like every other inactive slide. Reduced motion has
  // no transition, so it hides immediately.
  useEffect(() => {
    if (prevIndex === null) return;
    if (reducedMotion) {
      setPrevIndex(null);
      return;
    }
    const timer = window.setTimeout(() => setPrevIndex(null), 750);
    return () => window.clearTimeout(timer);
  }, [prevIndex, reducedMotion]);
  const goNext = useCallback(() => goTo(index + 1), [goTo, index]);
  // Manual navigation: move, then leave the reader alone for a while.
  const goManual = useCallback(
    (next: number) => {
      goTo(next);
      setResumeAt(Date.now() + INTERACTION_PAUSE_MS);
    },
    [goTo],
  );

  // Respect prefers-reduced-motion: no auto-advance, instant transitions.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const paused =
    hoverPaused || focusPaused || userPaused || dragX !== null;

  // Auto-advance; resets whenever the slide changes or pause state
  // flips. After manual navigation the first advance waits out the
  // interaction pause instead of firing on the normal interval.
  useEffect(() => {
    if (paused || reducedMotion || count < 2) return;
    const wait = Math.max(AUTO_ADVANCE_MS, resumeAt - Date.now());
    const timer = window.setTimeout(() => {
      if (!document.hidden) goNext();
    }, wait);
    return () => window.clearTimeout(timer);
  }, [paused, reducedMotion, count, goNext, resumeAt]);

  // Keep index valid if the slide set shrinks (e.g. filter change).
  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  if (count === 0) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goManual(index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goManual(index - 1);
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    dragStartX.current = e.clientX;
    draggedRef.current = false;
    setDragX(0);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    if (Math.abs(dx) > 6) draggedRef.current = true;
    setDragX(dx);
  };
  const endDrag = () => {
    if (dragStartX.current !== null && dragX !== null) {
      if (dragX <= -SWIPE_THRESHOLD_PX) goManual(index + 1);
      else if (dragX >= SWIPE_THRESHOLD_PX) goManual(index - 1);
      else if (draggedRef.current) {
        // A real drag that did not change slide still counts as
        // interaction — do not resume rotation under the reader.
        setResumeAt(Date.now() + INTERACTION_PAUSE_MS);
      }
    }
    dragStartX.current = null;
    setDragX(null);
  };

  const slideLabel = (slide: HeroSlide, i: number) =>
    `${i + 1} / ${count}: ${slide.kind === "novel" ? slide.novel.title : slide.title[lang]}`;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label={t.heroCarousel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      onFocus={() => setFocusPaused(true)}
      onBlur={(e) => {
        // Only unpause when focus truly leaves the carousel.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusPaused(false);
        }
      }}
      className="relative mt-7 overflow-hidden rounded-xl bg-white text-ink ring-1 ring-ice-deep/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:bg-graphite dark:text-white dark:ring-white/10"
    >
      <div
        className="cursor-grab touch-pan-y select-none overflow-hidden active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => {
          if (dragStartX.current !== null) endDrag();
        }}
        onClickCapture={(e) => {
          // Suppress the click that follows a real drag/swipe.
          if (draggedRef.current) {
            e.preventDefault();
            e.stopPropagation();
            draggedRef.current = false;
          }
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        <div
          className={`flex items-stretch ${
            dragX === null && !reducedMotion
              ? "transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              : ""
          }`}
          style={{
            transform: `translateX(calc(${-index * 100}% + ${dragX ?? 0}px))`,
          }}
        >
          {slides.map((slide, i) => (
            <div
              key={slide.kind === "novel" ? `novel-${slide.novel.id}` : slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={slideLabel(slide, i)}
              aria-hidden={i !== index}
              inert={i !== index}
              className={`w-full shrink-0 ${
                i === index || i === prevIndex || dragX !== null
                  ? "visible opacity-100"
                  : "invisible opacity-0"
              }`}
            >
              {slide.kind === "novel" ? (
                <NovelSlide novel={slide.novel} />
              ) : (
                <PromoSlideView slide={slide} />
              )}
            </div>
          ))}
        </div>
      </div>

      {count > 1 && !reducedMotion && (
        <button
          type="button"
          onClick={() => setUserPaused((v) => !v)}
          aria-pressed={userPaused}
          aria-label={
            userPaused
              ? lang === "id"
                ? "Putar lagi slide utama"
                : "Resume hero slides"
              : lang === "id"
                ? "Jeda slide utama"
                : "Pause hero slides"
          }
          title={
            userPaused
              ? lang === "id"
                ? "Putar lagi"
                : "Resume"
              : lang === "id"
                ? "Jeda"
                : "Pause"
          }
          className="absolute bottom-1.5 right-2 flex h-11 w-11 items-center justify-center rounded-lg text-ink/55 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-ice-bright"
        >
          {userPaused ? (
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          )}
        </button>
      )}
      {count > 1 && (
        <>
          <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center justify-center">
            {slides.map((slide, i) => (
              <button
                key={slide.kind === "novel" ? `dot-${slide.novel.id}` : `dot-${slide.id}`}
                type="button"
                aria-label={`${t.heroGoToSlide} ${i + 1}`}
                aria-current={i === index}
                onClick={() => goManual(i)}
                className="flex h-11 w-10 items-center justify-center"
              >
                <span
                  aria-hidden="true"
                  className={`block h-2 rounded-full transition-all duration-300 ${
                    i === index
                      ? "w-7 bg-ice"
                      : "w-2 bg-ink/25 hover:bg-ice/60 dark:bg-white/30 dark:hover:bg-ice/70"
                  }`}
                />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
