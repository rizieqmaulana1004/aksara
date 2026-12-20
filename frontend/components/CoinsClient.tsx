"use client";

// /coins is coins only (buy, payout, order history). The events /
// streak / referral sections below are the retired /acara variant
// (no caller passes variant="events" since EventsClient took over
// /acara with Berlangsung|Mendatang only); they stay unrendered
// until check-in/referral get a new home, and loadAll no longer
// fetches their data on the coins page.
// Sticky tab bar under the top bar, section in the URL. Legacy
// /coins?section=events|streak|referral redirects to /acara.
// Payment provider is Midtrans Snap: when the order
// response carries snap_token + client_key we load Snap.js (sandbox
// vs production by `mode`) and call snap.pay, falling back to
// redirect_url; without backend keys the provider is sandbox and the
// page labels it clearly. No key is hardcoded here — client_key only
// ever comes from the API response.

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useAuth } from "@/lib/auth";
import { useSlidingIndicator } from "@/components/SlidingIndicator";
import { formatCount, useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { formatIdr, humanizeKey } from "@/lib/apiShape";
import {
  claimCoinEvent,
  createCoinOrder,
  fetchCoinEvents,
  fetchCoinPackages,
  fetchMyCoinOrders,
  fetchReferral,
  fetchStreak,
  streakCheckIn,
  syncCoinOrderStatus,
  type CoinEvent,
  type CoinEventFacets,
  type CoinEventSort,
  type CoinEventStatusFilter,
  type CoinOrder,
  type CoinOrderCreated,
  type CoinPackage,
  type ReferralInfo,
  type StreakInfo,
} from "@/lib/coinsApi";
import {
  COIN_EVENTS_PAGE_SIZE,
  coinEventDisplayStatus,
  hasActiveCoinEventFilters,
  type CoinEventDisplayStatus,
} from "@/lib/coinEvents";
import { DailyCheckIn } from "@/components/DailyCheckIn";
import { PayoutPanel } from "@/components/PayoutPanel";
import { fetchMyPayouts } from "@/lib/payoutApi";
import {
  ErrorBox,
  StatusBadge,
  ghostButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";

type Tab = "buy" | "events" | "streak" | "referral" | "orders" | "payout";

const COIN_TABS: Tab[] = ["buy", "payout", "orders"];
const EVENT_TABS: Tab[] = ["events", "streak", "referral"];

/* Flat stroke icons per section (same style as the Studio panel). */
const SECTION_ICONS: Record<Tab, ReactNode> = {
  // Beli Koin: coin
  buy: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M15 9.2c-.6-.8-1.7-1.2-3-1.2-1.7 0-3 .9-3 2s1.2 1.8 3 2 3 .9 3 2-1.3 2-3 2c-1.3 0-2.4-.4-3-1.2" />
    </>
  ),
  // Event: gift
  events: (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M5 12v9h14v-9M12 8v13M12 8a3 3 0 1 1 3-3c0 2-3 3-3 3Zm0 0a3 3 0 1 0-3-3c0 2 3 3 3 3Z" />
    </>
  ),
  // Streak: calendar check
  streak: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18M9 16l2 2 4-4" />
    </>
  ),
  // Undang Teman: people
  referral: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.2a3.5 3.5 0 0 1 0 5.6M18.5 14.7c1.6.8 2.5 2.3 2.5 4.3" />
    </>
  ),
  // Riwayat Order: receipt
  orders: (
    <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21zM9 8h6M9 12h6" />
  ),
  // Penarikan: wallet with arrow out
  payout: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z" />
      <path d="M16.5 14.5h.01" />
    </>
  ),
};

interface SnapCallbacks {
  onSuccess?: () => void;
  onPending?: () => void;
  onError?: () => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    snap?: { pay: (token: string, callbacks: SnapCallbacks) => void };
  }
}

function formatDate(iso: string, lang: UiLanguage): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function coinStatusLabel(t: Dict, status: string): string {
  switch (status) {
    case "pending":
    case "unpaid":
    case "awaiting_payment":
      return t["cn.statusPending"];
    case "paid":
    case "success":
    case "settlement":
      return t["cn.statusPaid"];
    case "expired":
      return t["cn.statusExpired"];
    case "cancelled":
    case "canceled":
      return t["cn.statusCancelled"];
    case "failed":
    case "denied":
      return t["cn.statusFailed"];
    case "refunded":
    case "refund":
      return t["cn.statusRefunded"];
    case "invited":
    case "registered":
      return t["cn.statusInvited"];
    case "qualified":
      return t["cn.statusQualified"];
    case "rewarded":
      return t["cn.statusRewarded"];
    default:
      // Never render the raw status code to the reader.
      return t["cn.statusUnknown"];
  }
}

function statusTone(status: string): "green" | "ice" | "muted" | "navy" {
  if (status === "paid" || status === "rewarded" || status === "qualified")
    return "green";
  if (status === "pending" || status === "unpaid") return "ice";
  return "muted";
}

/**
 * Load Midtrans Snap.js for this order and open the payment popup.
 * Returns "unavailable" when the script cannot load, so the caller
 * can fall back to redirect_url. The client key comes from the API
 * response only.
 */
async function payWithSnap(
  order: CoinOrderCreated,
): Promise<"success" | "pending" | "closed" | "unavailable"> {
  const src =
    order.mode === "live"
      ? "https://app.midtrans.com/snap/snap.js"
      : "https://app.sandbox.midtrans.com/snap/snap.js";
  const loaded = await new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`,
    );
    if (existing && window.snap) {
      existing.dataset.clientKey = order.clientKey;
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.dataset.clientKey = order.clientKey;
    script.onload = () => resolve(Boolean(window.snap));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  if (!loaded || !window.snap) return "unavailable";
  return new Promise((resolve) => {
    window.snap?.pay(order.snapToken, {
      onSuccess: () => resolve("success"),
      onPending: () => resolve("pending"),
      onError: () => resolve("unavailable"),
      onClose: () => resolve("closed"),
    });
  });
}

function SectionSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-3 sm:grid-cols-2">
      <div className="aks-skeleton h-32" />
      <div className="aks-skeleton h-32" />
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="aks-empty mt-5"><p className="aks-empty-sub mt-0">{text}</p></div>
  );
}

export function CoinsClient({ variant = "coins" }: { variant?: "coins" | "events" }) {
  const isEvents = variant === "events";
  const TABS = isEvents ? EVENT_TABS : COIN_TABS;
  const basePath = isEvents ? "/acara" : "/coins";
  const { t, lang } = useI18n();
  const {
    user,
    loading: authLoading,
    balance,
    balanceSplit,
    setBalance,
    refreshBalance,
    markCheckedInToday,
  } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(isEvents ? "events" : "buy");
  const navButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Sliding pill/underline for the section tabs (2026-12-20).
  const slide = useSlidingIndicator(
    Math.max(0, TABS.indexOf(tab as (typeof TABS)[number])),
  );
  const selectSection = useCallback(
    (next: Tab) => {
      setTab(next);
      window.history.pushState(null, "", `${basePath}?section=${next}`);
    },
    [basePath],
  );
  // Initial section from the URL + back/forward support. ?tab= is
  // accepted too, in case an old link used it.
  useEffect(() => {
    const apply = () => {
      const params = new URLSearchParams(window.location.search);
      const next = params.get("section") ?? params.get("tab");
      if (next && (EVENT_TABS as string[]).includes(next) && !isEvents) {
        router.replace(`/acara?section=${next}`);
        return;
      }
      if (next && (COIN_TABS as string[]).includes(next) && isEvents) {
        router.replace(`/coins?section=${next}`);
        return;
      }
      if (next && (TABS as string[]).includes(next)) {
        setTab(next as Tab);
      }
    };
    apply();
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEvents]);
  function onNavKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = (index + delta + TABS.length) % TABS.length;
    navButtonRefs.current[next]?.focus();
    selectSection(TABS[next]);
  }

  const [packages, setPackages] = useState<CoinPackage[] | null>(null);
  // null = mode not known yet. The sandbox banner renders only
  // once the API has actually reported a sandbox/test mode, so a
  // live deployment never flashes "sandbox" while packages load.
  const [providerMode, setProviderMode] = useState<string | null>(null);
  const [packagesError, setPackagesError] = useState(false);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [buyError, setBuyError] = useState(false);
  const lastBuyRef = useRef<CoinPackage | null>(null);

  const [orders, setOrders] = useState<CoinOrder[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [withdrawable, setWithdrawable] = useState<number | null>(null);
  const [held, setHeld] = useState<{ holding: number; review: number; frozen: boolean; nextMatureAt: string; holdDays: number } | null>(null);
  useEffect(() => {
    if (!user || isEvents) return;
    let alive = true;
    fetchMyPayouts()
      .then((d) => { if (alive) { setWithdrawable(d.summary.availableCoins); setHeld({ holding: d.summary.holdingCoins, review: d.summary.pendingReviewCoins, frozen: d.summary.earnedFrozen, nextMatureAt: d.summary.nextMatureAt, holdDays: d.summary.settings.holdDays }); } })
      .catch(() => { if (alive) setWithdrawable(null); });
    return () => { alive = false; };
  }, [user, isEvents]);

  // Events load separately from loadAll, one server-filtered page
  // at a time (category/genre/status/sort/search + offset), so a
  // long admin-created event list never ships whole to the phone.
  const [events, setEvents] = useState<CoinEvent[] | null>(null);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [eventFacets, setEventFacets] = useState<CoinEventFacets>({
    categories: [],
    genres: [],
  });
  const [eventsError, setEventsError] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [loadingMoreEvents, setLoadingMoreEvents] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [eventQuery, setEventQuery] = useState("");
  const [eventSearch, setEventSearch] = useState("");
  const [eventCategory, setEventCategory] = useState("");
  const [eventGenre, setEventGenre] = useState("");
  const [eventStatus, setEventStatus] =
    useState<CoinEventStatusFilter>("all");
  const [eventSort, setEventSort] = useState<CoinEventSort>("recommended");
  const [eventView, setEventView] = useState<"grid" | "list">("grid");
  const [claimNotice, setClaimNotice] = useState<string | null>(null);
  const eventsRequestRef = useRef(0);

  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [streakError, setStreakError] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [streakNotice, setStreakNotice] = useState<string | null>(null);

  const [referral, setReferral] = useState<ReferralInfo | null>(null);
  const [referralError, setReferralError] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await fetchMyCoinOrders());
      setOrdersError(false);
    } catch {
      setOrdersError(true);
    }
  }, []);

  // Pull Midtrans status for pending orders through the backend
  // (webhook cannot reach localhost, so this is how coins land in
  // local dev). Best-effort: failures leave the order pending and
  // the manual button can retry.
  const syncPendingOrders = useCallback(
    async (list: CoinOrder[]) => {
      const pending = list
        .filter(
          (o) =>
            o.provider === "midtrans" &&
            (o.status === "pending" || o.status === "unpaid"),
        )
        .slice(0, 5);
      if (pending.length === 0) return;
      let changed = false;
      for (const order of pending) {
        try {
          const result = await syncCoinOrderStatus(order.id);
          if (result.status !== order.status) changed = true;
          if (result.granted) setBalance(result.balance);
        } catch {
          // Keep pending; manual check can retry.
        }
      }
      if (changed) {
        setOrders(await fetchMyCoinOrders().catch(() => list));
        void refreshBalance();
      }
    },
    [refreshBalance, setBalance],
  );

  async function onCheckStatus(order: CoinOrder) {
    setSyncingId(order.id);
    setSyncNotice(null);
    try {
      const result = await syncCoinOrderStatus(order.id);
      if (result.granted || result.status === "paid") {
        setBalance(result.balance);
        void refreshBalance();
      } else if (result.status === "pending" || result.status === "unpaid") {
        setSyncNotice(t["cn.statusStillPending"]);
      }
      setOrders((prev) =>
        (prev ?? []).map((o) =>
          o.id === order.id ? { ...o, status: result.status } : o,
        ),
      );
    } catch {
      setSyncNotice(t["cn.loadError"]);
    } finally {
      setSyncingId(null);
    }
  }

  const loadAll = useCallback(async () => {
    // Coin events are NOT loaded here: the Acara tab fetches its
    // own filtered page (loadEvents below), and the Koin tabs do
    // not need events at all.
    const results = await Promise.allSettled([
      fetchCoinPackages(),
      fetchMyCoinOrders(),
      // Streak/referral feed only the retired events variant; the
      // coins page must not fire those requests on every load.
      isEvents ? fetchStreak() : Promise.reject(new Error("unused")),
      isEvents ? fetchReferral() : Promise.reject(new Error("unused")),
    ]);
    const [pkgs, ords, strk, ref] = results;
    if (pkgs.status === "fulfilled") {
      setPackages(pkgs.value.packages);
      setProviderMode(
        pkgs.value.mode ||
          (pkgs.value.provider === "sandbox" ? "sandbox" : null),
      );
      setPackagesError(false);
    } else setPackagesError(true);
    if (ords.status === "fulfilled") {
      setOrders(ords.value);
      setOrdersError(false);
      void syncPendingOrders(ords.value);
    } else setOrdersError(true);
    if (strk.status === "fulfilled") {
      setStreak(strk.value);
      setStreakError(false);
    } else if (isEvents) setStreakError(true);
    if (ref.status === "fulfilled") {
      setReferral(ref.value);
      setReferralError(false);
    } else if (isEvents) setReferralError(true);
  }, [syncPendingOrders, isEvents]);

  useEffect(() => {
    if (user) void loadAll();
  }, [user, loadAll]);

  // Search hits the server, debounced so typing does not fire a
  // request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(
      () => setEventSearch(eventQuery.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [eventQuery]);

  const loadEvents = useCallback(
    async (offset: number, append: boolean) => {
      const requestId = ++eventsRequestRef.current;
      if (append) setLoadingMoreEvents(true);
      else setEventsLoading(true);
      try {
        const page = await fetchCoinEvents({
          q: eventSearch,
          category: eventCategory,
          genre: eventGenre,
          status: eventStatus,
          sort: eventSort,
          limit: COIN_EVENTS_PAGE_SIZE,
          offset,
        });
        // A slower earlier request must not overwrite a newer
        // filter's page.
        if (requestId !== eventsRequestRef.current) return;
        setEvents((prev) =>
          append
            ? [
                ...(prev ?? []),
                ...page.events.filter(
                  (event) => !(prev ?? []).some((row) => row.id === event.id),
                ),
              ]
            : page.events,
        );
        setEventsTotal(page.total);
        // Facets merge (never shrink): if the backend scopes facet
        // counts to the current filter, options the reader already
        // saw stay selectable instead of vanishing mid-filter.
        setEventFacets((prev) => {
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
        setEventsError(false);
      } catch {
        if (requestId !== eventsRequestRef.current) return;
        // Keep the current filter (and any loaded rows); retry
        // re-runs the same query.
        setEventsError(true);
      } finally {
        if (requestId === eventsRequestRef.current) {
          setEventsLoading(false);
          setLoadingMoreEvents(false);
        }
      }
    },
    [eventSearch, eventCategory, eventGenre, eventStatus, eventSort],
  );

  // Any filter/sort/search change reloads from offset 0; only the
  // Acara variant has an events tab to feed.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (userId && isEvents) void loadEvents(0, false);
  }, [userId, isEvents, loadEvents]);

  function resetEventFilters() {
    setEventQuery("");
    setEventSearch("");
    setEventCategory("");
    setEventGenre("");
    setEventStatus("all");
    setEventSort("recommended");
  }

  async function onBuy(pkg: CoinPackage) {
    lastBuyRef.current = pkg;
    setBuyingId(pkg.id);
    setBuyError(false);
    try {
      const order = await createCoinOrder(pkg.id);
      if (order.mode) setProviderMode(order.mode);
      else if (order.provider === "sandbox") setProviderMode("sandbox");
      // Midtrans Snap popup when the API gives us token + client key.
      if (order.snapToken && order.clientKey) {
        const result = await payWithSnap(order);
        if (result === "success" || result === "pending") {
          await Promise.all([loadOrders(), refreshBalance()]);
          selectSection("orders");
          return;
        }
        if (result === "closed") {
          await loadOrders();
          selectSection("orders");
          return;
        }
        // "unavailable": fall through to redirect_url below.
      }
      if (order.redirectUrl) {
        window.location.href = order.redirectUrl;
        return;
      }
      if (order.instructions && order.orderId) {
        try {
          window.sessionStorage.setItem(
            `novelovia:coin-order-instructions:${order.orderId}`,
            order.instructions,
          );
        } catch {
          // Storage unavailable — checkout page still works without it.
        }
      }
      if (order.checkoutUrl.startsWith("/")) {
        router.push(order.checkoutUrl);
      } else if (order.checkoutUrl) {
        window.location.href = order.checkoutUrl;
      } else if (order.orderId) {
        router.push(`/coins/checkout/${encodeURIComponent(order.orderId)}`);
      } else {
        setBuyError(true);
      }
    } catch {
      setBuyError(true);
    } finally {
      setBuyingId(null);
    }
  }

  async function onClaim(event: CoinEvent) {
    setClaimingId(event.id);
    setClaimNotice(null);
    try {
      const result = await claimCoinEvent(event.id);
      setBalance(result.balance);
      setClaimNotice(
        t["cn.claimSuccess"].replace(
          "{coins}",
          formatCount(result.rewardCoins, lang),
        ),
      );
      setEvents((prev) =>
        (prev ?? []).map((e) =>
          e.id === event.id ? { ...e, claimed: true, claimable: false } : e,
        ),
      );
    } catch {
      setEventsError(true);
    } finally {
      setClaimingId(null);
    }
  }

  async function onStreakCheckIn() {
    setCheckingIn(true);
    setStreakNotice(null);
    try {
      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta";
      const result = await streakCheckIn(timezone);
      markCheckedInToday();
      setBalance(result.balance);
      if (result.alreadyCheckedIn || result.amount <= 0) {
        // Nothing new granted today — never a "+0 koin" success.
        setStreakNotice(t["cn.streakTodayDone"]);
      } else {
        const base = t["cn.streakSuccess"]
          .replace("{coins}", formatCount(result.amount, lang))
          .replace("{streak}", formatCount(result.streak, lang));
        setStreakNotice(
          result.bonusCoins > 0
            ? `${base} ${t["cn.streakBonus"].replace("{coins}", formatCount(result.bonusCoins, lang))}`
            : base,
        );
      }
      setStreak(await fetchStreak().catch(() => streak));
    } catch {
      setStreakError(true);
    } finally {
      setCheckingIn(false);
    }
  }

  // Daily check-in (Beli Koin / Event cards) and the streak share
  // one backend core: after a claim, resync the streak calendar so
  // the Streak section already shows today as done.
  const refreshStreak = useCallback(async () => {
    try {
      setStreak(await fetchStreak());
      setStreakError(false);
    } catch {
      // Keep the previous streak view; the claim itself succeeded.
    }
  }, []);

  async function onCopy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied(null), 2500);
  }

  if (authLoading) {
    return (
      <div className="py-10" aria-busy="true">
        {!isEvents && <p className="aks-kicker">{t.navCoins}</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="aks-skeleton h-36" />
          <div className="aks-skeleton h-36" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="aks-empty mx-auto my-16 max-w-md text-center">
        <p className="aks-section-title">{t["cn.loginRequired"]}</p>
        <p className="aks-empty-sub mx-auto">
          {t["cn.loginRequiredBody"]}
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(basePath)}`}
          className={`mt-5 inline-block ${primaryButtonClass}`}
        >
          {t.login}
        </Link>
        <p className="aks-meta mt-5">
          {`${t.noAccount} `}
          <Link
            href={`/register?next=${encodeURIComponent(basePath)}`}
            className="aks-link"
          >
            {t.register}
          </Link>
        </p>
      </div>
    );
  }

  const allTabs: { key: Tab; label: string }[] = [
    { key: "buy", label: t["cn.tabBuy"] },
    { key: "events", label: t["cn.tabEvents"] },
    { key: "streak", label: t["cn.tabStreak"] },
    { key: "referral", label: t["cn.tabReferral"] },
    { key: "orders", label: t["cn.tabOrders"] },
    { key: "payout", label: t["cn.tabPayout"] },
  ];
  const tabs = TABS.map((key) => allTabs.find((row) => row.key === key)!);

  // Server already filtered/sorted/paged; the client only derives
  // each card's honest status badge and the toolbar bookkeeping.
  const eventFiltersActive = hasActiveCoinEventFilters({
    q: eventSearch,
    category: eventCategory,
    genre: eventGenre,
    status: eventStatus,
    sort: eventSort,
  });
  const firstClaimableIndex = (events ?? []).findIndex(
    (event) => coinEventDisplayStatus(event) === "claimable",
  );
  const eventStatusBadge = (
    state: CoinEventDisplayStatus,
  ): { label: string; tone: "green" | "ice" | "navy" | "muted" } => {
    switch (state) {
      case "claimable":
        return { label: t["cn.eventStatusClaimable"], tone: "green" };
      case "upcoming":
        return { label: t["ev.statusUpcoming"], tone: "navy" };
      case "claimed":
        return { label: t["cn.claimed"], tone: "muted" };
      case "done":
        return { label: t["cn.eventStatusDone"], tone: "muted" };
      default:
        return { label: t["cn.eventStatusOngoing"], tone: "ice" };
    }
  };

  const referralLink = referral
    ? referral.linkPath.startsWith("http")
      ? referral.linkPath
      : `${typeof window !== "undefined" ? window.location.origin : ""}${
          referral.linkPath || `/register?ref=${encodeURIComponent(referral.code)}`
        }`
    : "";

  return (
    <div className="pb-16">
      <div className="mt-10">
        {!isEvents && <p className="aks-kicker">{t.navCoins}</p>}
        <h1 className="aks-page-title mt-1">
          {isEvents ? t["ev.title"] : t["cn.title"]}
        </h1>
        {isEvents && <p className="aks-page-sub">{t["ev.subtitle"]}</p>}
      </div>

      {isEvents ? (
        <p className="aks-meta mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          <span>
            {`${t["cn.balance"]}: `}
            <strong className="tabular-nums text-ice-deep dark:text-ice-bright">
              {balance === null
                ? "…"
                : `${formatCount(balance, lang)} ${t.coins}`}
            </strong>
          </span>
          {streak && (
            <span>
              {`${t["cn.streakCurrent"]}: `}
              <strong className="tabular-nums text-ink dark:text-white">
                {t["cn.streakDays"].replace(
                  "{count}",
                  formatCount(streak.currentStreak, lang),
                )}
              </strong>
            </span>
          )}
        </p>
      ) : (
      <div className="relative mt-6 overflow-hidden rounded-[20px] bg-navy p-5 text-white shadow-card sm:p-6">
        <span aria-hidden="true" className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-ice/40 blur-2xl" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-14 left-16 h-32 w-32 rounded-full bg-ice-bright/25 blur-2xl" />
        <div className="relative">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ice-bright">
            {t["cn.balance"]}
          </p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-[-0.01em]">
            {balance === null ? (
              <span aria-hidden="true" className="aks-skeleton inline-block h-9 w-24" />
            ) : (
              <>
                {`${formatCount(balance, lang)} `}
                <span className="text-base font-semibold text-ice-soft">{t.coins}</span>
              </>
            )}
          </p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ice-soft tabular-nums">
            {balanceSplit && (
              <>
                <span>{`${t["cn.balancePaid"]} `}<strong className="text-white">{formatCount(balanceSplit.paid, lang)}</strong></span>
                <span>{`${t["cn.balanceFree"]} `}<strong className="text-white">{formatCount(balanceSplit.free, lang)}</strong></span>
              </>
            )}
            {withdrawable !== null && (
              <span>{`${t["payout.available"]} `}<strong className="text-white">{formatCount(withdrawable, lang)}</strong></span>
            )}
          </p>
          {held && (held.holding > 0 || held.review > 0 || held.frozen) && (
            <p
              className="mt-2 text-[13px] leading-5 text-ice-soft tabular-nums"
              title={held.holding > 0 ? t["payout.holdingHint"].replace("{days}", String(held.holdDays)) : undefined}
            >
              <strong className="text-white">{`${t["cn.heldCoins"]} ${formatCount(held.holding + held.review, lang)}`}</strong>
              {held.holding > 0 && held.nextMatureAt && ` · ${t["payout.nextMature"].replace("{date}", formatDate(held.nextMatureAt, lang))}`}
              {held.review > 0 && ` · ${t["payout.heldReviewShort"]} ${formatCount(held.review, lang)}`}
              {held.frozen && ` · ${t["payout.heldFrozenShort"]}`}
            </p>
          )}
        </div>
      </div>

      )}

      {!isEvents && (providerMode === "sandbox" || providerMode === "test") && (
        <p
          role="note"
          className="mt-5 border-l-2 border-ice px-3.5 py-1 text-sm text-ink/70 dark:text-white/70"
        >
          {t["cn.sandboxBanner"]}
        </p>
      )}

      {/* Sticky section tabs: one row, scrollable on phones,
          pinned under the top bar. No second drawer. */}
      <div className={isEvents ? "sticky top-[72px] z-30 -mx-4 mt-5 lg:top-[76px] border-b border-ink/10 bg-white px-4 dark:border-white/10 dark:bg-graphite sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" : "mt-5"}>
        <nav
          ref={slide.containerRef}
          aria-label={t["cn.panelLabel"]}
          role="tablist"
          className={isEvents ? "aks-no-scrollbar relative -mb-px flex gap-1 overflow-x-auto" : "relative flex gap-1 rounded-full border border-ink/10 bg-white p-1 shadow-card dark:border-white/10 dark:bg-graphite-surface sm:w-fit"}
        >
          {isEvents ? (
            <span
              aria-hidden="true"
              className="aks-slide-indicator pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-ice-calm dark:bg-ice"
              style={
                slide.box
                  ? {
                      transform: `translateX(${slide.box.x}px)`,
                      width: slide.box.w,
                      opacity: 1,
                      transition: slide.ready ? undefined : "none",
                    }
                  : { opacity: 0, transition: "none" }
              }
            />
          ) : (
            <span
              aria-hidden="true"
              className="aks-slide-indicator pointer-events-none absolute left-0 top-0 rounded-full bg-ice-calm"
              style={slide.indicatorStyle}
            />
          )}
          {tabs.map(({ key, label }, index) => {
            const isActive = tab === key;
            return (
              <button
                key={key}
                ref={(el) => {
                  navButtonRefs.current[index] = el;
                  slide.itemRef(index)(el);
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => selectSection(key)}
                onKeyDown={(event) => onNavKeyDown(event, index)}
                className={isEvents ? `relative z-10 flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice min-[480px]:gap-2 min-[480px]:px-3.5 min-[480px]:text-[15px] ${
                  isActive
                    ? "border-transparent font-semibold text-ice-deep dark:text-ice-bright"
                    : "border-transparent font-semibold text-ink/65 hover:text-ice-deep dark:text-white/65 dark:hover:text-ice-bright"
                }` : `relative z-10 flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice min-[480px]:gap-2 min-[480px]:px-5 min-[480px]:text-sm sm:flex-none ${
                  isActive
                    ? "font-bold text-white"
                    : "font-semibold text-ink/65 hover:text-ice-deep dark:text-white/65 dark:hover:text-ice-bright"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`hidden h-5 w-5 shrink-0 place-items-center min-[480px]:grid ${
                    isActive ? (isEvents ? "text-ice-deep dark:text-ice-bright" : "text-white") : "text-ink/45 dark:text-white/45"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-[18px] w-[18px]"
                  >
                    {SECTION_ICONS[key]}
                  </svg>
                </span>
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      <div key={tab} className="aks-panel-in mt-6">

        {tab === "buy" && (
          <section aria-label={t["cn.packagesTitle"]}>
            <h2 className="aks-section-title">{t["cn.packagesTitle"]}</h2>
            {buyError && (
              <ErrorBox
                message={t["cn.buyError"]}
                onRetry={() => {
                  setBuyError(false);
                  if (lastBuyRef.current) void onBuy(lastBuyRef.current);
                }}
              />
            )}
            {packagesError ? (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => void loadAll()} />
            ) : packages === null ? (
              <div className="mt-5">
                <SectionSkeleton />
              </div>
            ) : packages.length === 0 ? (
              <EmptyNote text={t["cn.packagesEmpty"]} />
            ) : (
              <>
              {/* Audit #6: one filled-blue action per screen. The
                  check-in card above owns it until today is checked
                  in; then the best-value package takes it. Every
                  other package is secondary (best value keeps its
                  badge + ice border so it still stands out). */}
              <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {packages.map((pkg) => {
                  const perCoin = (p: CoinPackage) =>
                    p.priceIdr / Math.max(1, p.coins + p.bonusCoins);
                  const bestValue =
                    packages.length > 1 &&
                    perCoin(pkg) === Math.min(...packages.map(perCoin));
                  return (
                  <li
                    key={pkg.id}
                    className={`flex flex-col rounded-2xl border bg-white p-4 shadow-card dark:bg-graphite-surface ${
                      bestValue
                        ? "border-2 border-ice-calm dark:border-ice"
                        : "border-ink/10 dark:border-white/10"
                    }`}
                  >
                    {bestValue && (
                      <span className="mb-2 w-fit rounded-full bg-ice-calm px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                        {t["cn.bestValue"]}
                      </span>
                    )}
                    <p className="aks-stat-num sm:text-[28px]">
                      {`${formatCount(pkg.coins, lang)} `}
                      <span className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.coins}
                      </span>
                    </p>
                    {pkg.bonusCoins > 0 && (
                      <p className="mt-1 text-sm font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
                        {t["cn.bonus"].replace(
                          "{coins}",
                          formatCount(pkg.bonusCoins, lang),
                        )}
                      </p>
                    )}
                    <p className="mt-2 text-base font-semibold tabular-nums text-ink dark:text-white sm:text-lg">
                      {formatIdr(pkg.priceIdr, lang)}
                    </p>
                    <div className="mt-auto pt-3">
                      <button
                        type="button"
                        disabled={buyingId !== null}
                        onClick={() => void onBuy(pkg)}
                        className={`${
                          bestValue
                            ? primaryButtonClass
                            : secondaryButtonClass
                        } w-full !rounded-full`}
                      >
                        {buyingId === pkg.id ? t.submitting : t["cn.buy"]}
                      </button>
                    </div>
                  </li>
                  );
                })}
              </ul>
              </>
            )}
          </section>
        )}

        {tab === "events" && (
          <section aria-label={t["cn.eventsTitle"]}>
            <DailyCheckIn onCheckedIn={() => void refreshStreak()} />
            {claimNotice && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success dark:border-success-bright/30 dark:bg-success/10 dark:text-success-bright"
              >
                {claimNotice}
              </p>
            )}

            {/* Toolbar: search + category/genre facets + status +
                sort, all server-side. One tidy block however many
                events (per-genre contests included) the admin adds. */}
            <div className="mt-5">
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <label className={labelClass} htmlFor="event-search">
                    {t["cn.eventSearchPlaceholder"]}
                  </label>
                  <input
                    id="event-search"
                    type="search"
                    className={inputClass}
                    value={eventQuery}
                    placeholder={t["cn.eventSearchPlaceholder"]}
                    onChange={(e) => setEventQuery(e.target.value)}
                  />
                </div>
                <div
                  role="group"
                  aria-label={`${t["ev.viewGrid"]} / ${t["ev.viewList"]}`}
                  className="flex shrink-0 overflow-hidden rounded-lg border border-ink/15 dark:border-white/15"
                >
                  {(
                    [
                      ["grid", t["ev.viewGrid"]],
                      ["list", t["ev.viewList"]],
                    ] as const
                  ).map(([view, label]) => (
                    <button
                      key={view}
                      type="button"
                      aria-label={label}
                      aria-pressed={eventView === view}
                      title={label}
                      onClick={() => setEventView(view)}
                      className={`grid h-10 w-10 place-items-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ice ${
                        eventView === view
                          ? "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-ice-bright"
                          : "text-ink/55 hover:text-ice-deep dark:text-white/55 dark:hover:text-ice-bright"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-[18px] w-[18px]"
                        aria-hidden="true"
                      >
                        {view === "grid" ? (
                          <>
                            <rect x="3" y="3" width="7" height="7" rx="1" />
                            <rect x="14" y="3" width="7" height="7" rx="1" />
                            <rect x="3" y="14" width="7" height="7" rx="1" />
                            <rect x="14" y="14" width="7" height="7" rx="1" />
                          </>
                        ) : (
                          <>
                            <path d="M8 6h13M8 12h13M8 18h13" />
                            <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
                          </>
                        )}
                      </svg>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
                <div className="min-w-0 sm:min-w-[160px] sm:flex-1">
                  <label className={labelClass} htmlFor="event-category">
                    {t["ev.filterCategory"]}
                  </label>
                  <select
                    id="event-category"
                    className={inputClass}
                    value={eventCategory}
                    disabled={eventFacets.categories.length === 0}
                    onChange={(e) => setEventCategory(e.target.value)}
                  >
                    <option value="">{t["ev.categoryAll"]}</option>
                    {eventFacets.categories.map((facet) => (
                      <option key={facet.value} value={facet.value}>
                        {`${humanizeKey(facet.value, lang)} (${formatCount(facet.count, lang)})`}
                      </option>
                    ))}
                  </select>
                </div>
                {(eventFacets.genres.length > 0 || eventGenre) && (
                  <div className="min-w-0 sm:min-w-[160px] sm:flex-1">
                    <label className={labelClass} htmlFor="event-genre">
                      {t["ev.filterGenre"]}
                    </label>
                    <select
                      id="event-genre"
                      className={inputClass}
                      value={eventGenre}
                      onChange={(e) => setEventGenre(e.target.value)}
                    >
                      <option value="">{t["ev.genreAll"]}</option>
                      {eventFacets.genres.map((facet) => (
                        <option key={facet.value} value={facet.value}>
                          {`${humanizeKey(facet.value, lang)} (${formatCount(facet.count, lang)})`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="min-w-0 sm:min-w-[160px] sm:flex-1">
                  <label className={labelClass} htmlFor="event-status">
                    {t["cn.eventFilterStatus"]}
                  </label>
                  <select
                    id="event-status"
                    className={inputClass}
                    value={eventStatus}
                    onChange={(e) =>
                      setEventStatus(e.target.value as CoinEventStatusFilter)
                    }
                  >
                    <option value="all">{t["cn.eventStatusAll"]}</option>
                    <option value="ongoing">
                      {t["cn.eventStatusOngoing"]}
                    </option>
                    <option value="upcoming">{t["ev.statusUpcoming"]}</option>
                    <option value="claimable">
                      {t["cn.eventStatusClaimable"]}
                    </option>
                    <option value="done">{t["cn.eventStatusDone"]}</option>
                  </select>
                </div>
                <div className="min-w-0 sm:min-w-[160px] sm:flex-1">
                  <label className={labelClass} htmlFor="event-sort">
                    {t["ev.filterSort"]}
                  </label>
                  <select
                    id="event-sort"
                    className={inputClass}
                    value={eventSort}
                    onChange={(e) =>
                      setEventSort(e.target.value as CoinEventSort)
                    }
                  >
                    <option value="recommended">
                      {t["ev.sortRecommended"]}
                    </option>
                    <option value="ending">{t["ev.sortEnding"]}</option>
                    <option value="starting">{t["ev.sortStarting"]}</option>
                    <option value="newest">{t["ev.sortNewest"]}</option>
                    <option value="reward">{t["ev.sortReward"]}</option>
                  </select>
                </div>
              </div>
              {events !== null && !eventsError && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p
                    aria-live="polite"
                    className="aks-meta font-semibold tabular-nums"
                  >
                    {t["ev.showingCount"]
                      .replace("{shown}", formatCount(events.length, lang))
                      .replace("{total}", formatCount(eventsTotal, lang))}
                  </p>
                  {eventFiltersActive && (
                    <button
                      type="button"
                      onClick={resetEventFilters}
                      className={`${ghostButtonClass} aks-btn-sm`}
                    >
                      {t["ev.resetFilters"]}
                    </button>
                  )}
                </div>
              )}
            </div>

            {eventsError && events === null ? (
              <ErrorBox
                message={t["cn.loadError"]}
                onRetry={() => void loadEvents(0, false)}
              />
            ) : events === null ? (
              <div className="mt-5" aria-busy="true">
                <SectionSkeleton />
              </div>
            ) : (
              <>
                {eventsError && (
                  <ErrorBox
                    message={t["cn.loadError"]}
                    onRetry={() => void loadEvents(0, false)}
                  />
                )}
                {events.length === 0 ? (
                  eventFiltersActive ? (
                    <div className="aks-empty mt-5">
                      <p className="aks-empty-sub mt-0">
                        {t["cn.eventsNoMatch"]}
                      </p>
                      <button
                        type="button"
                        onClick={resetEventFilters}
                        className={`${secondaryButtonClass} mt-4`}
                      >
                        {t["ev.resetFilters"]}
                      </button>
                    </div>
                  ) : (
                    <EmptyNote text={t["ev.eventsNoneYet"]} />
                  )
                ) : (
                  <ul
                    aria-busy={eventsLoading}
                    className={`mt-4 grid gap-3 ${
                      eventView === "grid"
                        ? "sm:grid-cols-2 lg:grid-cols-3"
                        : "grid-cols-1"
                    } ${eventsLoading ? "opacity-60" : ""}`}
                  >
                    {events.map((event, eventIndex) => {
                      const title =
                        lang === "id" ? event.titleId : event.titleEn;
                      const description =
                        lang === "id"
                          ? event.descriptionId
                          : event.descriptionEn;
                      const percent =
                        event.target > 0
                          ? Math.min(
                              100,
                              (event.progress / event.target) * 100,
                            )
                          : 0;
                      const state = coinEventDisplayStatus(event);
                      const badge = eventStatusBadge(state);
                      const claimLabel =
                        claimingId === event.id
                          ? t.submitting
                          : state === "claimed"
                            ? t["cn.claimed"]
                            : state === "claimable"
                              ? t["cn.claim"]
                              : state === "upcoming"
                                ? t["ev.claimUpcoming"]
                                : state === "done"
                                  ? t["ev.claimEnded"]
                                  : t["cn.notClaimable"];
                      return (
                        <li
                          key={event.id}
                          className={`aks-card aks-card-pad flex h-full flex-col ${
                            eventView === "list"
                              ? "sm:flex-row sm:items-center sm:gap-5"
                              : ""
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-1.5">
                              {event.category && (
                                <StatusBadge
                                  label={humanizeKey(event.category, lang)}
                                  tone="ice"
                                />
                              )}
                              {event.genre && (
                                <StatusBadge
                                  label={humanizeKey(event.genre, lang)}
                                  tone="navy"
                                />
                              )}
                              <span className="ml-auto">
                                <StatusBadge
                                  label={badge.label}
                                  tone={badge.tone}
                                />
                              </span>
                            </p>
                            <h3 className="aks-h3 mt-2.5">{title}</h3>
                            {description && (
                              <p
                                className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink/70 dark:text-white/70"
                                title={description}
                              >
                                {description}
                              </p>
                            )}
                            <p className="mt-2 text-sm font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
                              {t["cn.eventReward"].replace(
                                "{coins}",
                                formatCount(event.rewardCoins, lang),
                              )}
                            </p>
                            {event.target > 0 && (
                              <>
                                <div
                                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                                  role="progressbar"
                                  aria-valuenow={Math.round(percent)}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-label={title}
                                >
                                  <div
                                    className="h-full rounded-full bg-ice-calm"
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>
                                <p className="aks-meta mt-1 tabular-nums">
                                  {t["cn.eventProgress"]
                                    .replace(
                                      "{progress}",
                                      formatCount(event.progress, lang),
                                    )
                                    .replace(
                                      "{target}",
                                      formatCount(event.target, lang),
                                    )}
                                </p>
                              </>
                            )}
                            {(event.startsAt || event.endsAt) && (
                              <p className="aks-meta mt-1.5">
                                {[
                                  event.startsAt
                                    ? t["ev.eventStarts"].replace(
                                        "{date}",
                                        formatDate(event.startsAt, lang),
                                      )
                                    : "",
                                  event.endsAt
                                    ? t["cn.eventEnds"].replace(
                                        "{date}",
                                        formatDate(event.endsAt, lang),
                                      )
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                          {/* One primary per screen (audit #6): the
                              first claimable event, and only once the
                              check-in card above is done. Other
                              claimable events are secondary; upcoming /
                              ended / not-yet-target recede to ghost and
                              stay honestly disabled. */}
                          <button
                            type="button"
                            disabled={
                              state !== "claimable" || claimingId !== null
                            }
                            onClick={() => void onClaim(event)}
                            className={`${
                              state === "claimable" &&
                              streak?.todayCheckedIn &&
                              firstClaimableIndex === eventIndex
                                ? primaryButtonClass
                                : state === "claimable"
                                  ? secondaryButtonClass
                                  : ghostButtonClass
                            } mt-4 shrink-0 self-start sm:mt-4 ${
                              eventView === "list" ? "sm:mt-0" : ""
                            }`}
                          >
                            {claimLabel}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {events.length > 0 && events.length < eventsTotal && (
                  <div className="mt-5 text-center">
                    <button
                      type="button"
                      disabled={loadingMoreEvents || eventsLoading}
                      onClick={() => void loadEvents(events.length, true)}
                      className={secondaryButtonClass}
                    >
                      {loadingMoreEvents
                        ? t["ev.loadingMore"]
                        : t["ev.loadMore"]}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {tab === "streak" && (
          <section aria-label={t["cn.streakTitle"]}>
            <h2 className="aks-section-title">{t["cn.streakTitle"]}</h2>
            {streakNotice && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success dark:border-success-bright/30 dark:bg-success/10 dark:text-success-bright"
              >
                {streakNotice}
              </p>
            )}
            {streakError ? (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => void loadAll()} />
            ) : streak === null ? (
              <div className="mt-5">
                <SectionSkeleton />
              </div>
            ) : (
              <div className="mt-5">
                <dl className="flex flex-wrap gap-x-10 gap-y-3 border-y border-ink/10 py-4 dark:border-white/10">
                  <div>
                    <dt className="aks-stat-label">
                      {t["cn.streakCurrent"]}
                    </dt>
                    <dd className="aks-stat-num mt-0.5 text-ice-deep dark:text-ice-bright">
                      {t["cn.streakDays"].replace(
                        "{count}",
                        formatCount(streak.currentStreak, lang),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="aks-stat-label">
                      {t["cn.streakLongest"]}
                    </dt>
                    <dd className="aks-stat-num mt-0.5">
                      {t["cn.streakDays"].replace(
                        "{count}",
                        formatCount(streak.longestStreak, lang),
                      )}
                    </dd>
                  </div>
                  {streak.nextBonus && (
                    <div>
                      <dt className="aks-stat-label">
                        {t["cn.streakNextBonus"]
                          .replace("{coins}", formatCount(streak.nextBonus.coins, lang))
                          .replace("{day}", formatCount(streak.nextBonus.atDay, lang))}
                      </dt>
                    </div>
                  )}
                </dl>
                {streak.calendar.length > 0 && (
                  <ul className="mt-5 flex flex-wrap gap-1.5" aria-label={t["cn.streakTitle"]}>
                    {streak.calendar.map((day) => (
                      <li
                        key={day.date}
                        title={(day.checked
                          ? t["cn.calendarChecked"]
                          : t["cn.calendarMissed"]
                        ).replace("{date}", formatDate(day.date, lang))}
                        aria-label={(day.checked
                          ? t["cn.calendarChecked"]
                          : t["cn.calendarMissed"]
                        ).replace("{date}", formatDate(day.date, lang))}
                        className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm font-semibold ${
                          day.checked
                            ? "bg-ice-calm text-white"
                            : "bg-ice-soft/60 text-ink/45 dark:bg-white/[0.06] dark:text-white/40"
                        }`}
                      >
                        {day.date.slice(8, 10).replace(/^0/, "") || "·"}
                      </li>
                    ))}
                  </ul>
                )}
                {streak.timezone && (
                  <p className="aks-meta mt-3 font-semibold">
                    {t["cn.streakTimezone"].replace("{timezone}", streak.timezone)}
                  </p>
                )}
                <button
                  type="button"
                  disabled={checkingIn || streak.todayCheckedIn}
                  onClick={() => void onStreakCheckIn()}
                  className={`${primaryButtonClass} mt-5`}
                >
                  {checkingIn
                    ? t.submitting
                    : streak.todayCheckedIn
                      ? t["cn.streakTodayDone"]
                      : t["cn.streakCheckIn"]}
                </button>
              </div>
            )}
          </section>
        )}

        {tab === "referral" && (
          <section aria-label={t["cn.referralTitle"]}>
            <h2 className="aks-section-title">{t["cn.referralTitle"]}</h2>
            <p className="aks-page-sub">
              {t["cn.referralHint"]}
            </p>
            {referralError ? (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => void loadAll()} />
            ) : referral === null ? (
              <div className="mt-5">
                <SectionSkeleton />
              </div>
            ) : (
              <div className="mt-5">
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="aks-label">{t["cn.referralCode"]}</p>
                    <div className="mt-1.5 flex gap-2">
                      <code className="flex min-h-[40px] min-w-0 flex-1 items-center truncate rounded-lg border border-ink/15 bg-ice-soft/50 px-3.5 text-lg font-semibold tracking-[0.08em] text-ice-deep dark:border-white/15 dark:bg-white/[0.06] dark:text-ice-bright">
                        {referral.code || "—"}
                      </code>
                      <button
                        type="button"
                        disabled={!referral.code}
                        onClick={() => void onCopy(referral.code, "code")}
                        className={`${ghostButtonClass} shrink-0`}
                      >
                        {copied === "code" ? t["cn.copied"] : t["cn.copy"]}
                      </button>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="aks-label">{t["cn.referralLink"]}</p>
                    <div className="mt-1.5 flex gap-2">
                      <code className="flex min-h-[40px] min-w-0 flex-1 items-center truncate rounded-lg border border-ink/15 bg-ice-soft/50 px-3.5 text-sm font-semibold text-ice-deep dark:border-white/15 dark:bg-white/[0.06] dark:text-ice-bright">
                        {referralLink}
                      </code>
                      <button
                        type="button"
                        disabled={!referralLink}
                        onClick={() => void onCopy(referralLink, "link")}
                        className={`${secondaryButtonClass} shrink-0`}
                      >
                        {copied === "link" ? t["cn.copied"] : t["cn.copy"]}
                      </button>
                    </div>
                  </div>
                </div>
                {copied === "failed" && (
                  <p role="alert" className="mt-2 text-sm font-semibold text-danger dark:text-danger-bright">
                    {t["cn.copyFailed"]}
                  </p>
                )}
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-ink/10 py-4 dark:border-white/10 sm:grid-cols-4">
                  {(
                    [
                      [t["cn.referralInvited"], referral.stats.invited],
                      [t["cn.referralQualified"], referral.stats.qualified],
                      [t["cn.referralRewarded"], referral.stats.rewarded],
                      [t["cn.referralEarned"], referral.stats.coinsEarned],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="aks-stat-label">
                        {label}
                      </dt>
                      <dd className="aks-stat-num mt-0.5">
                        {formatCount(value, lang)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <h3 className="mt-6 aks-h3">
                  {t["cn.referralHistory"]}
                </h3>
                {referral.history.length === 0 ? (
                  <EmptyNote text={t["cn.referralEmpty"]} />
                ) : (
                  <ul className="mt-3 divide-y divide-ink/10 dark:divide-white/10">
                    {referral.history.map((row, i) => (
                      <li
                        key={`${row.displayName}-${row.createdAt}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink dark:text-white">
                            {row.displayName || "—"}
                          </span>
                          <span className="block aks-meta">
                            {formatDate(row.createdAt, lang)}
                            {row.rewardCoins > 0 &&
                              ` · +${formatCount(row.rewardCoins, lang)} ${t.coins}`}
                          </span>
                        </span>
                        <StatusBadge
                          label={coinStatusLabel(t, row.status)}
                          tone={statusTone(row.status)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}

        {tab === "payout" && (
          <section aria-label={t["payout.title"]}>
            <PayoutPanel />
          </section>
        )}

        {tab === "orders" && (
          <section aria-label={t["cn.ordersTitle"]}>
            <h2 className="aks-section-title">{t["cn.ordersTitle"]}</h2>
            {syncNotice && (
              <p role="status" className="mt-3 text-sm font-semibold text-ink/70 dark:text-white/70">
                {syncNotice}
              </p>
            )}
            {ordersError ? (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => void loadAll()} />
            ) : orders === null ? (
              <div className="mt-5">
                <SectionSkeleton />
              </div>
            ) : orders.length === 0 ? (
              <EmptyNote text={t["cn.ordersEmpty"]} />
            ) : (
              <ul className="mt-5 divide-y divide-ink/10 dark:divide-white/10">
                {orders.map((order) => {
                  const paid = order.status === "paid" || order.status === "success" || order.status === "settlement";
                  return (
                  <li key={order.id} className="flex items-center gap-3 py-3.5">
                    <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${paid ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright" : "bg-warning-soft text-warning dark:bg-warning/15 dark:text-warning-bright"}`}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">{paid ? <path d="M20 6 9 17l-5-5" /> : order.status === "pending" || order.status === "unpaid" ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> : <path d="M6 6l12 12M18 6 6 18" />}</svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink dark:text-white">
                        {`${t["cn.tabBuy"]} ${formatCount(order.coins, lang)} ${t.coins}`}
                      </span>
                      <span className="block truncate text-xs text-ink/55 dark:text-white/55">
                        {`${formatDate(order.createdAt, lang)} · ${formatIdr(order.priceIdr, lang)} · ${coinStatusLabel(t, order.status)}`}
                      </span>
                      <span className="block truncate text-xs text-ink/40 dark:text-white/40">
                        {`${t["cn.orderId"].replace("{id}", order.id)}${order.provider ? ` · ${order.provider === "midtrans" ? "Midtrans" : order.provider === "sandbox" ? "Sandbox" : order.provider}` : ""}`}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <strong className={`text-sm tabular-nums ${paid ? "text-ice-deep dark:text-ice-bright" : "text-ink/50 dark:text-white/50"}`}>
                        {paid ? `+${formatCount(order.coins, lang)}` : formatCount(order.coins, lang)}
                      </strong>
                      {(order.status === "pending" || order.status === "unpaid") && (
                        <span className="flex flex-wrap justify-end gap-1.5">
                          {order.provider === "midtrans" && (
                            <button type="button" disabled={syncingId === order.id} onClick={() => void onCheckStatus(order)} className={`${ghostButtonClass} aks-btn-sm !rounded-full`}>
                              {syncingId === order.id ? t["cn.checkingStatus"] : t["cn.checkStatus"]}
                            </button>
                          )}
                          <Link href={`/coins/checkout/${encodeURIComponent(order.id)}`} className={`${secondaryButtonClass} aks-btn-sm !rounded-full`}>
                            {t["cn.continuePay"]}
                          </Link>
                        </span>
                      )}
                    </span>
                  </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
