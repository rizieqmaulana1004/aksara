// frontend/lib/adminConsoleApi.ts — admin dashboard, coin events,
// content moderation, coin orders/refund, and the coin ledger.
// Kept beside lib/api.ts (same authFetch discipline) like
// lib/platformApi.ts; the API enforces the admin vs super_admin
// matrix server-side, the UI only mirrors it honestly (403s are
// surfaced, refund/ledger are hidden from plain admins).
//
// Contract (backend, parallel batch — all under /api/v1):
//   GET   /admin/dashboard
//   GET/POST /admin/coin-events, PATCH /admin/coin-events/{id}
//   GET   /admin/novels?q=
//   POST  /admin/novels/{slug}/takedown | /restore
//   GET   /admin/comments, DELETE /admin/comments/{id}
//   GET   /admin/coin-orders, POST /admin/coin-orders/{id}/refund
//   GET   /admin/coin-ledger?kind=

import { authFetch } from "./api";
import {
  asRecord,
  pickBool,
  pickNumber,
  pickRows,
  pickString,
  type ApiRecord,
} from "./apiShape";
import { toCoinEvent, type CoinEvent } from "./coinsApi";

export interface AdminDashboard {
  totals: {
    users: number;
    novels: number;
    chapters: number;
    coinsInCirculation: number;
    ordersPaid: number;
    eventsActive: number;
    reportsOpen: number;
    disputesOpen: number;
  };
  series: { date: string; signups: number; orders: number }[];
  queues: { reports: ApiRecord[]; disputes: ApiRecord[] };
}

export async function fetchAdminDashboard(): Promise<AdminDashboard> {
  const data = asRecord(await authFetch<unknown>("/api/v1/admin/dashboard"));
  const totals = asRecord(data.totals);
  const queues = asRecord(data.queues);
  return {
    totals: {
      users: pickNumber(totals, "users"),
      novels: pickNumber(totals, "novels"),
      chapters: pickNumber(totals, "chapters"),
      coinsInCirculation: pickNumber(totals, "coins_in_circulation"),
      ordersPaid: pickNumber(totals, "orders_paid"),
      eventsActive: pickNumber(totals, "events_active"),
      reportsOpen: pickNumber(totals, "reports_open"),
      disputesOpen: pickNumber(totals, "disputes_open"),
    },
    series: pickRows(data, "series", "daily").map((row) => ({
      date: pickString(row, "date"),
      signups: pickNumber(row, "signups"),
      orders: pickNumber(row, "orders"),
    })),
    queues: {
      reports: pickRows(queues, "reports"),
      disputes: pickRows(queues, "disputes"),
    },
  };
}

export interface AdminCoinEvent extends CoinEvent {
  active: boolean;
  startsAt: string;
}

export async function adminListCoinEvents(): Promise<AdminCoinEvent[]> {
  const data = await authFetch<unknown>("/api/v1/admin/coin-events");
  return pickRows(data, "events", "items").map((row) => ({
    ...toCoinEvent(row),
    active: row.active === undefined ? true : pickBool(row, "active"),
    startsAt: pickString(row, "starts_at"),
  }));
}

export interface CoinEventInput {
  title_id: string;
  title_en: string;
  description_id: string;
  description_en: string;
  type: string;
  target: number;
  reward_coins: number;
  ends_at: string;
  active: boolean;
}

export async function adminCreateCoinEvent(
  input: CoinEventInput,
): Promise<void> {
  await authFetch("/api/v1/admin/coin-events", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function adminUpdateCoinEvent(
  id: string,
  input: Partial<CoinEventInput>,
): Promise<void> {
  await authFetch(`/api/v1/admin/coin-events/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export interface AdminNovel {
  slug: string;
  title: string;
  authorName: string;
  status: string;
  takenDown: boolean;
}

export async function adminListNovels(q: string): Promise<AdminNovel[]> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  const data = await authFetch<unknown>(`/api/v1/admin/novels${query}`);
  return pickRows(data, "novels", "items").map((row) => {
    const author = asRecord(row.author);
    const status = pickString(row, "status");
    return {
      slug: pickString(row, "slug", "id"),
      title: pickString(row, "title"),
      authorName:
        pickString(row, "author_name") || pickString(author, "display_name", "name"),
      status,
      takenDown:
        pickBool(row, "taken_down", "is_taken_down", "takedown") ||
        status === "taken_down" ||
        status === "takedown",
    };
  });
}

export async function adminNovelTakedown(slug: string): Promise<void> {
  await authFetch(
    `/api/v1/admin/novels/${encodeURIComponent(slug)}/takedown`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function adminNovelRestore(slug: string): Promise<void> {
  await authFetch(`/api/v1/admin/novels/${encodeURIComponent(slug)}/restore`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export interface AdminComment {
  id: string;
  body: string;
  authorName: string;
  novelTitle: string;
  createdAt: string;
}

export async function adminListComments(): Promise<AdminComment[]> {
  const data = await authFetch<unknown>("/api/v1/admin/comments");
  return pickRows(data, "comments", "items").map((row) => {
    const author = asRecord(row.author);
    const novel = asRecord(row.novel);
    return {
      id: pickString(row, "id"),
      body: pickString(row, "body", "text", "content"),
      authorName:
        pickString(row, "author_name", "display_name") ||
        pickString(author, "display_name", "name"),
      novelTitle: pickString(row, "novel_title") || pickString(novel, "title"),
      createdAt: pickString(row, "created_at"),
    };
  });
}

export async function adminDeleteComment(id: string): Promise<void> {
  await authFetch(`/api/v1/admin/comments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface AdminCoinOrder {
  id: string;
  userName: string;
  coins: number;
  priceIdr: number;
  status: string;
  provider: string;
  createdAt: string;
}

export async function adminListCoinOrders(): Promise<AdminCoinOrder[]> {
  const data = await authFetch<unknown>("/api/v1/admin/coin-orders");
  return pickRows(data, "orders", "items").map((row) => {
    const user = asRecord(row.user);
    return {
      id: pickString(row, "id", "order_id"),
      userName:
        pickString(row, "user_name", "display_name", "email") ||
        pickString(user, "display_name", "email"),
      coins: pickNumber(row, "coins"),
      priceIdr: pickNumber(row, "price_idr"),
      status: pickString(row, "status"),
      provider: pickString(row, "provider"),
      createdAt: pickString(row, "created_at"),
    };
  });
}

/** Super-admin only on the server; the UI hides it from plain admins. */
export async function adminRefundCoinOrder(id: string): Promise<void> {
  await authFetch(
    `/api/v1/admin/coin-orders/${encodeURIComponent(id)}/refund`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export interface CoinLedgerEntry {
  id: string;
  kind: string;
  amount: number;
  userName: string;
  reason: string;
  createdAt: string;
}

/** Super-admin only on the server; a plain admin gets a 403. */
export async function adminCoinLedger(
  kind: string,
): Promise<CoinLedgerEntry[]> {
  const query = kind ? `?kind=${encodeURIComponent(kind)}` : "";
  const data = await authFetch<unknown>(`/api/v1/admin/coin-ledger${query}`);
  return pickRows(data, "entries", "ledger", "items").map((row) => {
    const user = asRecord(row.user);
    return {
      id: pickString(row, "id"),
      kind: pickString(row, "kind", "type"),
      amount: pickNumber(row, "amount", "delta"),
      userName:
        pickString(row, "user_name", "display_name", "email", "user_id") ||
        pickString(user, "display_name", "email"),
      reason: pickString(row, "reason", "note", "description"),
      createdAt: pickString(row, "created_at"),
    };
  });
}

// ---------------------------------------------------------------------------
// Staff console: package pricing, rates/fees, payment config, finance
// (Batch D). These endpoints may not exist on the backend yet — the
// UI calls the reasonable /api/v1/admin/... routes below and shows
// the API error honestly (404 = endpoint belum tersedia) instead of
// pretending the values saved.
//   GET/POST /admin/coin-packages, PATCH /admin/coin-packages/{id}
//   GET/PATCH /admin/rates
//   GET/PATCH /admin/payment-config
//   GET /admin/finance            (super_admin only)
// ---------------------------------------------------------------------------

export interface AdminCoinPackage {
  id: string;
  coins: number;
  bonusCoins: number;
  priceIdr: number;
  active: boolean;
}

export async function adminListCoinPackages(): Promise<AdminCoinPackage[]> {
  const data = await authFetch<unknown>("/api/v1/admin/coin-packages");
  return pickRows(data, "packages", "items").map((row) => ({
    id: pickString(row, "id"),
    coins: pickNumber(row, "coins"),
    bonusCoins: pickNumber(row, "bonus_coins"),
    priceIdr: pickNumber(row, "price_idr"),
    active: row.active === undefined ? true : pickBool(row, "active"),
  }));
}

export interface CoinPackageInput {
  coins: number;
  bonus_coins: number;
  price_idr: number;
  active: boolean;
}

export async function adminCreateCoinPackage(
  input: CoinPackageInput,
): Promise<void> {
  await authFetch("/api/v1/admin/coin-packages", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function adminUpdateCoinPackage(
  id: string,
  input: Partial<CoinPackageInput>,
): Promise<void> {
  await authFetch(`/api/v1/admin/coin-packages/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** Known rate fields; only fields the API returns are rendered. */
export const RATE_FIELDS = [
  "platform_fee_percent",
  "unlock_cost_coins",
  "checkin_reward_coins",
  "reading_reward_coins",
  "reading_daily_cap_coins",
  "referral_inviter_coins",
  "referral_invitee_coins",
] as const;

export type RateField = (typeof RATE_FIELDS)[number];
export type AdminRates = Partial<Record<RateField, number>>;

export async function adminGetRates(): Promise<AdminRates> {
  const data = asRecord(await authFetch<unknown>("/api/v1/admin/rates"));
  const source = asRecord(data.rates ?? data);
  const rates: AdminRates = {};
  for (const field of RATE_FIELDS) {
    const value = source[field];
    if (typeof value === "number" && Number.isFinite(value)) {
      rates[field] = value;
    }
  }
  return rates;
}

export async function adminUpdateRates(rates: AdminRates): Promise<void> {
  await authFetch("/api/v1/admin/rates", {
    method: "PATCH",
    body: JSON.stringify(rates),
  });
}

export interface AdminPaymentConfig {
  provider: string;
  /** "sandbox" | "live" ("" when the API does not say). */
  mode: string;
  clientKey: string;
  /** True when a server key is configured; the value never returns. */
  serverKeyConfigured: boolean;
}

export async function adminGetPaymentConfig(): Promise<AdminPaymentConfig> {
  const data = asRecord(
    await authFetch<unknown>("/api/v1/admin/payment-config"),
  );
  const source = asRecord(data.config ?? data);
  return {
    provider: pickString(source, "provider"),
    mode: pickString(source, "mode"),
    clientKey: pickString(source, "client_key"),
    serverKeyConfigured:
      pickBool(source, "server_key_configured", "has_server_key") ||
      pickString(source, "server_key_masked") !== "",
  };
}

export interface PaymentConfigInput {
  provider: string;
  mode: string;
  client_key: string;
  /** Only sent when the admin typed a replacement. */
  server_key?: string;
}

export async function adminUpdatePaymentConfig(
  input: PaymentConfigInput,
): Promise<void> {
  await authFetch("/api/v1/admin/payment-config", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export interface AdminFinance {
  revenueIdr: number | null;
  ordersPaid: number | null;
  refunds: number | null;
  coinsSold: number | null;
}

function pickNullableNumber(
  record: ApiRecord,
  ...keys: string[]
): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

/** Super-admin only on the server; a plain admin gets a 403. */
export async function adminGetFinance(): Promise<AdminFinance> {
  const data = asRecord(await authFetch<unknown>("/api/v1/admin/finance"));
  const source = asRecord(data.finance ?? data.totals ?? data);
  return {
    revenueIdr: pickNullableNumber(
      source,
      "revenue_idr",
      "gross_revenue_idr",
      "revenue",
    ),
    ordersPaid: pickNullableNumber(source, "orders_paid", "paid_orders"),
    refunds: pickNullableNumber(source, "refunds", "orders_refunded"),
    coinsSold: pickNullableNumber(source, "coins_sold"),
  };
}
