"use client";

// Homepage hero carousel — Aksara's promo space. Rotates featured-novel
// slides and promo slides (events, marketplace) in one sliding banner.
// Auto-advance pauses on hover/focus/touch and for prefers-reduced-motion;
// supports arrows, dots, swipe/drag, and keyboard navigation.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { NovelCover } from "@/components/NovelCover";
import { formatCount, genreLabel, useI18n } from "@/lib/i18n";
import type { PromoSlide } from "@/lib/heroSlides";
import type { Novel } from "@/lib/mock";

export type HeroSlide =
  | { kind: "novel"; novel: Novel }
  | PromoSlide;

const AUTO_ADVANCE_MS = 5000;
const SWIPE_THRESHOLD_PX = 48;

function NovelSlide({ novel }: { novel: Novel }) {
  const { t, lang } = useI18n();
  return (
    <div className="relative flex h-full flex-col gap-6 p-5 pb-16 sm:flex-row sm:items-center sm:gap-7 sm:p-10 sm:pb-16 lg:p-12 lg:pb-16">
      {novel.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={novel.coverUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full scale-110 select-none object-cover opacity-0 blur-md dark:opacity-30"
        />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-white dark:bg-graphite/85" />
      <Link
        href={`/novel/${novel.slug}`}
        className="relative w-32 shrink-0 transition duration-300 hover:-translate-y-0.5 sm:w-52"
      >
        <NovelCover
          title={novel.title}
          author={novel.author.displayName}
          coverUrl={novel.coverUrl}
          coverTone={novel.coverTone}
          className="aspect-[3/4] w-full"
        />
      </Link>
      <div className="relative min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
          <span className="rounded-full bg-ice px-2.5 py-1 text-navy-deeper shadow-accent">
            {t.heroKicker}
          </span>
          <span>
            {genreLabel(t, novel.genre)} · {novel.language.toUpperCase()}
          </span>
        </p>
        <h2 className="mt-4 font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {novel.title}
        </h2>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-ink/85 dark:text-white/85">
          <span>
            {t.by} <span className="text-ink dark:text-white">{novel.author.displayName}</span>
          </span>
          <span className="text-ice-deep dark:text-ice-bright">★ {novel.ratingAvg.toFixed(1)}</span>
          <span>
            {formatCount(novel.readsCount, lang)} {t.reads}
          </span>
          <span>
            {novel.totalChapters} {t.chapters}
          </span>
        </p>
        <p className="mt-4 line-clamp-3 max-w-2xl text-base leading-relaxed text-ink/85 dark:text-white/85 sm:text-[17px]">
          {novel.synopsis}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href={`/novel/${novel.slug}/chapter/1`}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-ice px-6 font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] sm:flex-none"
          >
            {t.readNow} →
          </Link>
          <Link
            href={`/novel/${novel.slug}`}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-ice-soft px-6 font-bold ring-1 ring-ice-deep/20 transition hover:bg-ice/25 active:scale-[0.98] dark:bg-white/10 dark:ring-white/35 dark:hover:bg-white/20 sm:flex-none"
          >
            {t.viewDetail}
          </Link>
        </div>
      </div>
    </div>
  );
}

function PromoSlideView({ slide }: { slide: PromoSlide }) {
  const { lang } = useI18n();
  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden bg-ice-soft p-5 pb-16 dark:bg-graphite-surface sm:p-10 sm:pb-16 lg:p-12 lg:pb-16">
      {/* Flat decorative rings + glyph — solid colors, no gradients. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[28px] border-ice/25 dark:border-ice/15"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full border-[20px] border-ice/20 dark:border-ice/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 right-8 hidden select-none font-display text-[120px] font-extrabold leading-none text-ice/30 dark:text-ice/20 sm:block"
      >
        {slide.glyph}
      </span>
      <div className="relative max-w-2xl">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
          <span className="rounded-full bg-ice px-2.5 py-1 text-navy-deeper shadow-accent">
            {slide.kicker[lang]}
          </span>
        </p>
        <h2 className="mt-4 font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-balance text-ink dark:text-white sm:text-5xl lg:text-6xl">
          {slide.title[lang]}
        </h2>
        <p className="mt-4 text-base leading-relaxed text-ink/85 dark:text-white/85 sm:text-[17px]">
          {slide.body[lang]}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href={slide.ctaHref}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-ice px-6 font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] sm:flex-none"
          >
            {slide.ctaLabel[lang]} →
          </Link>
          {slide.secondaryLabel && slide.secondaryHref && (
            <Link
              href={slide.secondaryHref}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-white px-6 font-bold ring-1 ring-ice-deep/20 transition hover:bg-ice/25 active:scale-[0.98] dark:bg-white/10 dark:ring-white/35 dark:hover:bg-white/20 sm:flex-none"
            >
              {slide.secondaryLabel[lang]}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null);
  const dragStartX = useRef<number | null>(null);
  const draggedRef = useRef(false);
  const count = slides.length;

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );
  const goNext = useCallback(() => goTo(index + 1), [goTo, index]);
  const goPrev = useCallback(() => goTo(index - 1), [goTo, index]);

  // Respect prefers-reduced-motion: no auto-advance, instant transitions.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Auto-advance; resets whenever the slide changes or pause state flips.
  useEffect(() => {
    if (paused || reducedMotion || count < 2 || dragX !== null) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) goNext();
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, count, dragX, goNext]);

  // Keep index valid if the slide set shrinks (e.g. filter change).
  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  if (count === 0) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    dragStartX.current = e.clientX;
    draggedRef.current = false;
    setDragX(0);
    setPaused(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    if (Math.abs(dx) > 6) draggedRef.current = true;
    setDragX(dx);
  };
  const endDrag = () => {
    if (dragStartX.current !== null && dragX !== null) {
      if (dragX <= -SWIPE_THRESHOLD_PX) goNext();
      else if (dragX >= SWIPE_THRESHOLD_PX) goPrev();
    }
    dragStartX.current = null;
    setDragX(null);
    setPaused(false);
  };

  const slideLabel = (slide: HeroSlide, i: number) =>
    `${i + 1} / ${count}: ${slide.kind === "novel" ? slide.novel.title : slide.title.id}`;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label={t.heroCarousel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative mt-7 overflow-hidden rounded-3xl bg-white text-ink shadow-lift ring-1 ring-ice-deep/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:bg-graphite dark:text-white dark:ring-white/10"
    >
      <div
        className="touch-pan-y select-none overflow-hidden"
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
              className="w-full shrink-0"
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

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label={t.heroPrev}
            onClick={goPrev}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl font-extrabold text-ice-deep shadow-card ring-1 ring-ice-deep/15 transition hover:bg-ice hover:text-navy-deeper active:scale-95 dark:bg-graphite-surface/90 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-ice dark:hover:text-navy-deeper"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label={t.heroNext}
            onClick={goNext}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl font-extrabold text-ice-deep shadow-card ring-1 ring-ice-deep/15 transition hover:bg-ice hover:text-navy-deeper active:scale-95 dark:bg-graphite-surface/90 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-ice dark:hover:text-navy-deeper"
          >
            ›
          </button>
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1">
            {slides.map((slide, i) => (
              <button
                key={slide.kind === "novel" ? `dot-${slide.novel.id}` : `dot-${slide.id}`}
                type="button"
                aria-label={`${t.heroGoToSlide} ${i + 1}`}
                aria-current={i === index}
                onClick={() => goTo(i)}
                className="flex h-10 items-center justify-center px-1.5"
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
