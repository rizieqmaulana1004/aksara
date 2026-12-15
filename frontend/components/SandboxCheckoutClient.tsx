"use client";

// Sandbox checkout (/coins/checkout/[id]): clearly-labelled test
// payment page for orders created while the payment provider has no
// live keys. Real Midtrans Snap orders never land here — they pay
// through snap.pay / redirect_url from /coins. If the API refuses
// the sandbox payment (e.g. a live order), the error is shown
// honestly instead of pretending success.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n, type UiLanguage } from "@/lib/i18n";
import { formatIdr } from "@/lib/apiShape";
import {
  fetchMyCoinOrders,
  sandboxPayCoinOrder,
  syncCoinOrderStatus,
  type CoinOrder,
} from "@/lib/coinsApi";
import { coinStatusLabel } from "@/components/CoinsClient";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";

function formatDate(iso: string, lang: UiLanguage): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function SandboxCheckoutClient({ orderId }: { orderId: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading, setBalance, refreshBalance } = useAuth();
  const [order, setOrder] = useState<CoinOrder | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [paying, setPaying] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [payError, setPayError] = useState(false);
  const [paidBalance, setPaidBalance] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const orders = await fetchMyCoinOrders();
      const found = orders.find((o) => o.id === orderId) ?? null;
      setOrder(found);
      // Midtrans webhook cannot reach localhost: pull the status
      // through the backend so a paid sandbox order settles here.
      if (
        found &&
        found.provider === "midtrans" &&
        (found.status === "pending" || found.status === "unpaid")
      ) {
        try {
          const result = await syncCoinOrderStatus(orderId);
          setOrder({ ...found, status: result.status });
          if (result.granted || result.status === "paid") {
            setBalance(result.balance);
            setPaidBalance(result.balance);
            void refreshBalance();
          }
        } catch {
          // Still pending; the check-status button can retry.
        }
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  }, [orderId, refreshBalance, setBalance]);

  useEffect(() => {
    if (user) void load();
    try {
      setInstructions(
        window.sessionStorage.getItem(
          `novelovia:coin-order-instructions:${orderId}`,
        ) ?? "",
      );
    } catch {
      setInstructions("");
    }
  }, [user, load, orderId]);

  async function onPay() {
    setPaying(true);
    setPayError(false);
    try {
      const result = await sandboxPayCoinOrder(orderId);
      setBalance(result.balance);
      setPaidBalance(result.balance);
      setOrder((prev) => (prev ? { ...prev, status: result.status } : prev));
      void refreshBalance();
    } catch {
      setPayError(true);
    } finally {
      setPaying(false);
    }
  }

  async function onCheckStatus() {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const result = await syncCoinOrderStatus(orderId);
      setOrder((prev) => (prev ? { ...prev, status: result.status } : prev));
      if (result.granted || result.status === "paid") {
        setBalance(result.balance);
        setPaidBalance(result.balance);
        void refreshBalance();
      } else if (result.status === "pending" || result.status === "unpaid") {
        setSyncNotice(t["cn.statusStillPending"]);
      }
    } catch {
      setSyncNotice(t["cn.loadError"]);
    } finally {
      setSyncing(false);
    }
  }

  if (authLoading) {
    return (
      <div className="py-10" aria-busy="true">
        <p className="aks-kicker">{t.navCoins}</p>
        <div className="aks-skeleton mt-6 h-48 max-w-lg" />
      </div>
    );
  }
  if (!user) {
    return <LoginPrompt next={`/coins/checkout/${orderId}`} />;
  }

  const alreadyPaid =
    paidBalance !== null || order?.status === "paid" || order?.status === "success";

  return (
    <div className="mx-auto max-w-lg pb-16">
      <div className="mt-10">
        <p className="aks-kicker">{t.navCoins}</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white">
          {t["cn.checkoutTitle"]}
        </h1>
        <p className="mt-2 text-ink/75 dark:text-white/75">
          {t["cn.checkoutBody"]}
        </p>
      </div>

      {/* Only once the order is known to be a sandbox order —
          never flash the banner before the API answers, and never
          on a real Midtrans order that landed here. */}
      {loaded && order && order.provider !== "midtrans" && (
        <p
          role="note"
          className="mt-5 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 text-sm font-bold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
        >
          {t["cn.sandboxBanner"]}
        </p>
      )}

      {loadError ? (
        <ErrorBox message={t["cn.loadError"]} onRetry={() => void load()} />
      ) : !loaded ? (
        <div aria-busy="true" className="aks-skeleton mt-6 h-48" />
      ) : (
        <div className="aks-card aks-card-pad mt-6">
          <dl className="grid gap-3">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm font-semibold text-ink/60 dark:text-white/60">
                {t["cn.orderId"].replace("{id}", orderId)}
              </dt>
              <dd>
                <StatusBadge
                  label={coinStatusLabel(t, order?.status ?? "pending")}
                  tone={alreadyPaid ? "green" : "ice"}
                />
              </dd>
            </div>
            {order && (
              <>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-sm font-semibold text-ink/60 dark:text-white/60">
                    {t.coins}
                  </dt>
                  <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                    {`${formatCount(order.coins, lang)} ${t.coins}}`}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-sm font-semibold text-ink/60 dark:text-white/60">
                    {formatDate(order.createdAt, lang)}
                    {order.provider && ` · ${order.provider}`}
                  </dt>
                  <dd className="font-display text-xl font-extrabold text-navy dark:text-white">
                    {formatIdr(order.priceIdr, lang)}
                  </dd>
                </div>
              </>
            )}
          </dl>

          {instructions && (
            <div className="mt-5 border-t border-ice-deep/10 pt-4 dark:border-white/10">
              <p className="aks-label">{t["cn.checkoutInstructions"]}</p>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink/80 dark:text-white/80">
                {instructions}
              </p>
            </div>
          )}

          {paidBalance !== null && (
            <p
              role="status"
              className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
            >
              {t["cn.checkoutSuccess"].replace(
                "{balance}",
                formatCount(paidBalance, lang),
              )}
            </p>
          )}
          {syncNotice && (
            <p role="status" className="mt-5 text-sm font-semibold text-ink/70 dark:text-white/70">
              {syncNotice}
            </p>
          )}
          {payError && (
            <ErrorBox message={t["cn.loadError"]} onRetry={() => setPayError(false)} />
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {alreadyPaid ? (
              <p className="flex min-h-[44px] items-center font-bold text-emerald-700 dark:text-emerald-300">
                {t["cn.checkoutPaid"]}
              </p>
            ) : order?.provider === "midtrans" ? (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void onCheckStatus()}
                className={primaryButtonClass}
              >
                {syncing ? t["cn.checkingStatus"] : t["cn.checkStatus"]}
              </button>
            ) : (
              <button
                type="button"
                disabled={paying}
                onClick={() => void onPay()}
                className={primaryButtonClass}
              >
                {paying ? t.submitting : t["cn.checkoutPay"]}
              </button>
            )}
            <Link href="/coins" className={secondaryButtonClass}>
              {t["cn.checkoutBack"]}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
