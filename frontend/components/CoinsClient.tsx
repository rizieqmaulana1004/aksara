"use client";

// Coins hub (/coins): balance, packages + buy, coin events + claim,
// check-in streak calendar, referral invite, order history — a side
// panel like Studio (collapsible on desktop, drawer on phones),
// section in the URL (?section=buy|events|streak|referral|orders).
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
import { formatCount, useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { formatIdr } from "@/lib/apiShape";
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
  type CoinOrder,
  type CoinOrderCreated,
  type CoinPackage,
  type ReferralInfo,
  type StreakInfo,
} from "@/lib/coinsApi";
import { DailyCheckIn } from "@/components/DailyCheckIn";
import {
  ErrorBox,
  StatusBadge,
  ghostButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";

type Tab = "buy" | "events" | "streak" | "referral" | "orders";

const TABS: Tab[] = ["buy", "events", "streak", "referral", "orders"];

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
  if (Number.isNaN(date.getTime())) return iso;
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
      return status;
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

export function CoinsClient() {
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
  const [tab, setTab] = useState<Tab>("buy");
  // Side panel like Studio: collapsible on desktop (persisted), a
  // drawer behind a toggle button on phones so content keeps the
  // full width. A closed phone drawer is inert + visibility:hidden
  // so its buttons never stay in the tab order off-screen.
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  const navButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const apply = () => setIsPhone(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  const closeMobileNav = useCallback((returnFocus = true) => {
    setMobileNavOpen(false);
    if (returnFocus) mobileToggleRef.current?.focus();
  }, []);
  useEffect(() => {
    try {
      setPanelCollapsed(
        localStorage.getItem("novelovia:coinsPanelCollapsed") === "1",
      );
    } catch {
      // Expanded default stays.
    }
  }, []);
  const togglePanel = useCallback(() => {
    setPanelCollapsed((prev) => {
      try {
        localStorage.setItem("novelovia:coinsPanelCollapsed", prev ? "0" : "1");
      } catch {
        // Preference just will not persist.
      }
      return !prev;
    });
  }, []);
  // Drawer open (phones): focus the close button, trap Tab inside
  // the drawer, Esc closes and returns focus to the toggle.
  useEffect(() => {
    if (!mobileNavOpen) return;
    mobileCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMobileNav();
        return;
      }
      if (event.key !== "Tab" || !asideRef.current) return;
      const focusables = asideRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const visible = [...focusables].filter(
        (el) => el.offsetParent !== null,
      );
      if (visible.length === 0) return;
      const first = visible[0];
      const last = visible[visible.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNavOpen, closeMobileNav]);
  const selectSection = useCallback((next: Tab) => {
    setTab(next);
    setMobileNavOpen(false);
    if (window.innerWidth < 1024) mobileToggleRef.current?.focus();
    window.history.pushState(null, "", `/coins?section=${next}`);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);
  // Initial section from the URL + back/forward support. ?tab= is
  // accepted too, in case an old link used it.
  useEffect(() => {
    const apply = () => {
      const params = new URLSearchParams(window.location.search);
      const next = params.get("section") ?? params.get("tab");
      if (next && (TABS as string[]).includes(next)) {
        setTab(next as Tab);
      }
    };
    apply();
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
  }, []);
  function onNavKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = (index + delta + TABS.length) % TABS.length;
    navButtonRefs.current[next]?.focus();
  }

  const [packages, setPackages] = useState<CoinPackage[] | null>(null);
  // null = mode not known yet. The sandbox banner renders only
  // once the API has actually reported a sandbox/test mode, so a
  // live deployment never flashes "sandbox" while packages load.
  const [providerMode, setProviderMode] = useState<string | null>(null);
  const [packagesError, setPackagesError] = useState(false);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [buyError, setBuyError] = useState(false);

  const [orders, setOrders] = useState<CoinOrder[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [events, setEvents] = useState<CoinEvent[] | null>(null);
  const [eventsError, setEventsError] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  // Event list stays tidy with dozens of admin-created events:
  // status/type dropdowns + search over compact rows.
  const [eventQuery, setEventQuery] = useState("");
  const [eventStatus, setEventStatus] = useState<
    "all" | "ongoing" | "claimable" | "done"
  >("all");
  const [eventType, setEventType] = useState("");
  const [claimNotice, setClaimNotice] = useState<string | null>(null);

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
    const results = await Promise.allSettled([
      fetchCoinPackages(),
      fetchMyCoinOrders(),
      fetchCoinEvents(),
      fetchStreak(),
      fetchReferral(),
    ]);
    const [pkgs, ords, evts, strk, ref] = results;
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
    if (evts.status === "fulfilled") {
      setEvents(evts.value);
      setEventsError(false);
    } else setEventsError(true);
    if (strk.status === "fulfilled") {
      setStreak(strk.value);
      setStreakError(false);
    } else setStreakError(true);
    if (ref.status === "fulfilled") {
      setReferral(ref.value);
      setReferralError(false);
    } else setReferralError(true);
  }, [syncPendingOrders]);

  useEffect(() => {
    if (user) void loadAll();
  }, [user, loadAll]);

  async function onBuy(pkg: CoinPackage) {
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
        <p className="aks-kicker">{t.navCoins}</p>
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
          href="/login?next=%2Fcoins"
          className={`mt-5 inline-block ${primaryButtonClass}`}
        >
          {t.login}
        </Link>
        <p className="aks-meta mt-5">
          {`${t.noAccount} `}
          <Link
            href="/register?next=%2Fcoins"
            className="aks-link"
          >
            {t.register}
          </Link>
        </p>
      </div>
    );
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: "buy", label: t["cn.tabBuy"] },
    { key: "events", label: t["cn.tabEvents"] },
    { key: "streak", label: t["cn.tabStreak"] },
    { key: "referral", label: t["cn.tabReferral"] },
    { key: "orders", label: t["cn.tabOrders"] },
  ];

  const eventTypes = [
    ...new Set((events ?? []).map((event) => event.type).filter(Boolean)),
  ].sort();
  const eventState = (event: CoinEvent): "ongoing" | "claimable" | "done" => {
    if (event.claimed) return "done";
    if (event.claimable) return "claimable";
    if (event.endsAt && new Date(event.endsAt).getTime() < Date.now()) {
      return "done";
    }
    return "ongoing";
  };
  const filteredEvents = (events ?? [])
    .filter((event) => {
      const state = eventState(event);
      // "Berlangsung" includes claimable events (still running).
      if (eventStatus === "ongoing" && state === "done") return false;
      if (eventStatus === "claimable" && state !== "claimable") return false;
      if (eventStatus === "done" && state !== "done") return false;
      if (eventType && event.type !== eventType) return false;
      const query = eventQuery.trim().toLowerCase();
      if (query) {
        const haystack =
          `${event.titleId} ${event.titleEn} ${event.descriptionId} ${event.descriptionEn} ${event.type}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Claimable first, then soonest ending, then biggest reward.
      const rank = (event: CoinEvent) =>
        eventState(event) === "claimable"
          ? 0
          : eventState(event) === "ongoing"
            ? 1
            : 2;
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      const endA = a.endsAt ? new Date(a.endsAt).getTime() : Infinity;
      const endB = b.endsAt ? new Date(b.endsAt).getTime() : Infinity;
      if (endA !== endB) return endA - endB;
      return b.rewardCoins - a.rewardCoins;
    });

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
        <p className="aks-kicker">{t.navCoins}</p>
        <h1 className="aks-page-title mt-1">
          {t["cn.title"]}
        </h1>
        <p className="aks-page-sub">
          {t["cn.subtitle"]}
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-y border-ink/10 py-5 dark:border-white/10">
        <div>
          <p className="aks-stat-label">
            {t["cn.balance"]}
          </p>
          <p className="mt-1 text-4xl font-semibold tabular-nums tracking-[-0.01em] text-ice-deep dark:text-ice-bright">
            {balance === null ? (
              <span aria-hidden="true" className="aks-skeleton inline-block h-9 w-24" />
            ) : (
              <>
                {`${formatCount(balance, lang)} `}
                <span className="text-lg font-semibold">{t.coins}</span>
              </>
            )}
          </p>
          {balanceSplit && (
            <p className="aks-meta mt-1 font-semibold tabular-nums">
              {`${t["cn.balancePaid"]}: ${formatCount(balanceSplit.paid, lang)} · ${t["cn.balanceFree"]}: ${formatCount(balanceSplit.free, lang)}`}
            </p>
          )}
        </div>
        {streak && (
          <p className="aks-meta font-semibold">
            {`${t["cn.streakCurrent"]}: `}
            <strong className="tabular-nums text-ink dark:text-white">
              {t["cn.streakDays"].replace(
                "{count}",
                formatCount(streak.currentStreak, lang),
              )}
            </strong>
          </p>
        )}
      </div>

      {(providerMode === "sandbox" || providerMode === "test") && (
        <p
          role="note"
          className="mt-5 border-l-2 border-ice px-3.5 py-1 text-sm text-ink/70 dark:text-white/70"
        >
          {t["cn.sandboxBanner"]}
        </p>
      )}

      {/* Phone: section nav hides behind this toggle (drawer), so
          the content keeps the full width. */}
      <div className="mt-5 lg:hidden">
        <button
          ref={mobileToggleRef}
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-expanded={mobileNavOpen}
          aria-controls="coins-section-drawer"
          aria-label={t["cn.panelOpen"]}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg border border-ink/15 px-3.5 text-left text-[15px] font-semibold text-ink transition hover:bg-ice-soft/70 dark:border-white/15 dark:text-white dark:hover:bg-white/10"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="h-5 w-5 shrink-0 text-ice-deep dark:text-ice-bright"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span className="min-w-0 flex-1 truncate">
            {tabs.find((item) => item.key === tab)?.label ?? t["cn.tabBuy"]}
          </span>
          <span aria-hidden="true" className="shrink-0 text-ink/50 dark:text-white/50">
            ›
          </span>
        </button>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:gap-10">
        {/* Side panel: pinned + collapsible on desktop, drawer on
            phones (backdrop/Esc/select closes it). */}
        {mobileNavOpen && (
          <button
            type="button"
            aria-label={t["cn.panelClose"]}
            onClick={() => closeMobileNav()}
            className="fixed inset-0 z-[60] bg-navy-deeper/50 dark:bg-black/60 lg:hidden"
          />
        )}
        <aside
          ref={asideRef}
          id="coins-section-drawer"
          inert={isPhone && !mobileNavOpen}
          aria-hidden={isPhone && !mobileNavOpen}
          className={`fixed inset-y-0 left-0 z-[61] w-72 max-w-[85vw] shrink-0 overflow-y-auto bg-white p-4 shadow-lift transition-[transform,visibility] duration-200 dark:bg-graphite lg:sticky lg:top-20 lg:z-auto lg:max-w-none lg:overflow-visible lg:bg-transparent lg:p-0 lg:shadow-none lg:transition-[width] dark:lg:bg-transparent ${
            mobileNavOpen
              ? "visible translate-x-0"
              : "invisible -translate-x-full lg:visible"
          } lg:translate-x-0 lg:self-start ${
            panelCollapsed ? "lg:w-14" : "lg:w-56"
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span
              className={`aks-kicker ${
                panelCollapsed ? "lg:sr-only" : ""
              }`}
            >
              {t["cn.panelLabel"]}
            </span>
            <button
              ref={mobileCloseRef}
              type="button"
              onClick={() => closeMobileNav()}
              aria-label={t["cn.panelClose"]}
              className="aks-icon-btn shrink-0 lg:hidden"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="h-5 w-5"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <button
              type="button"
              onClick={togglePanel}
              aria-expanded={!panelCollapsed}
              aria-label={
                panelCollapsed ? t["cn.panelExpand"] : t["cn.panelCollapse"]
              }
              title={
                panelCollapsed ? t["cn.panelExpand"] : t["cn.panelCollapse"]
              }
              className="aks-icon-btn hidden shrink-0 lg:grid"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`h-4 w-4 transition-transform duration-200 ${
                  panelCollapsed ? "rotate-180" : ""
                }`}
              >
                <path d="m14 6-6 6 6 6" />
              </svg>
            </button>
          </div>
          <nav aria-label={t["cn.panelLabel"]} className="flex flex-col gap-1">
            {tabs.map(({ key, label }, index) => {
              const isActive = tab === key;
              return (
                <button
                  key={key}
                  ref={(el) => {
                    navButtonRefs.current[index] = el;
                  }}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  aria-label={label}
                  title={panelCollapsed ? label : undefined}
                  onClick={() => selectSection(key)}
                  onKeyDown={(event) => onNavKeyDown(event, index)}
                  className={`flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3.5 text-left text-[15px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice ${
                    panelCollapsed ? "lg:justify-center lg:px-0" : ""
                  } ${
                    isActive
                      ? "bg-ice-soft font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      : "font-semibold text-ink/75 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid h-5 w-5 shrink-0 place-items-center ${
                      isActive ? "text-ice-deep dark:text-ice-bright" : "text-ink/50 dark:text-white/50"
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
                  <span
                    className={`min-w-0 flex-1 ${
                      panelCollapsed ? "lg:sr-only" : ""
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
        {tab === "buy" && (
          <section aria-label={t["cn.packagesTitle"]}>
            <DailyCheckIn onCheckedIn={() => void refreshStreak()} />
            <h2 className="aks-section-title mt-8">{t["cn.packagesTitle"]}</h2>
            {buyError && (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => setBuyError(false)} />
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
              <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {packages.map((pkg) => {
                  const perCoin = (p: CoinPackage) =>
                    p.priceIdr / Math.max(1, p.coins + p.bonusCoins);
                  const bestValue =
                    packages.length > 1 &&
                    perCoin(pkg) === Math.min(...packages.map(perCoin));
                  return (
                  <li
                    key={pkg.id}
                    className={`aks-card relative p-3.5 sm:p-4 ${
                      bestValue
                        ? "border-ice-calm dark:border-ice"
                        : ""
                    }`}
                  >
                    {bestValue && (
                      <span className="aks-badge absolute right-2.5 top-2.5 bg-ice text-navy-deeper">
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
                    <button
                      type="button"
                      disabled={buyingId !== null}
                      onClick={() => void onBuy(pkg)}
                      className={`${
                        bestValue && streak?.todayCheckedIn
                          ? primaryButtonClass
                          : secondaryButtonClass
                      } mt-3 w-full`}
                    >
                      {buyingId === pkg.id ? t.submitting : t["cn.buy"]}
                    </button>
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
            <h2 className="aks-section-title mt-8">{t["cn.eventsTitle"]}</h2>
            {claimNotice && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {claimNotice}
              </p>
            )}
            {eventsError ? (
              <ErrorBox message={t["cn.loadError"]} onRetry={() => void loadAll()} />
            ) : events === null ? (
              <div className="mt-5">
                <SectionSkeleton />
              </div>
            ) : events.length === 0 ? (
              <EmptyNote text={t["cn.eventsEmpty"]} />
            ) : (
              <>
                {/* Dropdown filters + search: the list stays one tidy
                    column however many events the admin adds. */}
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <div className="min-w-[200px] flex-1">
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
                  <div>
                    <label className={labelClass} htmlFor="event-status">
                      {t["cn.eventFilterStatus"]}
                    </label>
                    <select
                      id="event-status"
                      className={inputClass}
                      value={eventStatus}
                      onChange={(e) =>
                        setEventStatus(
                          e.target.value as typeof eventStatus,
                        )
                      }
                    >
                      <option value="all">{t["cn.eventStatusAll"]}</option>
                      <option value="ongoing">
                        {t["cn.eventStatusOngoing"]}
                      </option>
                      <option value="claimable">
                        {t["cn.eventStatusClaimable"]}
                      </option>
                      <option value="done">{t["cn.eventStatusDone"]}</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="event-type">
                      {t["cn.eventFilterType"]}
                    </label>
                    <select
                      id="event-type"
                      className={inputClass}
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value)}
                    >
                      <option value="">{t["cn.eventTypeAll"]}</option>
                      {eventTypes.map((type) => (
                        <option key={type} value={type}>
                          {type.replace(/[_-]+/g, " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="aks-meta pb-3 font-semibold tabular-nums">
                    {t["cn.eventsCount"].replace(
                      "{count}",
                      formatCount(filteredEvents.length, lang),
                    )}
                  </p>
                </div>

                {filteredEvents.length === 0 ? (
                  <EmptyNote text={t["cn.eventsNoMatch"]} />
                ) : (
                  <ul className="mt-2 divide-y divide-ink/10 dark:divide-white/10">
                    {filteredEvents.map((event, eventIndex) => {
                      const title = lang === "id" ? event.titleId : event.titleEn;
                      const description =
                        lang === "id" ? event.descriptionId : event.descriptionEn;
                      const percent =
                        event.target > 0
                          ? Math.min(100, (event.progress / event.target) * 100)
                          : 0;
                      const state = eventState(event);
                      return (
                        <li
                          key={event.id}
                          className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5"
                        >
                          <div className="min-w-0 flex-1 basis-64">
                            <p className="flex flex-wrap items-center gap-2">
                              <span className="aks-h3">
                                {title}
                              </span>
                              <StatusBadge
                                label={t["cn.eventReward"].replace(
                                  "{coins}",
                                  formatCount(event.rewardCoins, lang),
                                )}
                                tone="ice"
                              />
                              {state === "claimable" && (
                                <StatusBadge
                                  label={t["cn.eventStatusClaimable"]}
                                  tone="green"
                                />
                              )}
                              {state === "done" && (
                                <StatusBadge
                                  label={
                                    event.claimed
                                      ? t["cn.claimed"]
                                      : t["cn.eventStatusDone"]
                                  }
                                  tone="muted"
                                />
                              )}
                            </p>
                            {description && (
                              <p
                                className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-ink/70 dark:text-white/70"
                                title={description}
                              >
                                {description}
                              </p>
                            )}
                            <p className="mt-0.5 aks-meta">
                              {[
                                event.type
                                  ? event.type.replace(/[_-]+/g, " ")
                                  : "",
                                event.target > 0
                                  ? t["cn.eventProgress"]
                                      .replace(
                                        "{progress}",
                                        formatCount(event.progress, lang),
                                      )
                                      .replace(
                                        "{target}",
                                        formatCount(event.target, lang),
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
                            {event.target > 0 && (
                              <div
                                className="mt-1.5 h-2 w-full max-w-xs overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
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
                            )}
                          </div>
                          {/* One primary per screen (audit #6): the
                              first claimable event, and only once the
                              check-in card above is done. Other
                              claimable events are secondary; claimed /
                              locked ones recede to ghost. */}
                          <button
                            type="button"
                            disabled={
                              event.claimed ||
                              !event.claimable ||
                              claimingId !== null
                            }
                            onClick={() => void onClaim(event)}
                            className={`${
                              state === "claimable" &&
                              streak?.todayCheckedIn &&
                              filteredEvents.findIndex(
                                (row) => eventState(row) === "claimable",
                              ) === eventIndex
                                ? primaryButtonClass
                                : state === "claimable"
                                  ? secondaryButtonClass
                                  : ghostButtonClass
                            } aks-btn-sm shrink-0`}
                          >
                            {claimingId === event.id
                              ? t.submitting
                              : event.claimed
                                ? t["cn.claimed"]
                                : event.claimable
                                  ? t["cn.claim"]
                                  : t["cn.notClaimable"]}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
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
                className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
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
              <div className="mt-5 overflow-x-auto">
              <table className="aks-table">
                <caption className="sr-only">{t["cn.ordersTitle"]}</caption>
                <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="!pl-0">
                    <span className="block min-w-0">
                      <span className="block font-semibold tabular-nums text-ink dark:text-white">
                        {`${formatCount(order.coins, lang)} ${t.coins} · ${formatIdr(order.priceIdr, lang)}`}
                      </span>
                      <span className="block aks-meta">
                        {`${t["cn.orderId"].replace("{id}", order.id)}${order.provider ? ` · ${order.provider}` : ""} · ${formatDate(order.createdAt, lang)}`}
                      </span>
                    </span>
                    </td>
                    <td className="!pr-0">
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <StatusBadge
                        label={coinStatusLabel(t, order.status)}
                        tone={statusTone(order.status)}
                      />
                      {(order.status === "pending" || order.status === "unpaid") && (
                        <>
                          {order.provider === "midtrans" && (
                            <button
                              type="button"
                              disabled={syncingId === order.id}
                              onClick={() => void onCheckStatus(order)}
                              className={`${ghostButtonClass} aks-btn-sm`}
                            >
                              {syncingId === order.id
                                ? t["cn.checkingStatus"]
                                : t["cn.checkStatus"]}
                            </button>
                          )}
                          <Link
                            href={`/coins/checkout/${encodeURIComponent(order.id)}`}
                            className={`${secondaryButtonClass} aks-btn-sm`}
                          >
                            {t["cn.continuePay"]}
                          </Link>
                        </>
                      )}
                    </span>
                    </td>
                  </tr>
                ))}
                </tbody>
              </table>
              </div>
            )}
          </section>
        )}
        </div>
      </div>
    </div>
  );
}
