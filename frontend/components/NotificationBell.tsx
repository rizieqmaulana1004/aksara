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
import { useStudioHost } from "@/components/useStudioHost";
import { relativeTime, useI18n } from "@/lib/i18n";
import { notificationHref } from "@/lib/notificationHref";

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
  const { href: creatorHref } = useStudioHost();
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
      comment_reply: t.notifCommentReply,
      // Profile gifts carry no novel — the novel template would
      // hang on "…untuk" with nothing after it.
      gift_received:
        n.payload.novel_title || n.payload.novel_slug
          ? t.notifGiftReceived
          : t.notifGiftReceivedProfile,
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
      editor_review_submitted: t.notifEditorReviewSubmitted,
      editor_review_accepted: t.notifEditorReviewAccepted,
      editor_review_revision: t.notifEditorReviewRevision,
      cover_sketch_submitted: t.notifCoverSketchSubmitted,
      cover_sketch_revision: t.notifCoverSketchRevision,
      cover_sketch_approved: t.notifCoverSketchApproved,
      cover_accepted: t.notifCoverAccepted,
      contract_extension: t.notifContractExtension,
      contract_extension_decided: t.notifContractExtensionDecided,
      cover_delivered: t.notifCoverDelivered,
      cover_revision_requested: t.notifCoverRevisionRequested,
      suggestion_new: t.notifSuggestionNew,
      dispute_resolved: t.notifDisputeResolved,
      job_alert: t.notifJobAlert,
      talent_invited: t.notifTalentInvited,
      rating_new: t.notifRatingNew,
      chapter_new: t.notifChapterNew,
      fanfic_offer_new: t.notifFanficOfferNew,
      fanfic_offer_accepted: t.notifFanficOfferAccepted,
      fanfic_offer_rejected: t.notifFanficOfferRejected,
      fanfic_offer_countered: t.notifFanficOfferCountered,
      retainer_failed: t.notifRetainerFailed,
      // Staff-action kinds (abuse.go / plagiarism.go): the reason
      // staff recorded travels in payload.message / payload.reason.
      abuse_warning: t.notifAbuseWarning,
      coins_clawed_back: t.notifCoinsClawedBack,
      content_takedown: t.notifContentTakedown,
      account_suspended: t.notifAccountSuspended,
      plagiarism_confirmed: t.notifPlagiarismConfirmed,
      plagiarism_redirect: t.notifPlagiarismRedirect,
      plagiarism_takedown: t.notifPlagiarismTakedown,
      plagiarism_claim_rejected: t.notifPlagiarismClaimRejected,
    };
    const template = templates[n.kind] ?? t.notifGeneric;
    const message = n.payload.message ?? n.payload.reason ?? "";
    const amount =
      n.payload.amount ?? n.payload.redirected_coins ?? undefined;
    const until = n.payload.suspended_until
      ? new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(n.payload.suspended_until))
      : "—";
    return template
      .replace("{actor}", n.payload.actor_name ?? "—")
      .replace(
        "{novel}",
        n.payload.novel_title ?? n.payload.novel_slug ?? "—",
      )
      .replace("{chapter}", String(n.payload.chapter_number ?? "—"))
      .replace("{amount}", amount === undefined ? "—" : String(amount))
      .replace("{until}", until)
      .replace("{message}", message)
      .replace(/:\s*$/, "")
      .trim();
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
        className="aks-icon-btn relative h-10 w-10 sm:h-11 sm:w-11"
      >
        {icon}
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-white dark:ring-graphite">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t.notifications}
          className="aks-dropdown aks-menu-panel fixed inset-x-3 top-[60px] z-popover w-auto rounded-lg border border-ink/10 bg-white p-1.5 shadow-lift dark:border-white/10 dark:bg-graphite-surface sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[340px] sm:max-w-[calc(100vw-32px)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ink/[0.08] px-2.5 py-2 dark:border-white/10">
            <p className="text-sm font-semibold text-ink dark:text-white">
              {t.notifications}
            </p>
            <div className="flex gap-1">
              {unread > 0 && (
                <button
                  type="button"
                  className="min-h-[40px] rounded-md px-2.5 text-[13px] font-semibold text-ice-deep transition-colors hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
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
                className="min-h-[40px] rounded-md px-2.5 text-[13px] font-semibold text-ice-deep transition-colors hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
                onClick={() => void togglePrefs()}
              >
                {t.notifPreferences}
              </button>
            </div>
          </div>

          {showPrefs && prefs && (
            <ul className="border-b border-ink/[0.08] px-2.5 py-1.5 dark:border-white/10">
              {CATEGORIES.map((category) => (
                <li key={category}>
                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 rounded-md px-1 text-sm font-medium text-ink transition-colors hover:bg-ink/[0.03] dark:text-white dark:hover:bg-white/[0.04]">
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
                      className="h-[18px] w-[18px] shrink-0 accent-ice-deep"
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}

          {items.length === 0 ? (
            <div className="px-3 py-7 text-left">
              <p className="font-reader text-[17px] font-semibold text-ink dark:text-white">
                {t.notifEmpty}
              </p>
              <p className="mt-1 max-w-[32ch] text-[13px] leading-5 text-ink/55 dark:text-white/55">
                {t.notifEmptyHint}
              </p>
            </div>
          ) : (
            <ul className="max-h-[380px] overflow-y-auto py-1">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={creatorHref(notificationHref(n))}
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
                    className={`flex items-start gap-2.5 rounded-md px-2.5 py-2 text-sm leading-5 transition-colors hover:bg-ink/[0.04] dark:hover:bg-white/[0.06] ${
                      n.read
                        ? "font-medium text-ink/65 dark:text-white/65"
                        : "font-semibold text-ink dark:text-white"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${
                        n.read ? "bg-transparent" : "bg-ice-calm dark:bg-ice"
                      }`}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {`${labelFor(n)} `}
                      <span
                        className="mt-0.5 block text-xs font-normal text-ink/50 dark:text-white/50"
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
