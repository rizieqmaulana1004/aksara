"use client";

// Writer studio redesign (Maulana, 2026-12-17): centered headline
// with a blue pen, tab navbar Beranda | Karya | Statistik (same
// UnderlineTabs + icons as Job/Event), minimal descriptions.
// Beranda: continue/create, reader chart carousel per work,
// recent works, income chart + analysis summaries, then today's
// queue + reader comments. Karya: manage table (10/page) with a
// manage modal, then workspace tools and jobs/contracts.
// Statistik: readers, income, analysis, profile & performance.
// Legacy blocks are passed in from StudioHubClient so no writer
// feature is lost; only their placement changed.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { formatChapterTitle } from "@/lib/formatChapter";
import { formatCount, formatDecimal, useI18n } from "@/lib/i18n";
import {
  deleteChapter,
  fetchReaderSeries,
  fetchStudioChapters,
  patchNovel,
  removeNovelCover,
  uploadNovelCover,
  type ReaderSeries,
  type StudioChapterMeta,
  type StudioNovel,
} from "@/lib/studio";
import {
  clampPage,
  countWords,
  pageCount,
  pageSlice,
  paginationWindow,
  SYNOPSIS_MAX_WORDS,
  TITLE_MAX_WORDS,
  type WriterLocation,
  type WriterPart,
  type WriterTab,
} from "@/lib/writerStudio";
import { fetchTags } from "@/lib/api";
import { MARKET_LANGUAGES } from "@/lib/marketplace";
import {
  genreOptionsFromFacets,
  tagLabel,
  withCurrentGenre,
  type TagFacet,
} from "@/lib/tags";
import { ModalShell } from "./ModalShell";
import { UnderlineTabs, languageName } from "./MarketplaceUi";
import {
  STUDIO_COUNTRIES,
  TagPicker,
  countryName,
  formatDate,
  studioGenreLabel,
} from "./StudioUi";
import { NovelCover } from "./NovelCover";
import { PendingLink } from "./PendingLink";

const ICONS = {
  pen: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-6h5v6",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5",
  chart: "M3 3v18h18M8 17V9M13 17V5M18 17v-7",
  chevronRight: "m9 6 6 6-6 6",
  upload: "M12 16V4m0 0 4 4m-4-4L8 8M4 20h16",
  trash: "M3 6h18M8 6V4h8v2m1 0-1 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 6",
  pencil: "M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeOff:
    "M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20M9.88 9.88a3 3 0 1 0 4.24 4.24",
  x: "M18 6 6 18M6 6l12 12",
  plus: "M12 5v14M5 12h14",
};

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0`}
    >
      <path d={d} />
    </svg>
  );
}

function SectionHead({
  title,
  onMore,
  moreLabel,
}: {
  title: string;
  onMore?: () => void;
  moreLabel: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <h2 className="aks-h2 min-w-0 grow truncate">{title}</h2>
      {onMore && (
        <button
          type="button"
          onClick={onMore}
          aria-label={`${moreLabel}: ${title}`}
          title={moreLabel}
          className="aks-icon-btn -mr-2 shrink-0 text-ice-deep dark:text-ice-bright"
        >
          <Icon d={ICONS.chevronRight} className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}

/** Crypto-style area sparkline: flat ice fill, no gradient. */
function ReaderSparkline({
  series,
  height = 96,
}: {
  series: ReaderSeries;
  height?: number;
}) {
  const points = series.points;
  const max = Math.max(1, ...points.map((p) => p.readers));
  const width = 320;
  const pad = 4;
  const coords = points.map((p, i) => {
    const x =
      points.length > 1
        ? pad + (i / (points.length - 1)) * (width - pad * 2)
        : width / 2;
    const y = height - pad - (p.readers / max) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = coords.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full text-ice-calm dark:text-ice"
      style={{ height }}
    >
      <polygon points={area} fill="currentColor" opacity="0.14" />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Readers change: last 7 days vs the 7 before, from real points. */
function readerDelta(series: ReaderSeries): number | null {
  const pts = series.points;
  if (pts.length < 14) return null;
  const last = pts.slice(-7).reduce((s, p) => s + p.readers, 0);
  const prev = pts.slice(-14, -7).reduce((s, p) => s + p.readers, 0);
  if (prev === 0) return last > 0 ? 100 : 0;
  return Math.round(((last - prev) / prev) * 100);
}

function useReaderSeries(slug: string | null, days: 7 | 14 | 30 | 90) {
  const [state, setState] = useState<{
    series: ReaderSeries | null;
    error: boolean;
  }>({ series: null, error: false });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setState({ series: null, error: false });
    fetchReaderSeries(slug, days)
      .then((series) => {
        if (!cancelled) setState({ series, error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ series: null, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, days, reload]);
  return { ...state, retry: () => setReload((k) => k + 1) };
}

function ReaderSlide({
  novel,
  active,
  onOpen,
}: {
  novel: StudioNovel;
  active: boolean;
  onOpen: () => void;
}) {
  const { t, lang } = useI18n();
  // Fetch only the visible slide (and keep it after) so a writer
  // with many novels does not fire one request per work.
  const [seen, setSeen] = useState(active);
  useEffect(() => {
    if (active) setSeen(true);
  }, [active]);
  const { series, error, retry } = useReaderSeries(
    seen ? novel.slug : null,
    30,
  );
  const delta = series ? readerDelta(series) : null;
  const today = series?.points[series.points.length - 1]?.readers ?? 0;
  return (
    <div className="w-full shrink-0 snap-center px-0.5">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${t.wr2ReaderStats}: ${novel.title}`}
        className="aks-card block w-full min-w-0 p-4 text-left transition hover:border-ice/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60"
      >
        <span className="flex min-w-0 items-start gap-3">
          <span className="w-11 shrink-0 overflow-hidden rounded">
            <NovelCover
              title={novel.title}
              coverUrl={novel.coverUrl}
              coverTone=""
              bare
              compact
              className="aspect-[2/3] w-full"
            />
          </span>
          <span className="sr-only">{" · "}</span>
          <span className="min-w-0 grow">
            <span className="block truncate font-semibold text-ink dark:text-white">
              {novel.title}
            </span>
            <span className="aks-meta block">
              {t.wr2Last30Days}
              {delta !== null && (
                <span
                  className={`ml-2 font-semibold tabular-nums ${
                    delta >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-red-700 dark:text-red-300"
                  }`}
                >
                  {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%
                </span>
              )}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="aks-stat-num block tabular-nums">
              {formatCount(novel.readsCount, lang)}
            </span>
            <span className="aks-stat-label block">{t.hubDashReaders}</span>
          </span>
        </span>
        <span className="mt-3 block min-h-[96px]">
          {error ? (
            <span className="aks-meta flex min-h-[96px] items-center">
              {t.wr2SeriesError}
            </span>
          ) : series === null ? (
            <span
              aria-hidden="true"
              className="block h-24 animate-pulse rounded-lg bg-ink/[0.03] dark:bg-white/5"
            />
          ) : series.totalSessions === 0 ? (
            <span className="aks-meta flex min-h-[96px] items-center">
              {t.wr2NoReaderData}
            </span>
          ) : (
            <ReaderSparkline series={series} />
          )}
        </span>
        <span className="aks-meta mt-3 flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
          <span>
            {t.wr2ReadersToday}: 
            <strong className="text-ink dark:text-white">
              {formatCount(today, lang)}
            </strong>
          </span>
          <span className="sr-only">{" · "}</span>
          <span>
            {t.hubDashLikes}: 
            <strong className="text-ink dark:text-white">
              {formatCount(novel.likesCount, lang)}
            </strong>
          </span>
          <span className="sr-only">{" · "}</span>
          <span>
            {t.hubDashRating}: 
            <strong className="text-ink dark:text-white">
              {novel.likeRating !== null
                ? formatDecimal(novel.likeRating, lang)
                : "—"}
            </strong>
          </span>
        </span>
      </button>
      {error && (
        <button
          type="button"
          onClick={retry}
          className="aks-link mt-2 text-sm font-semibold"
        >
          {t.wr2Retry}
        </button>
      )}
    </div>
  );
}

function ReaderCarousel({
  novels,
  onOpen,
}: {
  novels: StudioNovel[];
  onOpen: (slug: string) => void;
}) {
  const { t } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const sorted = useMemo(
    () => [...novels].sort((a, b) => b.readsCount - a.readsCount),
    [novels],
  );
  if (sorted.length === 0) {
    return <p className="aks-meta mt-3">{t.wr2NoWorks}</p>;
  }
  return (
    <div className="mt-3 min-w-0">
      <div
        ref={scrollerRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          setIndex(Math.min(sorted.length - 1, Math.max(0, next)));
        }}
        className="aks-no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
      >
        {sorted.map((novel, i) => (
          <ReaderSlide
            key={novel.id}
            novel={novel}
            active={Math.abs(i - index) <= 1}
            onOpen={() => onOpen(novel.slug)}
          />
        ))}
      </div>
      {sorted.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-1">
          {sorted.map((novel, i) => (
            <button
              key={novel.id}
              type="button"
              aria-label={`${i + 1} / ${sorted.length}: ${novel.title}`}
              aria-current={i === index}
              onClick={() => {
                scrollerRef.current?.scrollTo({
                  left: i * (scrollerRef.current?.clientWidth ?? 0),
                  behavior: "smooth",
                });
                setIndex(i);
              }}
              className="flex min-h-[44px] min-w-[28px] items-center justify-center"
            >
              <span
                aria-hidden="true"
                className={`h-2 rounded-full transition-all ${
                  i === index
                    ? "w-6 bg-ice-calm dark:bg-ice"
                    : "w-2 bg-ink/20 dark:bg-white/25"
                }`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  const pages = pageCount(total);
  if (pages <= 1) return null;
  const btn =
    "flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2 text-sm font-semibold tabular-nums transition disabled:opacity-35";
  const idle =
    "text-ink/70 hover:bg-ink/[0.04] dark:text-white/70 dark:hover:bg-white/[0.06]";
  return (
    <nav aria-label={t.wr2ManageWorks} className="mt-3 flex flex-wrap items-center justify-center gap-1">
      <button type="button" aria-label={t.wr2PageFirst} disabled={page <= 1} onClick={() => onPage(1)} className={`${btn} ${idle}`}>
        «
      </button>
      <button type="button" aria-label={t.wr2PagePrev} disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${btn} ${idle}`}>
        ‹
      </button>
      {paginationWindow(page, pages).map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === page ? "page" : undefined}
          onClick={() => onPage(n)}
          className={`${btn} ${
            n === page
              ? "bg-ice-calm text-white dark:bg-ice dark:text-graphite"
              : idle
          }`}
        >
          {n}
        </button>
      ))}
      <button type="button" aria-label={t.wr2PageNext} disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${btn} ${idle}`}>
        ›
      </button>
      <button type="button" aria-label={t.wr2PageLast} disabled={page >= pages} onClick={() => onPage(pages)} className={`${btn} ${idle}`}>
        »
      </button>
    </nav>
  );
}

function WorksTable({
  novels,
  onManage,
}: {
  novels: StudioNovel[];
  onManage: (novel: StudioNovel) => void;
}) {
  const { t, lang } = useI18n();
  const [page, setPage] = useState(1);
  const sorted = useMemo(
    () =>
      [...novels].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      ),
    [novels],
  );
  const current = clampPage(page, sorted.length);
  const rows = pageSlice(sorted, current);
  if (sorted.length === 0) {
    return <p className="aks-meta mt-3">{t.wr2NoWorks}</p>;
  }
  return (
    <div className="mt-3 min-w-0">
      <div className="overflow-hidden rounded-xl border aks-divider">
        <table className="w-full table-fixed text-left text-sm">
          <thead>
            <tr className="border-b aks-divider bg-ink/[0.02] dark:bg-white/[0.03]">
              <th scope="col" className="px-3 py-2.5 font-semibold text-ink/60 dark:text-white/60">
                {t.wr2ColTitle}
              </th>
              <th scope="col" className="w-[86px] px-2 py-2.5 font-semibold text-ink/60 dark:text-white/60 sm:w-[110px]">
                {t.wr2ColStatus}
              </th>
              <th scope="col" className="w-[52px] px-2 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60 sm:w-[72px]">
                {t.wr2ColChapters}
              </th>
              <th scope="col" className="w-[92px] px-3 py-2.5 sm:w-[116px]">
                <span className="sr-only">{t.wr2Manage}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
            {rows.map((novel) => (
              <tr key={novel.id}>
                <td className="min-w-0 px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="hidden w-8 shrink-0 overflow-hidden rounded min-[420px]:block">
                      <NovelCover
                        title={novel.title}
                        coverUrl={novel.coverUrl}
                        coverTone=""
                        bare
                        compact
                        className="aspect-[2/3] w-full"
                      />
                    </span>
                    <span className="min-w-0 truncate font-semibold text-ink dark:text-white">
                      {novel.title}
                    </span>
                  </span>
                </td>
                <td className="px-2 py-2">
                  <span
                    className={`aks-badge whitespace-nowrap ${
                      novel.isPublic
                        ? "text-ice-deep dark:text-ice-bright"
                        : "text-ink/55 dark:text-white/55"
                    }`}
                  >
                    {novel.isPublic ? t.wr2Published : t.wr2Draft}
                  </span>
                </td>
                <td className="px-2 py-2 text-right tabular-nums text-ink/75 dark:text-white/75">
                  {formatCount(novel.totalChapters, lang)}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => onManage(novel)}
                    className="aks-btn-secondary aks-btn-sm min-h-[44px]"
                  >
                    {t.wr2Manage}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={current} total={sorted.length} onPage={setPage} />
    </div>
  );
}

/** One novel detail: click the value to edit it inline. */
function DetailRow({
  label,
  value,
  open,
  onToggle,
  children,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="py-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${t.wr2Edit}: ${label}`}
        className="flex min-h-[44px] w-full min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span className="w-28 shrink-0 text-sm font-semibold text-ink/55 dark:text-white/55">
          {label}
        </span>
        <span className="min-w-0 grow break-words text-[15px] font-semibold text-ink dark:text-white">
          {value}
        </span>
        <span className="shrink-0 text-ice-deep dark:text-ice-bright">
          <Icon d={ICONS.pencil} className="h-4 w-4" />
        </span>
      </button>
      {open && children && <div className="px-2 pb-2 pt-1">{children}</div>}
    </div>
  );
}

function ManageNovelModal({
  novel,
  onClose,
  onChanged,
}: {
  novel: StudioNovel;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [current, setCurrent] = useState(novel);
  const [coverActions, setCoverActions] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(novel.title);
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(novel.synopsis ?? "");
  const [chapters, setChapters] = useState<StudioChapterMeta[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [openDetail, setOpenDetail] = useState<string | null>(null);
  const [facets, setFacets] = useState<TagFacet[]>([]);
  const [genreDraft, setGenreDraft] = useState(novel.genre);
  const [languageDraft, setLanguageDraft] = useState(novel.language);
  const [countryDraft, setCountryDraft] = useState(novel.country);
  const [tagsDraft, setTagsDraft] = useState<string[]>(
    novel.tags.map((tag) => tag.slug),
  );
  useEffect(() => {
    let cancelled = false;
    fetchTags()
      .then((rows) => {
        if (!cancelled) setFacets(rows);
      })
      .catch(() => {
        // Genre fallback list still renders without taxonomy.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadChapters = useCallback(() => {
    fetchStudioChapters(novel.slug)
      .then(setChapters)
      .catch(() => setChapters([]));
  }, [novel.slug]);
  useEffect(loadChapters, [loadChapters]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(t.wr2Saved);
      onChanged();
    } catch {
      setError(t.wr2SaveError);
    } finally {
      setBusy(false);
    }
  }

  const titleWords = countWords(titleDraft);
  const descWords = countWords(descDraft);

  return (
    <ModalShell label={`${t.wr2Manage}: ${current.title}`} onClose={onClose} closeOnBack panelClassName="max-w-lg">
      <div className="flex h-[min(86dvh,720px)] flex-col">
      <div className="flex items-start justify-between gap-3">
        <h2 className="aks-h2 min-w-0">{t.wr2ManageWorks}</h2>
        <button type="button" onClick={onClose} aria-label={t.wr2Close} className="aks-icon-btn -mr-2 -mt-1 shrink-0">
          <Icon d={ICONS.x} />
        </button>
      </div>

      <div className="mt-2 min-h-0 grow overflow-y-auto overscroll-contain pr-1">
      <div className="mt-2 flex min-w-0 gap-4">
        <div className="relative w-24 shrink-0 sm:w-28">
          <button
            type="button"
            onClick={() => setCoverActions((v) => !v)}
            aria-expanded={coverActions}
            aria-label={t.wr2CoverHint}
            title={t.wr2CoverHint}
            className="block w-full overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60"
          >
            <NovelCover
              title={current.title}
              coverUrl={current.coverUrl}
              coverTone=""
              bare
              compact
              className="aspect-[2/3] w-full"
            />
          </button>
          {coverActions && (
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-graphite/85 p-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                aria-label={t.wr2UploadCover}
                title={t.wr2UploadCover}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-white transition hover:bg-white/15 disabled:opacity-40"
              >
                <Icon d={ICONS.upload} />
              </button>
              {current.coverUrl && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await removeNovelCover(current.slug);
                      setCurrent((v) => ({ ...v, coverUrl: null }));
                      setCoverActions(false);
                    })
                  }
                  aria-label={t.wr2RemoveCover}
                  title={t.wr2RemoveCover}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-white transition hover:bg-white/15 disabled:opacity-40"
                >
                  <Icon d={ICONS.trash} />
                </button>
              )}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label={t.wr2UploadCover}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void run(async () => {
                const url = await uploadNovelCover(current.slug, file);
                setCurrent((v) => ({ ...v, coverUrl: url }));
                setCoverActions(false);
              });
            }}
          />
        </div>

        <div className="min-w-0 grow">
          {editingTitle ? (
            <div>
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                aria-label={t.wr2ColTitle}
                className="aks-input min-h-[44px] w-full"
                autoFocus
              />
              <p className={`aks-meta mt-1 tabular-nums ${titleWords > TITLE_MAX_WORDS ? "font-semibold text-red-700 dark:text-red-300" : ""}`}>
                {t.wr2Words.replace("{count}", String(titleWords)).replace("{max}", String(TITLE_MAX_WORDS))}
                {titleWords > TITLE_MAX_WORDS ? ` · ${t.wr2TitleTooLong.replace("{max}", String(TITLE_MAX_WORDS))}` : ""}
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={busy || titleWords === 0 || titleWords > TITLE_MAX_WORDS}
                  onClick={() =>
                    void run(async () => {
                      const updated = await patchNovel(current.slug, { title: titleDraft });
                      setCurrent(updated);
                      setEditingTitle(false);
                    })
                  }
                  className="aks-btn-primary aks-btn-sm min-h-[44px]"
                >
                  {busy ? t.wr2Saving : t.wr2Save}
                </button>
                <button type="button" onClick={() => { setTitleDraft(current.title); setEditingTitle(false); }} className="aks-btn-ghost aks-btn-sm min-h-[44px]">
                  {t.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title={t.wr2EditDescription}
              className="block min-h-[44px] w-full min-w-0 text-left"
            >
              <span className="block break-words font-reader text-xl font-bold leading-snug text-ink dark:text-white">
                {current.title}
              </span>
            </button>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`aks-badge ${current.isPublic ? "text-ice-deep dark:text-ice-bright" : "text-ink/55 dark:text-white/55"}`}>
              {current.isPublic ? t.wr2Published : t.wr2Draft}
            </span>
            <select
              aria-label={t.statusLabel}
              value={current.status}
              disabled={busy}
              onChange={(e) => {
                const status = e.target.value as StudioNovel["status"];
                void run(async () => {
                  const updated = await patchNovel(current.slug, { status });
                  setCurrent(updated);
                });
              }}
              className="aks-input min-h-[44px] w-auto px-3 text-sm font-semibold"
            >
              <option value="ongoing">{t.wr2StatusOngoing}</option>
              <option value="completed">{t.wr2StatusCompleted}</option>
              <option value="hiatus">{t.wr2StatusHiatus}</option>
            </select>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const updated = await patchNovel(current.slug, { isPublic: !current.isPublic });
                setCurrent(updated);
              })
            }
            className={`${current.isPublic ? "aks-btn-secondary" : "aks-btn-primary"} mt-3 inline-flex min-h-[44px] items-center gap-2`}
          >
            <Icon d={current.isPublic ? ICONS.eyeOff : ICONS.eye} className="h-[18px] w-[18px]" />
            {current.isPublic ? t.wr2Unpublish : t.wr2Publish}
          </button>
        </div>
      </div>

      <div className="mt-5">
        <h3 className="aks-h3">{t.wr2Description}</h3>
        {editingDesc ? (
          <div className="mt-2">
            <textarea
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              aria-label={t.wr2Description}
              rows={5}
              autoFocus
              className="aks-input w-full"
            />
            <p className={`aks-meta mt-1 tabular-nums ${descWords > SYNOPSIS_MAX_WORDS ? "font-semibold text-red-700 dark:text-red-300" : ""}`}>
              {t.wr2Words.replace("{count}", String(descWords)).replace("{max}", String(SYNOPSIS_MAX_WORDS))}
              {descWords > SYNOPSIS_MAX_WORDS ? ` · ${t.wr2DescTooLong.replace("{max}", String(SYNOPSIS_MAX_WORDS))}` : ""}
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={busy || descWords > SYNOPSIS_MAX_WORDS}
                onClick={() =>
                  void run(async () => {
                    const updated = await patchNovel(current.slug, { synopsis: descDraft });
                    setCurrent(updated);
                    setEditingDesc(false);
                  })
                }
                className="aks-btn-primary aks-btn-sm min-h-[44px]"
              >
                {busy ? t.wr2Saving : t.wr2Save}
              </button>
              <button type="button" onClick={() => { setDescDraft(current.synopsis ?? ""); setEditingDesc(false); }} className="aks-btn-ghost aks-btn-sm min-h-[44px]">
                {t.cancel}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingDesc(true)}
            title={t.wr2EditDescription}
            className="mt-1 block max-h-36 min-h-[44px] w-full min-w-0 overflow-y-auto overscroll-contain rounded-lg px-2 py-2 text-left transition hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]"
          >
            <span className={`block whitespace-pre-wrap break-words text-[15px] leading-relaxed ${current.synopsis ? "text-ink/85 dark:text-white/85" : "text-ink/45 dark:text-white/45"}`}>
              {current.synopsis || t.wr2NoDescription}
            </span>
          </button>
        )}
      </div>

      <div className="mt-5">
        <h3 className="aks-h3">{t.wr2Detail}</h3>
        <div className="mt-1 divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
          <DetailRow
            label={t.studioGenre}
            value={studioGenreLabel(t, current.genre)}
            open={openDetail === "genre"}
            onToggle={() => {
              setGenreDraft(current.genre);
              setOpenDetail(openDetail === "genre" ? null : "genre");
            }}
          >
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={t.studioGenre}
                value={genreDraft}
                onChange={(e) => setGenreDraft(e.target.value)}
                className="aks-input min-h-[44px] min-w-0 grow px-3 text-sm font-semibold"
              >
                {withCurrentGenre(genreOptionsFromFacets(facets), current.genre).map((genre) => (
                  <option key={genre.slug} value={genre.slug}>
                    {tagLabel(genre, lang)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || genreDraft === current.genre}
                onClick={() =>
                  void run(async () => {
                    const updated = await patchNovel(current.slug, { genre: genreDraft });
                    setCurrent(updated);
                    setOpenDetail(null);
                  })
                }
                className="aks-btn-primary aks-btn-sm min-h-[44px]"
              >
                {t.wr2Save}
              </button>
            </div>
          </DetailRow>
          <DetailRow
            label={t.novelLanguage}
            value={languageName(current.language, lang)}
            open={openDetail === "language"}
            onToggle={() => {
              setLanguageDraft(current.language);
              setOpenDetail(openDetail === "language" ? null : "language");
            }}
          >
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={t.novelLanguage}
                value={languageDraft}
                onChange={(e) => setLanguageDraft(e.target.value)}
                className="aks-input min-h-[44px] min-w-0 grow px-3 text-sm font-semibold"
              >
                {((MARKET_LANGUAGES as readonly string[]).includes(current.language)
                  ? MARKET_LANGUAGES
                  : [current.language, ...MARKET_LANGUAGES]
                ).map((code) => (
                  <option key={code} value={code}>
                    {languageName(code, lang)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || languageDraft === current.language}
                onClick={() =>
                  void run(async () => {
                    const updated = await patchNovel(current.slug, { language: languageDraft });
                    setCurrent(updated);
                    setOpenDetail(null);
                  })
                }
                className="aks-btn-primary aks-btn-sm min-h-[44px]"
              >
                {t.wr2Save}
              </button>
            </div>
          </DetailRow>
          <DetailRow
            label={t.countryLabel}
            value={countryName(current.country, lang)}
            open={openDetail === "country"}
            onToggle={() => {
              setCountryDraft(current.country);
              setOpenDetail(openDetail === "country" ? null : "country");
            }}
          >
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={t.countryLabel}
                value={countryDraft}
                onChange={(e) => setCountryDraft(e.target.value)}
                className="aks-input min-h-[44px] min-w-0 grow px-3 text-sm font-semibold"
              >
                {(STUDIO_COUNTRIES.includes(current.country)
                  ? STUDIO_COUNTRIES
                  : [current.country, ...STUDIO_COUNTRIES]
                ).map((code) => (
                  <option key={code} value={code}>
                    {countryName(code, lang)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || countryDraft === current.country}
                onClick={() =>
                  void run(async () => {
                    const updated = await patchNovel(current.slug, { country: countryDraft });
                    setCurrent(updated);
                    setOpenDetail(null);
                  })
                }
                className="aks-btn-primary aks-btn-sm min-h-[44px]"
              >
                {t.wr2Save}
              </button>
            </div>
          </DetailRow>
          <DetailRow
            label={t.studioTagsTitle}
            value={
              current.tags.length > 0
                ? current.tags.map((tag) => tagLabel(tag, lang)).join(", ")
                : "—"
            }
            open={openDetail === "tags"}
            onToggle={() => {
              setTagsDraft(current.tags.map((tag) => tag.slug));
              setOpenDetail(openDetail === "tags" ? null : "tags");
            }}
          >
            <div className="max-h-64 overflow-y-auto overscroll-contain pr-1">
              <TagPicker facets={facets} selected={tagsDraft} onChange={setTagsDraft} />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const updated = await patchNovel(current.slug, { tags: tagsDraft });
                  setCurrent(updated);
                  setOpenDetail(null);
                })
              }
              className="aks-btn-primary aks-btn-sm mt-3 min-h-[44px]"
            >
              {t.wr2Save}
            </button>
          </DetailRow>
        </div>
        <dl className="aks-meta mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 px-2 tabular-nums">
          <div className="min-w-0 truncate">{`${t.wr2Slug}: ${current.slug}`}</div>
          <div>{`${t.hubDashRating}: ${current.likeRating !== null ? formatDecimal(current.likeRating, lang) : "—"}`}</div>
          <div>{`${t.wr2Created}: ${formatDate(current.createdAt, lang)}`}</div>
          <div>{`${t.wr2Updated}: ${formatDate(current.updatedAt, lang)}`}</div>
        </dl>
      </div>

      <div className="mt-5">
        <div className="flex items-center gap-2">
          <h3 className="aks-h3 min-w-0 grow">{t.wr2ChapterList}</h3>
          <PendingLink
            href={`/studio/write/${current.slug}/new`}
            className="aks-link inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold"
          >
            <Icon d={ICONS.plus} className="h-4 w-4" />
            {t.wr2AddChapter}
          </PendingLink>
        </div>
        {chapters === null ? (
          <div aria-hidden="true" className="mt-2 h-20 animate-pulse rounded-lg bg-ink/[0.03] dark:bg-white/5" />
        ) : chapters.length === 0 ? (
          <p className="aks-meta mt-2">{t.wr2NoChapters}</p>
        ) : (
          <ul className="mt-1 max-h-56 divide-y divide-ink/[0.07] overflow-y-auto overscroll-contain pr-1 dark:divide-white/[0.07]">
            {chapters.map((chapter) => (
              <li key={chapter.id} className="flex min-w-0 items-center gap-1 py-1">
                <span className="min-w-0 grow truncate text-sm font-semibold text-ink/85 dark:text-white/85">
                  {formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}
                </span>
                <span className="sr-only">{" · "}</span>
                <span className="aks-badge shrink-0">
                  {chapter.isPublished ? t.wr2Published : t.wr2Draft}
                </span>
                {confirmDelete === chapter.number ? (
                  <>
                    <span className="shrink-0 text-sm font-semibold text-red-700 dark:text-red-300">
                      {t.wr2ConfirmDeleteChapter}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await deleteChapter(current.slug, chapter.number);
                          setConfirmDelete(null);
                          loadChapters();
                        })
                      }
                      className="aks-btn-danger aks-btn-sm min-h-[44px] shrink-0"
                    >
                      {t.wr2YesDelete}
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(null)} className="aks-btn-ghost aks-btn-sm min-h-[44px] shrink-0">
                      {t.cancel}
                    </button>
                  </>
                ) : (
                  <>
                    <PendingLink
                      href={`/studio/write/${current.slug}/${chapter.number}`}
                      aria-label={`${t.wr2EditChapter}: ${formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}`}
                      title={t.wr2EditChapter}
                      className="aks-icon-btn shrink-0"
                    >
                      <Icon d={ICONS.pencil} className="h-[18px] w-[18px]" />
                    </PendingLink>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(chapter.number)}
                      aria-label={`${t.wr2DeleteChapter}: ${formatChapterTitle(chapter.chapterLabel, chapter.number, chapter.title)}`}
                      title={t.wr2DeleteChapter}
                      className="aks-icon-btn shrink-0 text-red-700 dark:text-red-300"
                    >
                      <Icon d={ICONS.trash} className="h-[18px] w-[18px]" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {notice && !error && (
        <p role="status" className="mt-4 text-sm font-semibold text-ice-deep dark:text-ice-bright">
          ✓ {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm font-semibold text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t aks-divider pt-4">
        <PendingLink href={`/studio/novels/${current.slug}`} className="aks-btn-secondary min-h-[44px]">
          {t.wr2FullSettings}
        </PendingLink>
        <span className="aks-meta tabular-nums">
          {`${formatCount(current.totalChapters, lang)} ${t.chapters} · ${formatCount(current.readsCount, lang)} ${t.hubDashReaders.toLowerCase()}`}
        </span>
      </div>
          </div>
      </div>
    </ModalShell>
  );
}

function ReaderStatsDetail({
  novels,
  selectedSlug,
  onSelect,
}: {
  novels: StudioNovel[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
}) {
  const { t, lang } = useI18n();
  const [days, setDays] = useState<7 | 14 | 30 | 90>(30);
  const sorted = useMemo(
    () => [...novels].sort((a, b) => b.readsCount - a.readsCount),
    [novels],
  );
  const selected =
    sorted.find((n) => n.slug === selectedSlug) ?? sorted[0] ?? null;
  const { series, error, retry } = useReaderSeries(selected?.slug ?? null, days);
  if (sorted.length === 0) {
    return <p className="aks-meta mt-3">{t.wr2NoWorks}</p>;
  }
  return (
    <div className="mt-3 min-w-0">
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t.wr2WorkLabel}
          value={selected?.slug ?? ""}
          onChange={(e) => onSelect(e.target.value)}
          className="aks-input min-h-[44px] min-w-0 grow px-3 text-sm font-semibold sm:max-w-xs"
        >
          {sorted.map((novel) => (
            <option key={novel.id} value={novel.slug}>
              {novel.title}
            </option>
          ))}
        </select>
        <select
          aria-label={t.wr2RangeLabel}
          value={String(days)}
          onChange={(e) => setDays(Number(e.target.value) as 7 | 14 | 30 | 90)}
          className="aks-input min-h-[44px] w-auto px-3 text-sm font-semibold"
        >
          {[7, 14, 30, 90].map((d) => (
            <option key={d} value={d}>
              {d} {lang === "id" ? "hari" : "days"}
            </option>
          ))}
        </select>
      </div>
      <div className="aks-card mt-3 p-4">
        {error ? (
          <p className="aks-meta">
            {t.wr2SeriesError} 
            <button type="button" onClick={retry} className="aks-link font-semibold">
              {t.wr2Retry}
            </button>
          </p>
        ) : series === null ? (
          <div aria-hidden="true" className="h-40 animate-pulse rounded-lg bg-ink/[0.03] dark:bg-white/5" />
        ) : series.totalSessions === 0 ? (
          <p className="aks-meta flex min-h-[160px] items-center">{t.wr2NoReaderData}</p>
        ) : (
          <>
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              <div>
                <dt className="aks-stat-label">{t.hubDashReaders}</dt>
                <dd className="aks-stat-num mt-1 tabular-nums">
                  {formatCount(series.totalReaders, lang)}
                </dd>
              </div>
              <div>
                <dt className="aks-stat-label">{t.wr2Sessions}</dt>
                <dd className="aks-stat-num mt-1 tabular-nums">
                  {formatCount(series.totalSessions, lang)}
                </dd>
              </div>
              <div>
                <dt className="aks-stat-label">{t.wr2ReadersToday}</dt>
                <dd className="aks-stat-num mt-1 tabular-nums">
                  {formatCount(series.points[series.points.length - 1]?.readers ?? 0, lang)}
                </dd>
              </div>
            </dl>
            <div className="mt-4">
              <ReaderSparkline series={series} height={160} />
            </div>
            <div aria-hidden="true" className="aks-meta mt-1.5 flex justify-between font-semibold tabular-nums">
              {[series.points[0], series.points[series.points.length - 1]]
                .filter(Boolean)
                .map((point, i) => (
                  <span key={`${point.date}-${i}`}>
                    {new Date(`${point.date}T00:00:00`).toLocaleDateString(
                      lang === "id" ? "id-ID" : "en-US",
                      { day: "numeric", month: "short" },
                    )}
                  </span>
                ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border aks-divider">
        <table className="w-full table-fixed text-left text-sm">
          <thead>
            <tr className="border-b aks-divider bg-ink/[0.02] dark:bg-white/[0.03]">
              <th scope="col" className="px-3 py-2.5 font-semibold text-ink/60 dark:text-white/60">{t.wr2ColTitle}</th>
              <th scope="col" className="w-[76px] px-2 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60">{t.hubDashReaders}</th>
              <th scope="col" className="hidden w-[64px] px-2 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60 min-[480px]:table-cell">{t.hubDashLikes}</th>
              <th scope="col" className="w-[64px] px-2 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60">{t.hubDashRating}</th>
              <th scope="col" className="w-[56px] px-3 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60">{t.wr2ColChapters}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
            {sorted.map((novel) => (
              <tr key={novel.id} className={novel.slug === selected?.slug ? "bg-ice-soft/50 dark:bg-ice/10" : undefined}>
                <td className="min-w-0 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => onSelect(novel.slug)}
                    className="block min-h-[44px] w-full min-w-0 truncate text-left font-semibold text-ink dark:text-white"
                  >
                    {novel.title}
                  </button>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{formatCount(novel.readsCount, lang)}</td>
                <td className="hidden px-2 py-2 text-right tabular-nums min-[480px]:table-cell">{formatCount(novel.likesCount, lang)}</td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {novel.likeRating !== null ? formatDecimal(novel.likeRating, lang) : "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCount(novel.publishedChapters, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface WriterStudioBlocks {
  queue: ReactNode;
  workspace: ReactNode;
  jobs: ReactNode;
  profile: ReactNode;
  incomeFull: ReactNode;
  incomeChart: ReactNode;
  incomeRangeToggle: ReactNode;
}

export function WriterStudio({
  title,
  novels,
  continueHref,
  location,
  onNavigate,
  blocks,
  byRole,
  onNovelsChanged,
}: {
  title: string;
  novels: StudioNovel[];
  continueHref: string | null;
  location: WriterLocation;
  onNavigate: (loc: WriterLocation) => void;
  blocks: WriterStudioBlocks;
  byRole: { label: string; value: number }[];
  onNovelsChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [manageNovel, setManageNovel] = useState<StudioNovel | null>(null);
  const [readerSlug, setReaderSlug] = useState<string | null>(null);
  const tab = location.tab;

  // Land on the requested part after a tab switch (the > icons).
  useEffect(() => {
    if (!location.part) return;
    const id = `writer-part-${location.part}`;
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location]);

  const go = (nextTab: WriterTab, part: WriterPart | null = null) =>
    onNavigate({ tab: nextTab, part });

  const recent = useMemo(
    () =>
      [...novels]
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
        .slice(0, 5),
    [novels],
  );
  const incomeByWork = useMemo(
    () =>
      [...novels]
        .filter((n) => n.earningsCoins !== 0)
        .sort((a, b) => b.earningsCoins - a.earningsCoins)
        .slice(0, 5),
    [novels],
  );
  const sourceRows = byRole.filter((row) => row.value !== 0);

  const analysisSummary = (
    <div className="mt-3 grid min-w-0 gap-x-10 gap-y-5 sm:grid-cols-2">
      <div className="min-w-0">
        <h3 className="aks-h3">{t.wr2BySource}</h3>
        {sourceRows.length === 0 ? (
          <p className="aks-meta mt-2">{t.wr2NoIncome}</p>
        ) : (
          <dl className="mt-2 divide-y divide-ink/[0.07] border-y aks-divider dark:divide-white/[0.07]">
            {sourceRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="min-w-0 truncate text-sm font-semibold text-ink/70 dark:text-white/70">{row.label}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-ink dark:text-white">
                  {formatCount(row.value, lang)} {t.wr2Coins}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="min-w-0">
        <h3 className="aks-h3">{t.wr2ByWork}</h3>
        {incomeByWork.length === 0 ? (
          <p className="aks-meta mt-2">{t.wr2NoIncome}</p>
        ) : (
          <dl className="mt-2 divide-y divide-ink/[0.07] border-y aks-divider dark:divide-white/[0.07]">
            {incomeByWork.map((novel) => (
              <div key={novel.id} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="min-w-0 truncate text-sm font-semibold text-ink/70 dark:text-white/70">{novel.title}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-ink dark:text-white">
                  {formatCount(novel.earningsCoins, lang)} {t.wr2Coins}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[880px] min-w-0 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:pb-16">
      <h1 className="flex items-center justify-center gap-2.5 text-center font-reader text-[30px] font-bold leading-tight text-ink dark:text-white sm:text-[34px]">
        <span className="text-ice-calm dark:text-ice">
          <Icon d={ICONS.pen} className="h-8 w-8" />
        </span>
        {title}
      </h1>

      <div className="mt-5">
        <UnderlineTabs
          idPrefix="writer"
          label={title}
          tabs={[
            { key: "home", label: t.wr2TabHome, icon: ICONS.home },
            { key: "works", label: t.wr2TabWorks, icon: ICONS.book },
            { key: "stats", label: t.wr2TabStats, icon: ICONS.chart },
          ]}
          active={tab}
          onChange={(next) => go(next)}
        />
      </div>

      {tab === "home" && (
        <div role="tabpanel" id="writer-panel-home" aria-labelledby="writer-tab-home">
          <div className="mt-5 grid grid-cols-2 gap-3">
            {continueHref ? (
              <PendingLink href={continueHref} className="aks-btn-primary min-h-[52px] justify-center text-center">
                {t.wr2Continue}
              </PendingLink>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="min-h-[52px] cursor-not-allowed rounded-xl bg-ink/[0.08] px-4 text-center font-semibold text-ink/40 dark:bg-white/[0.08] dark:text-white/40"
              >
                {t.wr2Continue}
              </button>
            )}
            <PendingLink href="/studio/novels/new" className="aks-btn-secondary min-h-[52px] justify-center text-center">
              {t.wr2Create}
            </PendingLink>
          </div>

          <section id="writer-part-readers" aria-label={t.wr2ReaderStats} className="mt-8 scroll-mt-24">
            <SectionHead title={t.wr2ReaderStats} moreLabel={t.wr2SeeAll} onMore={() => go("stats", "readers")} />
            <ReaderCarousel
              novels={novels}
              onOpen={(slug) => {
                setReaderSlug(slug);
                go("stats", "readers");
              }}
            />
          </section>

          <section id="writer-part-manage" aria-label={t.wr2ManageWorks} className="mt-10 scroll-mt-24">
            <SectionHead title={t.wr2ManageWorks} moreLabel={t.wr2SeeAll} onMore={() => go("works", "manage")} />
            {recent.length === 0 ? (
              <p className="aks-meta mt-3">{t.wr2NoWorks}</p>
            ) : (
              <ul className="mt-2 divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
                {recent.map((novel) => (
                  <li key={novel.id}>
                    <button
                      type="button"
                      onClick={() => {
                        go("works", "manage");
                        setManageNovel(novel);
                      }}
                      className="flex min-h-[56px] w-full min-w-0 items-center gap-3 py-2 text-left"
                    >
                      <span className="w-9 shrink-0 overflow-hidden rounded">
                        <NovelCover title={novel.title} coverUrl={novel.coverUrl} coverTone="" bare compact className="aspect-[2/3] w-full" />
                      </span>
                      <span className="min-w-0 grow">
                        <span className="block truncate font-semibold text-ink dark:text-white">{novel.title}</span>
                        <span className="aks-meta block tabular-nums">
                          {`${formatCount(novel.totalChapters, lang)} ${t.chapters} · ${novel.isPublic ? t.wr2Published : t.wr2Draft}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-ink/35 dark:text-white/35">
                        <Icon d={ICONS.chevronRight} className="h-5 w-5" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="writer-part-income" aria-label={t.wr2IncomeStats} className="mt-10 scroll-mt-24">
            <div className="flex items-center gap-2">
              <h2 className="aks-h2 min-w-0 grow truncate">{t.wr2IncomeStats}</h2>
              {blocks.incomeRangeToggle}
              <button
                type="button"
                onClick={() => go("stats", "income")}
                aria-label={`${t.wr2SeeAll}: ${t.wr2IncomeStats}`}
                title={t.wr2SeeAll}
                className="aks-icon-btn -mr-2 shrink-0 text-ice-deep dark:text-ice-bright"
              >
                <Icon d={ICONS.chevronRight} className="h-6 w-6" />
              </button>
            </div>
            <div className="mt-4 min-w-0">{blocks.incomeChart}</div>
          </section>

          <section id="writer-part-analysis" aria-label={t.wr2IncomeAnalysis} className="mt-10 scroll-mt-24">
            <SectionHead title={t.wr2IncomeAnalysis} moreLabel={t.wr2SeeAll} onMore={() => go("stats", "analysis")} />
            {analysisSummary}
          </section>

          <div id="writer-part-queue" className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            <div id="writer-part-comments" className="scroll-mt-24">
              {blocks.queue}
            </div>
          </div>
        </div>
      )}

      {tab === "works" && (
        <div role="tabpanel" id="writer-panel-works" aria-labelledby="writer-tab-works">
          <section id="writer-part-manage" aria-label={t.wr2ManageWorks} className="mt-6 scroll-mt-24">
            <SectionHead title={t.wr2ManageWorks} moreLabel={t.wr2SeeAll} />
            <WorksTable novels={novels} onManage={setManageNovel} />
          </section>
          <div id="writer-part-workspace" className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            {blocks.workspace}
          </div>
          <div id="writer-part-jobs" className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            {blocks.jobs}
          </div>
        </div>
      )}

      {tab === "stats" && (
        <div role="tabpanel" id="writer-panel-stats" aria-labelledby="writer-tab-stats">
          <section id="writer-part-readers" aria-label={t.wr2ReaderStats} className="mt-6 scroll-mt-24">
            <SectionHead title={t.wr2ReaderStats} moreLabel={t.wr2SeeAll} />
            <ReaderStatsDetail novels={novels} selectedSlug={readerSlug} onSelect={setReaderSlug} />
          </section>
          <div id="writer-part-income" className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            {blocks.incomeFull}
          </div>
          <section id="writer-part-analysis" aria-label={t.wr2IncomeAnalysis} className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            <SectionHead title={t.wr2IncomeAnalysis} moreLabel={t.wr2SeeAll} />
            {analysisSummary}
          </section>
          <div id="writer-part-profile" className="mt-12 scroll-mt-24 border-t aks-divider pt-8">
            {blocks.profile}
          </div>
        </div>
      )}

      {manageNovel && (
        <ManageNovelModal
          novel={novels.find((n) => n.id === manageNovel.id) ?? manageNovel}
          onClose={() => setManageNovel(null)}
          onChanged={onNovelsChanged}
        />
      )}
    </div>
  );
}
