"use client";

// Admin entry point: platform dashboard (totals, series, queues,
// links) with coin-events / moderation / coin-orders / ledger
// sections in the URL (?section=), inside the shared AdminShell.
// Operations, hero, and users keep their own pages.

import { AdminDashboardClient } from "@/components/AdminDashboardClient";

export default function AdminPage() {
  return <AdminDashboardClient />;
}
