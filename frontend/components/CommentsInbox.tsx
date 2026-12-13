"use client";

// Reader-comments inbox for authors (props-driven, no API calls):
// unread dot + filter, per-comment reply box, mark read / mark all read.

import { useMemo, useState } from "react";
import { formatCount, relativeTime, useI18n } from "@/lib/i18n";
import { StudioEmptyState, useStudio2Text } from "./StudioEmptyState";
import { PendingLink } from "./PendingLink";

export interface StudioInboxComment {
  id: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  body: string;
  createdAt: string;
  isRead: boolean;
  novelTitle?: string;
  /** e.g. "Bab 12" — parent formats label + number. */
  chapterLabel?: string;
  chapterTitle?: string;
  /** Quoted paragraph the comment hangs on, if paragraph-level. */
  paragraphExcerpt?: string;
  replyCount?: number;
  /** Deep link to the chapter + comment (reader highlights it). */
  href?: string;
}

export interface CommentsInboxProps {
  comments: StudioInboxComment[];
  onReply: (
    comment: StudioInboxComment,
    text: string,
  ) => void | Promise<void>;
  onMarkRead: (comment: StudioInboxComment) => void | Promise<void>;
  onMarkAllRead?: () => void | Promise<void>;
  /** Jump to the chapter/paragraph in context. */
  onOpenComment?: (comment: StudioInboxComment) => void;
}

export function CommentsInbox({
  comments,
  onReply,
  onMarkRead,
  onMarkAllRead,
  onOpenComment,
}: CommentsInboxProps) {
  const { t, lang } = useI18n();
  const s2 = useStudio2Text();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);

  const unreadCount = comments.filter((c) => !c.isRead).length;
  const visible = useMemo(
    () =>
      [...comments]
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .filter((c) => filter === "all" || !c.isRead),
    [comments, filter],
  );

  async function handleReply(comment: StudioInboxComment) {
    const text = (drafts[comment.id] ?? "").trim();
    if (!text) return;
    setSendingId(comment.id);
    setErrorId(null);
    try {
      await onReply(comment, text);
      setDrafts((prev) => ({ ...prev, [comment.id]: "" }));
      setReplyOpenId(null);
      setSentId(comment.id);
      if (!comment.isRead) void onMarkRead(comment);
    } catch {
      setErrorId(comment.id);
    } finally {
      setSendingId(null);
    }
  }

  const tabClass = (active: boolean) =>
    `min-h-[44px] rounded-full px-4 py-1.5 text-sm font-extrabold transition ${
      active
        ? "bg-ice text-navy-deeper"
        : "border border-ice-deep/25 bg-white text-navy hover:border-ice dark:border-white/20 dark:bg-graphite-surface dark:text-white"
    }`;

  return (
    <section
      className="aks-card p-5 sm:p-6"
      aria-label={s2("commentsInboxTitle", "Kotak Komentar", "Comments Inbox")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="aks-section-title !text-[20px] sm:!text-[22px]">
            {s2("commentsInboxTitle", "Kotak Komentar", "Comments Inbox")}
            {unreadCount > 0 && (
              <span className="ml-2 rounded-full bg-ice px-2.5 py-0.5 align-middle text-xs font-extrabold text-navy-deeper">
                {formatCount(unreadCount, lang)}
              </span>
            )}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {s2(
              "commentsInboxHint",
              "Komentar pembaca di semua novelmu. Balas langsung dari sini.",
              "Reader comments across all your novels. Reply right from here.",
            )}
          </p>
        </div>
        {onMarkAllRead && unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="aks-btn-secondary !min-h-[44px] !px-4 text-sm"
          >
            {s2("commentsMarkAllRead", "Tandai Semua Dibaca", "Mark All Read")}
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label={s2("commentsFilterLabel", "Saring komentar", "Filter comments")}>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "all"}
          onClick={() => setFilter("all")}
          className={tabClass(filter === "all")}
        >
          {s2("commentsFilterAll", "Semua", "All")} ({formatCount(comments.length, lang)})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "unread"}
          onClick={() => setFilter("unread")}
          className={tabClass(filter === "unread")}
        >
          {s2("commentsFilterUnread", "Belum Dibaca", "Unread")} ({formatCount(unreadCount, lang)})
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="mt-4">
          <StudioEmptyState
            compact
            variant="reading"
            title={
              filter === "unread"
                ? s2(
                    "commentsUnreadEmpty",
                    "Semua komentar sudah dibaca",
                    "All comments are read",
                  )
                : s2(
                    "commentsEmpty",
                    "Belum ada komentar pembaca",
                    "No reader comments yet",
                  )
            }
            hint={s2(
              "commentsEmptyHint",
              "Komentar baru akan muncul di sini begitu pembaca menuliskannya.",
              "New comments will land here as soon as readers write them.",
            )}
          />
        </div>
      ) : (
        <ul className="mt-4 grid gap-3">
          {visible.map((comment) => {
            const replyOpen = replyOpenId === comment.id;
            const draft = drafts[comment.id] ?? "";
            const sending = sendingId === comment.id;
            const context = [
              comment.novelTitle,
              [comment.chapterLabel, comment.chapterTitle]
                .filter(Boolean)
                .join(" — ") || undefined,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={comment.id}
                className={`rounded-2xl border px-4 py-3.5 ${
                  comment.isRead
                    ? "border-ice-deep/15 dark:border-white/10"
                    : "border-ice bg-ice-soft/50 dark:bg-ice/10"
                }`}
              >
                <div className="flex items-start gap-3">
                  {comment.authorAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={comment.authorAvatarUrl}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ice font-display text-base font-extrabold text-navy-deeper"
                    >
                      {comment.authorName.charAt(0).toUpperCase() || "?"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-navy dark:text-white">
                      {!comment.isRead && (
                        <span
                          role="img"
                          aria-label={s2("commentUnread", "Belum dibaca", "Unread")}
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-ice"
                        />
                      )}
                      <span className="truncate">{comment.authorName}</span>
                      <span className="text-sm font-semibold text-ink/50 dark:text-white/50">
                        {relativeTime(comment.createdAt, lang)}
                      </span>
                    </p>
                    {context && (
                      <p className="break-words text-sm font-semibold leading-snug text-ice-deep dark:text-ice-bright">
                        {context}
                      </p>
                    )}
                    {comment.paragraphExcerpt && (
                      <blockquote className="mt-2 border-l-4 border-ice pl-3 text-sm italic leading-relaxed text-ink/70 dark:text-white/70">
                        {comment.paragraphExcerpt}
                      </blockquote>
                    )}
                    <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-ink/90 dark:text-white/90">
                      {comment.body}
                    </p>
                    {sentId === comment.id && !replyOpen && (
                      <p className="mt-2 text-sm font-bold text-ice-deep dark:text-ice-bright">
                        {s2("commentReplySent", "Balasan terkirim.", "Reply sent.")}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        aria-expanded={replyOpen}
                        onClick={() => {
                          setReplyOpenId(replyOpen ? null : comment.id);
                          setSentId(null);
                        }}
                        className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                      >
                        {s2("commentReply", "Balas", "Reply")}
                        {comment.replyCount != null && comment.replyCount > 0
                          ? ` (${formatCount(comment.replyCount, lang)})`
                          : ""}
                      </button>
                      {!comment.isRead && (
                        <button
                          type="button"
                          onClick={() => void onMarkRead(comment)}
                          className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                        >
                          {s2("commentMarkRead", "Tandai Dibaca", "Mark Read")}
                        </button>
                      )}
                      {comment.href ? (
                        <PendingLink
                          href={comment.href}
                          className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                        >
                          {s2("commentOpenContext", "Lihat di Bab", "View in Chapter")}
                        </PendingLink>
                      ) : onOpenComment ? (
                        <button
                          type="button"
                          onClick={() => onOpenComment(comment)}
                          className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                        >
                          {s2("commentOpenContext", "Lihat di Bab", "View in Chapter")}
                        </button>
                      ) : null}
                    </div>
                    {replyOpen && (
                      <div className="mt-3">
                        <label className="sr-only" htmlFor={`reply-${comment.id}`}>
                          {s2(
                            "commentReplyLabel",
                            "Balasan untuk {name}",
                            "Reply to {name}",
                            { name: comment.authorName },
                          )}
                        </label>
                        <textarea
                          id={`reply-${comment.id}`}
                          className="aks-input min-h-[88px] resize-y leading-relaxed"
                          value={draft}
                          maxLength={2000}
                          placeholder={s2(
                            "commentReplyPlaceholder",
                            "Tulis balasanmu…",
                            "Write your reply…",
                          )}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [comment.id]: e.target.value,
                            }))
                          }
                        />
                        {errorId === comment.id && (
                          <p role="alert" className="mt-2 text-sm font-semibold text-red-700 dark:text-red-300">
                            {s2(
                              "commentReplyError",
                              "Balasan gagal terkirim. Coba lagi.",
                              "Reply failed to send. Try again.",
                            )}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={sending || draft.trim().length === 0}
                            onClick={() => void handleReply(comment)}
                            className="aks-btn-primary !min-h-[44px] !px-4 !py-1.5 text-sm"
                          >
                            {sending ? t.postingComment : t.postComment}
                          </button>
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => setReplyOpenId(null)}
                            className="aks-btn-secondary !min-h-[44px] !px-4 !py-1.5 text-sm"
                          >
                            {t.studioCancel}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
