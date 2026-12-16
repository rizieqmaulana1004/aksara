"use client";

// Header chat entry with unread badge (polls, pauses when hidden).
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchChatUnreadCount } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

export function ChatBadgeLink({ icon }: { icon: React.ReactNode }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!user || user.role === "admin" || user.role === "super_admin") return;
    let cancelled = false;
    const load = () => {
      if (document.hidden) return;
      fetchChatUnreadCount()
        .then((n) => {
          if (!cancelled) setUnread(n);
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user]);

  if (!user || user.role === "admin" || user.role === "super_admin") return null;
  return (
    <Link
      href="/chat"
      aria-label={
        unread > 0 ? `${t["chat.title"]} (${unread})` : t["chat.title"]
      }
      title={t["chat.title"]}
      className="relative hidden min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-ink/70 transition-colors hover:bg-ink/[0.04] hover:text-ink dark:text-white/70 dark:hover:bg-white/[0.06] dark:hover:text-white min-[360px]:inline-flex"
    >
      {icon}
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 inline-flex min-h-[16px] min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold leading-none text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
