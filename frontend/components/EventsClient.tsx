"use client";

// Event (/acara) — Maulana, 2026-12-17: no headline, no balance,
// no check-in/streak/referral tabs here. Just the admin-posted
// events under Sedang Berlangsung | Mendatang | Berakhir, as
// full-width cards: banner, name, participants + period meta,
// Detail + Bergabung actions. Reward claiming lives in the
// detail modal so the existing claim flow is never lost.
// Filter/search icons sit at the right end of the tab navbar
// (same as Pekerjaan) and act on the open tab only: query +
// category/genre state is kept per tab.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ModalShell } from "@/components/ModalShell";
import {
  TabPanel,
  TabToolbarIcons,
  UnderlineTabs,
  filterSelectClass,
  labelClass,
} from "@/components/MarketplaceUi";
import { resolveCoverUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { humanizeKey } from "@/lib/apiShape";
import {
  claimCoinEvent,
  fetchCoinEvents,
  joinCoinEvent,
  type CoinEvent,
  type CoinEventFacets,
} from "@/lib/coinsApi";
import { formatCount, useI18n, type Dict } from "@/lib/i18n";

type EventTab = "ongoing" | "upcoming" | "ended";

/** Search/filter state per tab — switching tabs never loses it. */
interface EventTabState {
  q: string;
  category: string;
  genre: string;
  filterOpen: boolean;
  searchOpen: boolean;
}

const EMPTY_TAB_STATE: EventTabState = {
  q: "",
  category: "",
  genre: "",
  filterOpen: false,
  searchOpen: false,
};

function Icon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[18px] w-[18px] shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  calendar:
    "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm0 5h14M8 3v4M16 3v4",
  check: "M20 6 9 17l-5-5",
  close: "M6 6l12 12M18 6L6 18",
  gift: "M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 7h18v4H3zM12 7v14M12 7a3 3 0 1 1 3-3c0 2-3 3-3 3zm0 0a3 3 0 1 0-3-3c0 2 3 3 3 3z",
};

function formatPeriod(event: CoinEvent, lang: "id" | "en", t: Dict): string {
  const fmt = new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
  return t["ev.period"]
    .replace("{start}", fmt.format(start))
    .replace("{end}", fmt.format(end));
}

function eventTitle(event: CoinEvent, lang: "id" | "en"): string {
  return (lang === "id" ? event.titleId : event.titleEn) || event.titleId;
}

function eventDescription(event: CoinEvent, lang: "id" | "en"): string {
  return (
    (lang === "id" ? event.descriptionId : event.descriptionEn) ||
    event.descriptionId
  );
}

export function EventsClient() {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<EventTab>("ongoing");
  const [tabStates, setTabStates] = useState<
    Record<EventTab, EventTabState>
  >({
    ongoing: { ...EMPTY_TAB_STATE },
    upcoming: { ...EMPTY_TAB_STATE },
    ended: { ...EMPTY_TAB_STATE },
  });
  const [events, setEvents] = useState<CoinEvent[] | null>(null);
  const [facets, setFacets] = useState<CoinEventFacets>({
    categories: [],
    genres: [],
  });
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [detail, setDetail] = useState<CoinEvent | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimNotice, setClaimNotice] = useState("");
  const [claimError, setClaimError] = useState("");
  const seqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const current = tabStates[tab];
  const hasFilters = Boolean(current.category || current.genre);
  const isFiltered = hasFilters || current.q.trim() !== "";

  useEffect(() => {
    if (current.searchOpen) searchInputRef.current?.focus();
  }, [current.searchOpen, tab]);

  const load = useCallback(
    async (status: EventTab, state: EventTabState, silent = false) => {
      const seq = ++seqRef.current;
      if (!silent) setEvents(null);
      else setRefreshing(true);
      setLoadError(false);
      try {
        const page = await fetchCoinEvents({
          status,
          q: state.q.trim() || undefined,
          category: state.category || undefined,
          genre: state.genre || undefined,
          sort:
            status === "upcoming"
              ? "starting"
              : status === "ended"
                ? "newest"
                : "ending",
          limit: 50,
          offset: 0,
        });
        if (seqRef.current !== seq) return;
        setEvents(page.events);
        // Facets count all active events server-side; merge so
        // options never vanish mid-filter.
        setFacets((prev) => {
          const merge = (
            oldRows: CoinEventFacets["categories"],
            newRows: CoinEventFacets["categories"],
          ) => {
            const byValue = new Map(oldRows.map((row) => [row.value, row]));
            for (const row of newRows) {
              const old = byValue.get(row.value);
              byValue.set(row.value, {
                value: row.value,
                count: Math.max(old?.count ?? 0, row.count),
              });
            }
            return [...byValue.values()];
          };
          return {
            categories: merge(prev.categories, page.facets.categories),
            genres: merge(prev.genres, page.facets.genres),
          };
        });
      } catch {
        if (seqRef.current !== seq) return;
        setLoadError(true);
        if (!silent) setEvents([]);
      } finally {
        if (seqRef.current === seq) setRefreshing(false);
      }
    },
    [],
  );

  // Initial load once the session resolves; tab switches and
  // filter/search changes load explicitly in their handlers so
  // each tab keeps (and re-applies) its own state.
  const initialLoadRef = useRef(false);
  useEffect(() => {
    if (authLoading || !user || initialLoadRef.current) return;
    initialLoadRef.current = true;
    void load(tab, tabStates[tab]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user]);

  const updateTabState = useCallback(
    (status: EventTab, patch: Partial<EventTabState>): EventTabState => {
      const next = { ...tabStates[status], ...patch };
      setTabStates((prev) => ({ ...prev, [status]: next }));
      return next;
    },
    [tabStates],
  );

  const selectTab = (next: EventTab) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    setTab(next);
    void load(next, tabStates[next]);
  };

  const onSearchChange = (value: string) => {
    const next = updateTabState(tab, { q: value });
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void load(tab, next, true);
    }, 300);
  };

  const closeSearch = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const next = updateTabState(tab, { searchOpen: false, q: "" });
    void load(tab, next, true);
  };

  const onFilterChange = (patch: Partial<EventTabState>) => {
    const next = updateTabState(tab, patch);
    void load(tab, next, true);
  };

  const clearFilters = () => onFilterChange({ category: "", genre: "" });

  const patchEvent = useCallback((id: string, patch: Partial<CoinEvent>) => {
    setEvents((prev) =>
      (prev ?? []).map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)),
    );
    setDetail((prev) =>
      prev && prev.id === id ? { ...prev, ...patch } : prev,
    );
  }, []);

  async function onJoin(event: CoinEvent) {
    if (event.joined || joiningId) return;
    setJoiningId(event.id);
    setJoinError("");
    try {
      const result = await joinCoinEvent(event.id);
      patchEvent(event.id, {
        joined: true,
        participantsCount: result.participantsCount,
      });
    } catch {
      setJoinError(t["ev.joinError"]);
    } finally {
      setJoiningId(null);
    }
  }

  async function onClaim(event: CoinEvent) {
    if (claiming || event.claimed) return;
    setClaiming(true);
    setClaimError("");
    setClaimNotice("");
    try {
      const result = await claimCoinEvent(event.id);
      patchEvent(event.id, { claimed: true });
      setClaimNotice(
        t["ev.claimSuccess"].replace(
          "{coins}",
          formatCount(result.rewardCoins || event.rewardCoins, lang),
        ),
      );
    } catch {
      setClaimError(t["ev.claimError"]);
    } finally {
      setClaiming(false);
    }
  }

  const joinButton = (event: CoinEvent, inModal = false) => {
    const ended = tab === "ended";
    if (event.joined) {
      return (
        <button
          type="button"
          disabled
          className="aks-btn-secondary shrink-0"
          aria-label={t["ev.joined"]}
        >
          <Icon d={ICONS.check} />
          {t["ev.joined"]}
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled={ended || joiningId === event.id}
        onClick={() => void onJoin(event)}
        className={`${inModal ? "aks-btn-primary" : "aks-btn-primary"} shrink-0`}
      >
        {joiningId === event.id ? t["ev.joining"] : t["ev.join"]}
      </button>
    );
  };

  const metaRow = (event: CoinEvent) => (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-ink/65 dark:text-white/65">
      <span className="inline-flex items-center gap-1.5">
        <Icon d={ICONS.users} />
        {t["ev.participants"].replace(
          "{count}",
          formatCount(event.participantsCount, lang),
        )}
      </span>
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Icon d={ICONS.calendar} />
        <span className="min-w-0">{formatPeriod(event, lang, t)}</span>
      </span>
    </div>
  );

  const banner = (event: CoinEvent, tall = false) => {
    const src = event.bannerUrl ? resolveCoverUrl(event.bannerUrl) : null;
    if (!src) return null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={t["ev.bannerAlt"].replace("{title}", eventTitle(event, lang))}
        loading="lazy"
        className={`w-full object-cover ${tall ? "max-h-[320px]" : "aspect-[16/7] max-h-[260px]"}`}
      />
    );
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto w-full max-w-[760px] py-6 sm:py-10">
        <div className="aks-empty">
          <p className="aks-empty-title">{t.navEvents}</p>
          <p className="aks-empty-sub">{t.mpLoginPrompt}</p>
          <Link href="/login?next=%2Facara" className="aks-btn-primary mt-5">
            {t.login}
          </Link>
        </div>
      </div>
    );
  }

  const emptyLabel =
    tab === "ongoing"
      ? t["ev.emptyOngoing"]
      : tab === "upcoming"
        ? t["ev.emptyUpcoming"]
        : t["ev.emptyEnded"];

  return (
    <div className="mx-auto w-full max-w-[760px] min-w-0 py-4 sm:py-8">
      <UnderlineTabs
        idPrefix="event"
        label={t.navEvents}
        tabs={[
          {
            key: "ongoing",
            label: t["ev.tabOngoing"],
            icon: "M5 3l14 9-14 9V3z",
          },
          {
            key: "upcoming",
            label: t["ev.tabUpcoming"],
            icon: ICONS.calendar,
          },
          {
            key: "ended",
            label: t["ev.tabEnded"],
            icon: "M20 6 9 17l-5-5",
          },
        ]}
        active={tab}
        onChange={selectTab}
        trailing={
          <TabToolbarIcons
            filterLabel={t["ev.filter"]}
            searchLabel={t["ev.search"]}
            filterOpen={current.filterOpen}
            searchOpen={current.searchOpen}
            hasFilters={hasFilters}
            onToggleFilter={() =>
              updateTabState(tab, { filterOpen: !current.filterOpen })
            }
            onToggleSearch={() => {
              if (current.searchOpen) closeSearch();
              else updateTabState(tab, { searchOpen: true });
            }}
          />
        }
      />

      {current.searchOpen && (
        <div className="relative mt-3">
          <input
            ref={searchInputRef}
            type="search"
            value={current.q}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t["ev.searchPlaceholder"]}
            aria-label={t["ev.search"]}
            className="aks-input mt-0 min-h-[44px] rounded-full pl-4 pr-12"
          />
          <button
            type="button"
            onClick={closeSearch}
            aria-label={t["ev.searchClose"]}
            className="aks-icon-btn absolute right-1 top-1/2 h-10 w-10 -translate-y-1/2"
          >
            <Icon d={ICONS.close} />
          </button>
        </div>
      )}
      {current.filterOpen && (
        <div className="aks-card aks-card-pad mt-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="aks-kicker">{t.mpFilters}</h2>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="aks-btn-ghost aks-btn-sm"
              >
                {t.filterClear}
              </button>
            )}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-3">
            <div>
              <label htmlFor="event-filter-category" className={labelClass}>
                {t["ev.filterCategory"]}
              </label>
              <select
                id="event-filter-category"
                value={current.category}
                disabled={facets.categories.length === 0}
                onChange={(e) => onFilterChange({ category: e.target.value })}
                className={filterSelectClass}
              >
                <option value="">{t["ev.categoryAll"]}</option>
                {facets.categories.map((facet) => (
                  <option key={facet.value} value={facet.value}>
                    {`${humanizeKey(facet.value, lang)} (${formatCount(facet.count, lang)})`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="event-filter-genre" className={labelClass}>
                {t["ev.filterGenre"]}
              </label>
              <select
                id="event-filter-genre"
                value={current.genre}
                disabled={facets.genres.length === 0}
                onChange={(e) => onFilterChange({ genre: e.target.value })}
                className={filterSelectClass}
              >
                <option value="">{t["ev.genreAll"]}</option>
                {facets.genres.map((facet) => (
                  <option key={facet.value} value={facet.value}>
                    {`${humanizeKey(facet.value, lang)} (${formatCount(facet.count, lang)})`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      <TabPanel idPrefix="event" tabKey={tab} active={tab}>
        <div className="pt-4">
          {joinError && (
            <p
              role="alert"
              className="mb-4 text-sm font-medium text-danger dark:text-danger-bright"
            >
              {joinError}
            </p>
          )}
          {events === null ? (
            <div role="status" aria-label={t["ev.loading"]} aria-busy="true">
              <span className="sr-only">{t["ev.loading"]}</span>
              <div aria-hidden="true" className="space-y-4">
                {[0, 1].map((i) => (
                  <div key={i} className="aks-card overflow-hidden">
                    <div className="aks-skeleton aspect-[16/7] w-full" />
                    <div className="aks-card-pad">
                      <div className="aks-skeleton h-5 w-1/2" />
                      <div className="aks-skeleton mt-2 h-4 w-2/3" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="aks-empty">
              <p className="aks-empty-title">{t["ev.loadError"]}</p>
              <button
                type="button"
                onClick={() => void load(tab, current)}
                className="aks-btn-secondary mt-4"
              >
                {t.retry}
              </button>
            </div>
          ) : events.length === 0 ? (
            isFiltered ? (
              <div className="aks-empty">
                <p className="aks-empty-title">{t["cn.eventsNoMatch"]}</p>
                <button
                  type="button"
                  onClick={() => {
                    if (searchTimerRef.current)
                      clearTimeout(searchTimerRef.current);
                    const next = updateTabState(tab, {
                      q: "",
                      category: "",
                      genre: "",
                    });
                    void load(tab, next, true);
                  }}
                  className="aks-btn-secondary mt-4"
                >
                  {t["ev.resetFilters"]}
                </button>
              </div>
            ) : (
              <div className="aks-empty">
                <p className="aks-empty-title">{emptyLabel}</p>
                <p className="aks-empty-sub">{t["ev.emptyHint"]}</p>
              </div>
            )
          ) : (
            <ul aria-busy={refreshing} className={`space-y-4 transition-opacity ${refreshing ? "opacity-60" : ""}`}>
              {events.map((event) => (
                <li key={event.id} className="aks-card min-w-0 overflow-hidden">
                  {banner(event)}
                  <div className="aks-card-pad">
                    <h2 className="break-words font-reader text-[22px] font-bold leading-snug text-ink dark:text-white">
                      {eventTitle(event, lang)}
                    </h2>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                      {metaRow(event)}
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDetail(event);
                            setClaimNotice("");
                            setClaimError("");
                          }}
                          className="aks-btn-secondary shrink-0"
                        >
                          {t["ev.detail"]}
                        </button>
                        {joinButton(event)}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </TabPanel>

      {detail && (
        <ModalShell
          label={eventTitle(detail, lang)}
          onClose={() => setDetail(null)}
          closeOnBack
          panelClassName="max-w-lg"
        >
          <div className="-mx-5 -mt-5 overflow-hidden rounded-t-lg sm:-mx-6 sm:-mt-6">
            {banner(detail, true)}
          </div>
          <div className="mt-4 flex items-start justify-between gap-3">
            <h2 className="min-w-0 break-words font-reader text-[24px] font-bold leading-snug text-ink dark:text-white">
              {eventTitle(detail, lang)}
            </h2>
            <button
              type="button"
              onClick={() => setDetail(null)}
              aria-label={t["ev.closeDetail"]}
              className="aks-icon-btn -mr-2 shrink-0"
            >
              <Icon d={ICONS.close} />
            </button>
          </div>
          <div className="mt-3">{metaRow(detail)}</div>
          {eventDescription(detail, lang) && (
            <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-[1.65] text-ink/85 dark:text-white/85">
              {eventDescription(detail, lang)}
            </p>
          )}
          <dl className="mt-4 space-y-2 border-t border-ink/[0.08] pt-4 text-sm dark:border-white/10">
            <div className="flex items-center justify-between gap-3">
              <dt className="inline-flex items-center gap-1.5 font-medium text-ink/65 dark:text-white/65">
                <Icon d={ICONS.gift} />
                {t["cn.eventReward"].replace("{coins}", "").trim() ||
                  t["ev.claim"]}
              </dt>
              <dd className="font-bold tabular-nums text-ice-deep dark:text-ice-bright">
                {`${formatCount(detail.rewardCoins, lang)} ${t.coins}`}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="font-medium text-ink/65 dark:text-white/65">
                {t["ev.target"].replace("{target}", "")}
              </dt>
              <dd className="font-bold tabular-nums text-ink dark:text-white">
                {t["cn.eventProgress"]
                  .replace("{progress}", formatCount(detail.progress, lang))
                  .replace("{target}", formatCount(detail.target, lang))}
              </dd>
            </div>
          </dl>

          <div aria-live="polite">
            {claimNotice && (
              <p className="mt-3 text-sm font-medium text-ice-deep dark:text-ice-bright">
                {claimNotice}
              </p>
            )}
            {claimError && (
              <p
                role="alert"
                className="mt-3 text-sm font-medium text-danger dark:text-danger-bright"
              >
                {claimError}
              </p>
            )}
            {joinError && (
              <p
                role="alert"
                className="mt-3 text-sm font-medium text-danger dark:text-danger-bright"
              >
                {joinError}
              </p>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {detail.claimed ? (
              <button type="button" disabled className="aks-btn-secondary">
                <Icon d={ICONS.check} />
                {t["ev.claimed"]}
              </button>
            ) : tab === "ongoing" && detail.progress >= detail.target ? (
              <button
                type="button"
                disabled={claiming}
                onClick={() => void onClaim(detail)}
                className="aks-btn-secondary"
              >
                {claiming ? t["ev.claiming"] : t["ev.claim"]}
              </button>
            ) : null}
            {joinButton(detail, true)}
          </div>
        </ModalShell>
      )}
    </div>
  );
}
