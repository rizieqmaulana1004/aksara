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
