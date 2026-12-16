"use client";

// Homepage hero carousel — Novelovia's promo space. Rotates featured-novel
// slides and promo slides (events, marketplace) in one sliding banner.
// Polite rotation: a long interval, pausing on hover, keyboard focus,
// touch/drag, and for a good while after any manual navigation;
// prefers-reduced-motion disables auto-advance entirely. No play/pause
// button or dot indicators by design (Maulana, 2026-12-15) — autoplay,
// swipe/drag (touch + desktop mouse), and keyboard navigation only.
// No prev/next arrows by design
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
import { NovelActionBar } from "@/components/NovelActionBar";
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
      icon: <StarIcon className="h-[18px] w-[18px] shrink-0 text-ice-deep dark:text-ice-bright" />,
    },
    {
      label: t.likesLabel,
      value: formatCount(novel.likesCount, lang),
      icon: <HeartIcon filled className="h-[18px] w-[18px] shrink-0 text-ice-deep dark:text-ice-bright" />,
    },
    { label: t.readersLabel, value: formatCount(novel.readsCount, lang), icon: null },
    { label: t.chapters, value: formatCount(novel.totalChapters, lang), icon: null },
  ];
  return (
    <div className="relative grid grid-cols-[104px_minmax(0,1fr)] items-start gap-x-4 gap-y-5 bg-white p-5 dark:bg-graphite sm:grid-cols-[192px_minmax(0,1fr)] sm:items-center sm:gap-x-8 sm:p-8 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-x-12 lg:p-10">
      <Link
        href={`/novel/${novel.slug}`}
        className="group relative w-full shrink-0 self-start sm:row-span-2 sm:self-center"
      >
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
      </Link>
      <div className="relative min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-ice-deep dark:text-ice-bright">
          <span className="shrink-0 whitespace-nowrap">{`${t.heroKicker} `}</span>
          <span aria-hidden="true" className="hidden h-px w-8 self-center bg-ink/20 dark:bg-white/25 sm:block" />
          <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
            {`${genreLabel(t, novel.genre)} · ${novel.language === "en" ? t.languageEn : t.languageId} · ${novelStatusLabel(t, novel.status)}`}
          </span>
        </p>
        <h2 className="mt-3 break-words font-reader text-[24px] font-bold leading-[1.12] tracking-[-0.01em] text-balance text-ink dark:text-white sm:text-[38px] lg:text-[44px]">
          {novel.title}
        </h2>
        <p className="mt-2.5 text-[15px] text-ink/70 dark:text-white/70">
          <span className="font-semibold text-ink dark:text-white">{`${t.by} ${novel.author.displayName}`}</span>
        </p>
      </div>
      <div className="relative col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
        <p className="line-clamp-2 max-w-2xl break-words pr-2 font-reader text-[17px] leading-[1.65] text-ink/80 dark:text-white/80">
          {novel.synopsis}
        </p>
        <dl className="mt-5 grid max-w-2xl grid-cols-2 gap-x-4 gap-y-3 border-t border-ink/10 pt-4 dark:border-white/10 min-[560px]:grid-cols-4 sm:flex sm:flex-wrap sm:gap-x-8">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0">
              <dt className="aks-stat-label whitespace-nowrap">
                {stat.label}
              </dt>
              <dd className="aks-stat-num mt-1 flex items-center gap-1.5 text-[19px]">
                {stat.icon}
                <span className="break-words">{stat.value}</span>
              </dd>
            </div>
          ))}
        </dl>
        {/* Same NovelActionBar as the detail page, hero variant:
            Lihat Detail is a visible button and ⋯ opens upward —
            the carousel viewport clips anything below the row
            (Maulana 2026-12-16). */}
        <NovelActionBar
          novel={novel}
          showDetailButton
          menuPlacement="up"
          className="mt-6"
        />
      </div>
    </div>
  );
}

function SlideCtas({ slide, dark = false }: { slide: PromoSlide; dark?: boolean }) {
  const { lang } = useI18n();
  return (
    <div className="mt-6 flex flex-col gap-2.5 min-[420px]:flex-row sm:flex-wrap sm:gap-3">
      <Link href={slide.ctaHref} className="aks-btn-primary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-6">
        {`${slide.ctaLabel[lang]} →`}
      </Link>
      {slide.secondaryLabel && slide.secondaryHref && (
        <Link
          href={slide.secondaryHref}
          className={
            dark
              ? "inline-flex min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-md border border-white/50 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 sm:flex-none sm:px-5"
              : "aks-btn-secondary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-5"
          }
        >
          {slide.secondaryLabel[lang]}
        </Link>
      )}
    </div>
  );
}

/** kind='banner': the uploaded image is the slide; text sits on a
 * solid panel (no gradient) so it stays readable on any artwork. */
function BannerSlideView({ slide }: { slide: PromoSlide }) {
  const { lang } = useI18n();
  return (
    <div className="relative min-h-[300px] bg-graphite sm:min-h-[360px]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={slide.imageUrl ?? ""}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        draggable={false}
      />
      <div className="relative flex min-h-[300px] items-end p-5 sm:min-h-[360px] sm:items-center sm:p-8 lg:p-10">
        <div className="max-w-xl rounded-lg bg-graphite/85 p-5 text-white sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ice-bright">
            {slide.kicker[lang]}
          </p>
          <h2 className="mt-2 font-reader text-[26px] font-bold leading-[1.12] text-balance sm:text-[36px]">
            {slide.title[lang]}
          </h2>
          {slide.body[lang] && (
            <p className="mt-2.5 line-clamp-3 text-[15px] leading-[1.65] text-white/85">
              {slide.body[lang]}
            </p>
          )}
          <SlideCtas slide={slide} dark />
        </div>
      </div>
    </div>
  );
}

/** kind='novel': admin-recommended novel — cover, title, author,
 * synopsis from the joined novel; slide text can override headline. */
function RecommendedNovelSlideView({ slide }: { slide: PromoSlide }) {
  const { lang } = useI18n();
  const novel = slide.novel;
  if (!novel) return null;
  return (
    <div className="relative grid grid-cols-[104px_minmax(0,1fr)] items-start gap-x-4 gap-y-5 bg-white p-5 dark:bg-graphite sm:grid-cols-[192px_minmax(0,1fr)] sm:items-center sm:gap-x-8 sm:p-8 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-x-12 lg:p-10">
      <Link href={`/novel/${novel.slug}`} className="relative w-full shrink-0 self-start sm:row-span-2 sm:self-center">
        <NovelCover
          title={novel.title}
          author={novel.author}
          genre={novel.genre}
          coverUrl={novel.coverUrl}
          coverTone=""
          className="aspect-[3/4] w-full"
        />
      </Link>
      <div className="relative min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-ice-deep dark:text-ice-bright">
          <span className="shrink-0 whitespace-nowrap">{slide.kicker[lang]}</span>
          {novel.genre && (
            <span className="font-semibold normal-case tracking-normal text-ink/60 dark:text-white/60">
              {novel.genre}
            </span>
          )}
        </p>
        <h2 className="mt-3 break-words font-reader text-[24px] font-bold leading-[1.12] tracking-[-0.01em] text-balance text-ink dark:text-white sm:text-[38px] lg:text-[44px]">
          <Link href={`/novel/${novel.slug}`}>{novel.title}</Link>
        </h2>
        {novel.author && (
          <p className="mt-2.5 text-[15px] font-semibold text-ink dark:text-white">
            {novel.author}
          </p>
        )}
      </div>
      <div className="relative col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
        {(slide.body[lang] || novel.synopsis) && (
          <p className="line-clamp-3 max-w-2xl break-words pr-2 font-reader text-[17px] leading-[1.65] text-ink/80 dark:text-white/80">
            {slide.body[lang] || novel.synopsis}
          </p>
        )}
        <SlideCtas
          slide={{ ...slide, ctaHref: slide.ctaHref === "/" ? `/novel/${novel.slug}` : slide.ctaHref }}
        />
      </div>
    </div>
  );
}

function PromoSlideView({ slide }: { slide: PromoSlide }) {
  if (slide.slideKind === "banner" && slide.imageUrl) {
    return <BannerSlideView slide={slide} />;
  }
  if (slide.slideKind === "novel" && slide.novel) {
    return <RecommendedNovelSlideView slide={slide} />;
  }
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
        { label: id ? "Pengisi Suara" : "Voice Over", hint: id ? "Audiobook dari bab-babmu" : "Audiobooks from your chapters", href: "/studio/voice" },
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
    <div className="relative flex flex-col justify-center bg-ice-soft/50 p-5 dark:bg-graphite-surface sm:p-8 lg:p-10">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
        <div className="min-w-0">
          <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-ice-deep dark:text-ice-bright">
            <span aria-hidden="true" className="h-px w-8 bg-ink/25 dark:bg-white/30" />
            {slide.kicker[lang]}
          </p>
          <h2 className="mt-3 font-reader text-[28px] font-bold leading-[1.12] tracking-[-0.01em] text-balance text-ink dark:text-white sm:text-[38px] lg:text-[44px]">
            {slide.title[lang]}
          </h2>
          <p className="mt-3.5 max-w-2xl text-[15px] leading-[1.7] text-ink/75 dark:text-white/75 sm:text-base">
            {slide.body[lang]}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 min-[420px]:flex-row sm:flex-wrap sm:gap-3">
            <Link href={slide.ctaHref} className="aks-btn-primary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-6">
              {`${slide.ctaLabel[lang]} →`}
            </Link>
            {slide.secondaryLabel && slide.secondaryHref && (
              <Link href={slide.secondaryHref} className="aks-btn-secondary min-w-0 flex-1 whitespace-nowrap px-3 text-center sm:flex-none sm:px-5">
                {slide.secondaryLabel[lang]}
              </Link>
            )}
          </div>
        </div>
        {slide.imageUrl ? (
          <div className="overflow-hidden rounded-lg border border-ink/10 dark:border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slide.imageUrl}
              alt=""
              className="aspect-[16/9] w-full object-cover lg:aspect-auto lg:h-full lg:min-h-[220px]"
              draggable={false}
            />
          </div>
        ) : (
        <div className="border-t border-ink/15 pt-1 dark:border-white/15 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <ul className="divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
            {rows.map((row, i) => {
              const inner = (
                <>
                  <span aria-hidden="true" className="w-6 shrink-0 text-sm tabular-nums font-semibold text-ice-deep/60 dark:text-ice-bright/70">
                    {`${String(i + 1).padStart(2, "0")} `}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-snug text-ink dark:text-white">
                      {`${row.label} `}
                    </span>
                    <span className="aks-meta block">
                      {row.hint}
                    </span>
                  </span>
                  {row.href && (
                    <span aria-hidden="true" className="shrink-0 font-semibold text-ice-deep/50 transition group-hover:translate-x-0.5 group-hover:text-ice-deep dark:text-ice-bright/60 dark:group-hover:text-ice-bright">{" →"}</span>
                  )}
                </>
              );
              return (
                <li key={row.label}>
                  {row.href ? (
                    <Link href={row.href} className="group flex min-h-[52px] items-center gap-3 px-2 py-2.5 transition-colors hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]">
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
        )}
      </div>
    </div>
  );
}

/** Static preview of one slide (admin form), same rendering as the
 * homepage carousel without rotation/swipe. */
export function HeroSlidePreview({ slide }: { slide: PromoSlide }) {
  return (
    <div className="overflow-hidden rounded-lg border border-ink/10 bg-white text-ink dark:border-white/10 dark:bg-graphite dark:text-white">
      <PromoSlideView slide={slide} />
    </div>
  );
}

export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const { t, lang } = useI18n();
  const [index, setIndex] = useState(0);
  // Separate pause sources so leaving with the mouse cannot cancel a
  // pause the reader asked for by navigating.
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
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
  // Viewport height follows the ACTIVE slide (re-audit
  // 2026-12-16: the flex track stretched every slide to the
  // tallest one, so shorter promo/novel slides sat in a band of
  // empty space). Measured per slide, animated on change;
  // null until first measure (SSR / first paint = tallest).
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = slideRefs.current[index];
    if (!el) return;
    const measure = () => setViewportHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, count]);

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

  const paused = hoverPaused || focusPaused || dragX !== null;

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
      className="relative mt-6 overflow-hidden rounded-lg border border-ink/10 bg-white text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:border-white/10 dark:bg-graphite dark:text-white"
    >
      <div
        className={`cursor-grab touch-pan-y select-none overflow-hidden active:cursor-grabbing ${
          reducedMotion ? "" : "transition-[height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        }`}
        style={viewportHeight !== null ? { height: viewportHeight } : undefined}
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
          className={`flex items-start ${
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
              ref={(el) => {
                slideRefs.current[i] = el;
              }}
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
    </section>
  );
}
