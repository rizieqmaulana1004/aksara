"use client";

// Admin entry point: the whole admin area is one side-panel shell
// (AdminShell) whose sections live in the URL, so /admin lands on the
// overview section instead of a separate card dashboard.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AdminGuard } from "@/components/AdminUi";
import { useI18n } from "@/lib/i18n";

function AdminEntry() {
  const { t } = useI18n();
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin/operations?section=overview");
  }, [router]);
  return (
    <div className="py-10" aria-busy="true">
      <p className="aks-kicker">{t.navAdmin}</p>
      <p className="mt-2 font-semibold text-ink/65 dark:text-white/65">
        {t.adminLoading}
      </p>
    </div>
  );
}

export default function AdminPage() {
  return (
    <AdminGuard>
      <AdminEntry />
    </AdminGuard>
  );
}
