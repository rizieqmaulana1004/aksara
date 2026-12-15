"use client";

// Coins hub (/coins): balance, packages + buy, coin events + claim,
// check-in streak calendar, referral invite, order history — tabs in
// one tidy page. Payment provider is Midtrans Snap: when the order
// response carries snap_token + client_key we load Snap.js (sandbox
// vs production by `mode`) and call snap.pay, falling back to
// redirect_url; without backend keys the provider is sandbox and the
// page labels it clearly. No key is hardcoded here — client_key only
// ever comes from the API response.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import {
  ErrorBox,
  StatusBadge,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";

type Tab = "buy" | "events" | "streak" | "referral" | "orders";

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
    <p className="border-t border-ice-deep/15 py-5 font-reader text-[17px] italic text-ink/60 dark:border-white/10 dark:text-white/60">
      {text}
    </p>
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
  } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("buy");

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
          setTab("orders");
          return;
        }
        if (result === "closed") {
          await loadOrders();
          setTab("orders");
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
      setBalance(result.balance);
      const base = t["cn.streakSuccess"]
        .replace("{coins}", formatCount(result.amount, lang))
        .replace("{streak}", formatCount(result.streak, lang));
      setStreakNotice(
        result.bonusCoins > 0
          ? `${base} ${t["cn.streakBonus"].replace("{coins}", formatCount(result.bonusCoins, lang))}`
          : base,
      );
      setStreak(await fetchStreak().catch(() => streak));
    } catch {
      setStreakError(true);
    } finally {
      setCheckingIn(false);
    }
  }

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
      <div className="mx-auto my-16 max-w-md border-y-2 border-ice-deep/70 py-10 text-center dark:border-ice-bright/60">
        <p className="aks-section-title">{t["cn.loginRequired"]}</p>
        <p className="mt-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
          {t["cn.loginRequiredBody"]}
        </p>
        <Link
          href="/login?next=%2Fcoins"
          className={`mt-5 inline-block ${primaryButtonClass}`}
        >
          {t.login}
        </Link>
        <p className="mt-5 text-sm font-semibold text-ink/65 dark:text-white/65">
          {`${t.noAccount} `}
          <Link
            href="/register?next=%2Fcoins"
            className="font-extrabold text-ice-deep hover:underline dark:text-ice-bright"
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
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white sm:text-4xl">
          {t["cn.title"]}
        </h1>
        <p className="mt-2 max-w-2xl text-ink/75 dark:text-white/75">
          {t["cn.subtitle"]}
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-y border-ice-deep/15 py-5 dark:border-white/10">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
            {t["cn.balance"]}
          </p>
          <p className="mt-1 font-display text-4xl font-extrabold text-ice-deep dark:text-ice-bright">
            {balance === null ? (
              <span aria-hidden="true" className="aks-skeleton inline-block h-9 w-24" />
            ) : (
              <>
                {formatCount(balance, lang)}{" "}
                <span className="text-lg font-bold">{t.coins}</span>
              </>
            )}
          </p>
          {balanceSplit && (
            <p className="mt-1 text-sm font-semibold text-ink/65 dark:text-white/65">
              {`${t["cn.balancePaid"]}: ${formatCount(balanceSplit.paid, lang)} · ${t["cn.balanceFree"]}: ${formatCount(balanceSplit.free, lang)}`}
            </p>
          )}
        </div>
        {streak && (
          <p className="text-sm font-semibold text-ink/65 dark:text-white/65">
            {`${t["cn.streakCurrent"]}: `}
            <strong className="text-navy dark:text-white">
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
          className="mt-5 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 text-sm font-bold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
        >
          {t["cn.sandboxBanner"]}
        </p>
      )}

      <nav
        aria-label={t["cn.title"]}
        className="mt-6 flex gap-1 overflow-x-auto pb-1"
      >
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[44px] shrink-0 rounded-lg px-4 text-sm transition ${
              tab === key
                ? "bg-ice-soft font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                : "font-semibold text-ink/70 hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="mt-6">
        {tab === "buy" && (
          <section aria-label={t["cn.packagesTitle"]}>
            <h2 className="aks-section-title">{t["cn.packagesTitle"]}</h2>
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
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {packages.map((pkg) => (
                  <li key={pkg.id} className="aks-card aks-card-pad">
                    <p className="font-display text-3xl font-extrabold text-navy dark:text-white">
                      {formatCount(pkg.coins, lang)}{" "}
                      <span className="text-base font-bold text-ink/60 dark:text-white/60">
                        {t.coins}
                      </span>
                    </p>
                    {pkg.bonusCoins > 0 && (
                      <p className="mt-1 text-sm font-bold text-ice-deep dark:text-ice-bright">
                        {t["cn.bonus"].replace(
                          "{coins}",
                          formatCount(pkg.bonusCoins, lang),
                        )}
                      </p>
                    )}
                    <p className="mt-3 text-lg font-extrabold text-ink dark:text-white">
                      {formatIdr(pkg.priceIdr, lang)}
                    </p>
                    <button
                      type="button"
                      disabled={buyingId !== null}
                      onClick={() => void onBuy(pkg)}
                      className={`${primaryButtonClass} mt-4 w-full`}
                    >
                      {buyingId === pkg.id ? t.submitting : t["cn.buy"]}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "events" && (
          <section aria-label={t["cn.eventsTitle"]}>
            <h2 className="aks-section-title">{t["cn.eventsTitle"]}</h2>
            {claimNotice && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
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
              <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                {events.map((event) => {
                  const title = lang === "id" ? event.titleId : event.titleEn;
                  const description =
                    lang === "id" ? event.descriptionId : event.descriptionEn;
                  const percent =
                    event.target > 0
                      ? Math.min(100, (event.progress / event.target) * 100)
                      : 0;
                  return (
                    <li key={event.id} className="aks-card aks-card-pad">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="min-w-0 font-display text-lg font-bold text-navy dark:text-white">
                          {title}
                        </h3>
                        <StatusBadge
                          label={t["cn.eventReward"].replace(
                            "{coins}",
                            formatCount(event.rewardCoins, lang),
                          )}
                          tone="ice"
                        />
                      </div>
                      {description && (
                        <p className="mt-2 text-sm leading-relaxed text-ink/75 dark:text-white/75">
                          {description}
                        </p>
                      )}
                      {event.target > 0 && (
                        <>
                          <div
                            className="mt-4 h-2.5 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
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
                          <p className="mt-1.5 text-sm font-semibold text-ink/65 dark:text-white/65">
                            {t["cn.eventProgress"]
                              .replace("{progress}", formatCount(event.progress, lang))
                              .replace("{target}", formatCount(event.target, lang))}
                          </p>
                        </>
                      )}
                      {event.endsAt && (
                        <p className="mt-1 text-sm font-semibold text-ink/55 dark:text-white/55">
                          {t["cn.eventEnds"].replace(
                            "{date}",
                            formatDate(event.endsAt, lang),
                          )}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={
                          event.claimed || !event.claimable || claimingId !== null
                        }
                        onClick={() => void onClaim(event)}
                        className={`${event.claimable && !event.claimed ? primaryButtonClass : secondaryButtonClass} mt-4`}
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
          </section>
        )}

        {tab === "streak" && (
          <section aria-label={t["cn.streakTitle"]}>
            <h2 className="aks-section-title">{t["cn.streakTitle"]}</h2>
            {streakNotice && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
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
                <dl className="flex flex-wrap gap-x-10 gap-y-3 border-y border-ice-deep/10 py-4 dark:border-white/10">
                  <div>
                    <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                      {t["cn.streakCurrent"]}
                    </dt>
                    <dd className="font-display text-2xl font-extrabold text-ice-deep dark:text-ice-bright">
                      {t["cn.streakDays"].replace(
                        "{count}",
                        formatCount(streak.currentStreak, lang),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                      {t["cn.streakLongest"]}
                    </dt>
                    <dd className="font-display text-2xl font-extrabold text-navy dark:text-white">
                      {t["cn.streakDays"].replace(
                        "{count}",
                        formatCount(streak.longestStreak, lang),
                      )}
                    </dd>
                  </div>
                  {streak.nextBonus && (
                    <div>
                      <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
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
                        className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold ${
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
                  <p className="mt-3 text-sm font-semibold text-ink/55 dark:text-white/55">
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
            <p className="mt-1.5 max-w-2xl text-sm font-semibold leading-relaxed text-ink/65 dark:text-white/65">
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
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="aks-label">{t["cn.referralCode"]}</p>
                    <div className="mt-1.5 flex gap-2">
                      <code className="flex min-h-[44px] flex-1 items-center rounded-lg border border-ice-deep/20 bg-ice-soft/50 px-3.5 font-display text-lg font-extrabold tracking-widest text-ice-deep dark:border-white/15 dark:bg-white/[0.06] dark:text-ice-bright">
                        {referral.code || "—"}
                      </code>
                      <button
                        type="button"
                        disabled={!referral.code}
                        onClick={() => void onCopy(referral.code, "code")}
                        className={secondaryButtonClass}
                      >
                        {copied === "code" ? t["cn.copied"] : t["cn.copy"]}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="aks-label">{t["cn.referralLink"]}</p>
                    <div className="mt-1.5 flex gap-2">
                      <code className="flex min-h-[44px] min-w-0 flex-1 items-center truncate rounded-lg border border-ice-deep/20 bg-ice-soft/50 px-3.5 text-sm font-semibold text-ice-deep dark:border-white/15 dark:bg-white/[0.06] dark:text-ice-bright">
                        {referralLink}
                      </code>
                      <button
                        type="button"
                        disabled={!referralLink}
                        onClick={() => void onCopy(referralLink, "link")}
                        className={secondaryButtonClass}
                      >
                        {copied === "link" ? t["cn.copied"] : t["cn.copy"]}
                      </button>
                    </div>
                  </div>
                </div>
                {copied === "failed" && (
                  <p role="alert" className="mt-2 text-sm font-bold text-danger dark:text-danger-bright">
                    {t["cn.copyFailed"]}
                  </p>
                )}
                <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3 border-y border-ice-deep/10 py-4 dark:border-white/10">
                  {(
                    [
                      [t["cn.referralInvited"], referral.stats.invited],
                      [t["cn.referralQualified"], referral.stats.qualified],
                      [t["cn.referralRewarded"], referral.stats.rewarded],
                      [t["cn.referralEarned"], referral.stats.coinsEarned],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs font-semibold text-ink/55 dark:text-white/55">
                        {label}
                      </dt>
                      <dd className="font-display text-2xl font-extrabold text-navy dark:text-white">
                        {formatCount(value, lang)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <h3 className="mt-6 font-display text-lg font-bold text-navy dark:text-white">
                  {t["cn.referralHistory"]}
                </h3>
                {referral.history.length === 0 ? (
                  <EmptyNote text={t["cn.referralEmpty"]} />
                ) : (
                  <ul className="mt-3 divide-y divide-ice-deep/10 dark:divide-white/10">
                    {referral.history.map((row, i) => (
                      <li
                        key={`${row.displayName}-${row.createdAt}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <span className="min-w-0">
                          <span className="block font-bold text-ink dark:text-white">
                            {row.displayName || "—"}
                          </span>
                          <span className="block text-[13px] font-medium text-ink/55 dark:text-white/55">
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
              <ul className="mt-5 divide-y divide-ice-deep/10 dark:divide-white/10">
                {orders.map((order) => (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                  >
                    <span className="min-w-0">
                      <span className="block font-bold text-ink dark:text-white">
                        {`${formatCount(order.coins, lang)} ${t.coins} · ${formatIdr(order.priceIdr, lang)}`}
                      </span>
                      <span className="block text-[13px] font-medium text-ink/55 dark:text-white/55">
                        {`${t["cn.orderId"].replace("{id}", order.id)}${order.provider ? ` · ${order.provider}` : ""} · ${formatDate(order.createdAt, lang)}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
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
                              className={`${secondaryButtonClass} aks-btn-sm`}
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
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
