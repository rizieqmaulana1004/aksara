"use client";

// Notification bell: unread badge, dropdown list with deep links,
// mark-all-read, and per-category preferences. Polls lightly while
// signed in; copy comes from i18n templates keyed by event kind.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchNotificationPreferences,
  fetchNotifications,
  markNotificationsRead,
  updateNotificationPreference,
  type AppNotification,
  type NotificationCategory,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { relativeTime, useI18n } from "@/lib/i18n";

const CATEGORIES: NotificationCategory[] = [
  "comments",
  "contracts",
  "marketplace",
  "fanfic",
  "suggestions",
  "cover",
  "audiobook",
  "system",
];

export function NotificationBell({ icon }: { icon: React.ReactNode }) {
  const { t, lang } = useI18n();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<Record<NotificationCategory, boolean> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const data = await fetchNotifications();
      setItems(data.notifications);
      setUnread(data.unreadCount);
    } catch {
      // Bell stays quiet on transient API failure.
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    if (!user) return;
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [refresh, user]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  const labelFor = (n: AppNotification): string => {
    const templates: Record<string, string> = {
      comment_new: t.notifCommentNew,
      bid_new: t.notifBidNew,
      contract_started: t.notifContractStarted,
      milestone_delivered: t.notifMilestoneDelivered,
      milestone_accepted: t.notifMilestoneAccepted,
      milestone_rejected: t.notifMilestoneRejected,
      contract_completed: t.notifContractCompleted,
      contract_cancelled: t.notifContractCancelled,
      contract_disputed: t.notifContractDisputed,
      audio_delivered: t.notifAudioDelivered,
      audio_accepted: t.notifAudioAccepted,
      audio_revision: t.notifAudioRevision,
      contract_message: t.notifContractMessage,
      cover_delivered: t.notifCoverDelivered,
      cover_revision_requested: t.notifCoverRevisionRequested,
      suggestion_new: t.notifSuggestionNew,
      dispute_resolved: t.notifDisputeResolved,
      job_alert: t.notifJobAlert,
      rating_new: t.notifRatingNew,
      chapter_new: t.notifChapterNew,
      fanfic_offer_new: t.notifFanficOfferNew,
      fanfic_offer_accepted: t.notifFanficOfferAccepted,
      fanfic_offer_rejected: t.notifFanficOfferRejected,
      fanfic_offer_countered: t.notifFanficOfferCountered,
      retainer_failed: t.notifRetainerFailed,
    };
    const template = templates[n.kind] ?? t.notifGeneric;
    return template
      .replace("{actor}", n.payload.actor_name ?? "—")
      .replace("{novel}", n.payload.novel_title ?? "—")
      .replace("{chapter}", String(n.payload.chapter_number ?? "—"));
  };

  const categoryLabel = (category: NotificationCategory): string => {
    const labels: Record<NotificationCategory, string> = {
      comments: t.notifCatComments,
      contracts: t.notifCatContracts,
      marketplace: t.notifCatMarketplace,
      fanfic: t.notifCatFanfic,
      suggestions: t.notifCatSuggestions,
      cover: t.notifCatCover,
      audiobook: t.notifCatAudiobook,
      chapters: t.notifCatChapters,
      system: t.notifCatSystem,
    };
    return labels[category];
  };

  const togglePrefs = async () => {
    setShowPrefs((prev) => !prev);
    if (!prefs) {
      try {
        setPrefs(await fetchNotificationPreferences());
      } catch {
        // Keep the panel usable; toggles retry on next open.
      }
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          void refresh();
        }}
        aria-label={t.notifications}
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative grid min-h-[44px] min-w-[44px] place-items-center rounded-full text-ink/70 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
      >
        {icon}
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-ice-deep px-1 text-[10px] font-extrabold tabular-nums text-white dark:bg-ice-bright dark:text-graphite">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t.notifications}
          className="aks-dropdown aks-menu-panel fixed inset-x-3 top-[60px] z-50 w-auto rounded-[10px] bg-white p-2 shadow-card ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15 sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[340px] sm:max-w-[calc(100vw-32px)]"
        >
          <div className="flex items-center justify-between px-3 pb-1 pt-2">
            <p className="text-sm font-extrabold text-ink dark:text-white">
              {t.notifications}
            </p>
            <div className="flex gap-1">
              {unread > 0 && (
                <button
                  type="button"
                  className="min-h-[36px] rounded-full px-2 text-xs font-bold text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
                  onClick={async () => {
                    setUnread(await markNotificationsRead("all"));
                    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
                  }}
                >
                  {t.notifMarkAllRead}
                </button>
              )}
              <button
                type="button"
                aria-expanded={showPrefs}
                className="min-h-[36px] rounded-full px-2 text-xs font-bold text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
                onClick={() => void togglePrefs()}
              >
                {t.notifPreferences}
              </button>
            </div>
          </div>

          {showPrefs && prefs && (
            <ul className="border-b border-ice-deep/10 px-3 py-2 dark:border-white/10">
              {CATEGORIES.map((category) => (
                <li key={category}>
                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-ink dark:text-white">
                    {categoryLabel(category)}
                    <input
                      type="checkbox"
                      checked={prefs[category]}
                      onChange={async (event) => {
                        const enabled = event.target.checked;
                        setPrefs((prev) =>
                          prev ? { ...prev, [category]: enabled } : prev,
                        );
                        try {
                          await updateNotificationPreference(category, enabled);
                        } catch {
                          setPrefs((prev) =>
                            prev ? { ...prev, [category]: !enabled } : prev,
                          );
                        }
                      }}
                      className="h-5 w-5 accent-[#0369a1]"
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}

          {items.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-8 text-center">
              <p className="text-sm font-bold text-ink dark:text-white">
                {t.notifEmpty}
              </p>
              <p className="mt-1 text-[13px] font-medium text-ink/60 dark:text-white/60">
                {t.notifEmptyHint}
              </p>
            </div>
          ) : (
            <ul className="max-h-[380px] overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href || "/studio"}
                    onClick={async () => {
                      setOpen(false);
                      if (!n.read) {
                        setUnread(await markNotificationsRead([n.id]));
                        setItems((prev) =>
                          prev.map((item) =>
                            item.id === n.id ? { ...item, read: true } : item,
                          ),
                        );
                      }
                    }}
                    className={`flex min-h-[48px] items-start gap-2 rounded-lg px-3 py-2.5 text-sm transition hover:bg-ice-soft dark:hover:bg-white/5 ${
                      n.read
                        ? "font-medium text-ink/65 dark:text-white/65"
                        : "font-bold text-ink dark:text-white"
                    }`}
                  >
                    {!n.read && (
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ice-deep dark:bg-ice-bright"
                      />
                    )}
                    <span className="min-w-0 flex-1 break-words">
                      {labelFor(n)}
                      <span
                        className="block text-xs font-medium text-ink/45 dark:text-white/45"
                        title={new Intl.DateTimeFormat(
                          lang === "id" ? "id-ID" : "en-US",
                          { dateStyle: "medium", timeStyle: "short" },
                        ).format(new Date(n.createdAt))}
                      >
                        {relativeTime(n.createdAt, lang)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
