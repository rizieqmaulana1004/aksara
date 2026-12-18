"use client";

// Fanshub (Rizieq, 2026-12-18): reader comments on the
// author's works, moved from Studio Penulis tab Karya into
// Chat as its second tab. One card: book, comment, time,
// reply icon, like/comment totals. Real inbox data, existing
// reply and mark-read endpoints; totals from the analysis
// endpoint. Phone single-column list, table on sm+.

import { Fragment, useEffect, useState } from "react";
import {
  fetchAuthorComments,
  markAuthorCommentRead,
  replyToAuthorComment,
  type AuthorInboxComment,
} from "@/lib/api";
import { formatCount, useI18n } from "@/lib/i18n";
import { fetchNovelAnalysis, type NovelAnalysis } from "@/lib/studio";
import {
  clampPage,
  pageCount,
  pageSlice,
  paginationWindow,
} from "@/lib/writerStudio";

const REPLY_ICON = "M9 17l-5-5 5-5M4 12h9a7 7 0 0 1 7 7v1";

function ReplyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
    >
      <path d={REPLY_ICON} />
    </svg>
  );
}

function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  const pages = pageCount(total);
  if (pages <= 1) return null;
  const btn =
    "flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2 text-sm font-semibold tabular-nums transition disabled:opacity-35";
  const idle =
    "text-ink/70 hover:bg-ink/[0.04] dark:text-white/70 dark:hover:bg-white/[0.06]";
  return (
    <nav aria-label={t.wr2Fanshub} className="mt-3 flex flex-wrap items-center justify-center gap-1">
      <button type="button" aria-label={t.wr2PageFirst} disabled={page <= 1} onClick={() => onPage(1)} className={`${btn} ${idle}`}>
        «
      </button>
      <button type="button" aria-label={t.wr2PagePrev} disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${btn} ${idle}`}>
        ‹
      </button>
      {paginationWindow(page, pages).map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === page ? "page" : undefined}
          onClick={() => onPage(n)}
          className={`${btn} ${n === page ? "bg-ice-calm text-white dark:bg-ice dark:text-graphite" : idle}`}
        >
          {n}
        </button>
      ))}
      <button type="button" aria-label={t.wr2PageNext} disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${btn} ${idle}`}>
        ›
      </button>
      <button type="button" aria-label={t.wr2PageLast} disabled={page >= pages} onClick={() => onPage(pages)} className={`${btn} ${idle}`}>
        »
      </button>
    </nav>
  );
}

/** Relative time, short (Fanshub list). */
function relativeTime(iso: string, lang: "id" | "en"): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return lang === "id" ? "baru saja" : "just now";
  if (minutes < 60) return `${minutes} ${lang === "id" ? "mnt" : "min"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${lang === "id" ? "jam" : "h"}`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${lang === "id" ? "hari" : "d"}`;
  return new Date(iso).toLocaleDateString(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Fanshub (Maulana, 2026-12-17): one card with reader comments
 * on the author's works — book, comment, time, reply icon —
 * plus like/comment totals. Real inbox data, existing reply
 * and mark-read endpoints.
 */
export function FanshubPanel() {
  const { t, lang } = useI18n();
  const [analysis, setAnalysis] = useState<NovelAnalysis[]>([]);
  const [comments, setComments] = useState<AuthorInboxComment[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchNovelAnalysis()
      .then((rows) => {
        if (!cancelled) setAnalysis(rows);
      })
      .catch(() => {});
    fetchAuthorComments({ limit: 100 })
      .then((res) => {
        if (cancelled) return;
        setComments(res.comments);
        setUnread(res.unreadCount);
      })
      .catch(() => {
        if (!cancelled) setComments([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const totalLikes = analysis.reduce((sum, row) => sum + row.likes, 0);
  const totalComments = analysis.reduce((sum, row) => sum + row.comments, 0);
  const current = clampPage(page, comments?.length ?? 0);
  const visible = comments ? pageSlice(comments, current) : [];
  const sendReply = async (comment: AuthorInboxComment) => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    setError(false);
    try {
      const reply = await replyToAuthorComment(comment.id, draft.trim());
      setComments((prev) =>
        (prev ?? []).map((c) =>
          c.id === comment.id
            ? { ...c, replies: [...c.replies, reply], replyCount: c.replyCount + 1, isRead: true }
            : c,
        ),
      );
      if (!comment.isRead) setUnread((n) => Math.max(0, n - 1));
      setDraft("");
      setReplyTo(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const openReply = (comment: AuthorInboxComment) => {
    setReplyTo(replyTo === comment.id ? null : comment.id);
    setDraft("");
    setError(false);
    if (!comment.isRead) {
      void markAuthorCommentRead(comment.id).catch(() => {});
      setComments((prev) =>
        (prev ?? []).map((c) => (c.id === comment.id ? { ...c, isRead: true } : c)),
      );
      setUnread((n) => Math.max(0, n - 1));
    }
  };
  return (
    <div className="overflow-hidden rounded-2xl border aks-divider bg-white dark:bg-graphite-surface">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b aks-divider px-4 py-3">
        <span className="aks-meta tabular-nums">
          <strong className="text-ink dark:text-white">{`${t.wr2TotalLikes}: ${formatCount(totalLikes, lang)}`}</strong>
        </span>
        <span className="aks-meta tabular-nums">
          <strong className="text-ink dark:text-white">{`${t.wr2TotalComments}: ${formatCount(totalComments, lang)}`}</strong>
        </span>
        {unread > 0 && (
          <span className="aks-meta tabular-nums">
            <strong className="text-ice-deep dark:text-ice-bright">{`${t.wr2Unread}: ${formatCount(unread, lang)}`}</strong>
          </span>
        )}
      </div>
      {comments === null ? (
        <p className="aks-meta px-4 py-5">…</p>
      ) : comments.length === 0 ? (
        <p className="aks-meta px-4 py-5">{t.wr2NoComments}</p>
      ) : (
        <>
          <ul className="divide-y divide-ink/[0.07] dark:divide-white/[0.07] sm:hidden">
            {visible.map((comment) => (
              <li key={comment.id} className={comment.isRead ? "px-4 py-3" : "bg-ice-soft/60 px-4 py-3 dark:bg-ice/10"}>
                <div className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 grow">
                    <p className="truncate font-semibold text-ink/85 dark:text-white/85">{comment.author.displayName}</p>
                    <p className="mt-0.5 line-clamp-3 break-words text-sm text-ink/75 dark:text-white/75">{comment.body}</p>
                    {comment.replies.length > 0 && (
                      <p className="aks-meta mt-1 line-clamp-1">↳ {comment.replies[comment.replies.length - 1].body}</p>
                    )}
                    <p className="aks-meta mt-1 truncate">
                      {comment.novelTitle}
                      {comment.chapterNumber !== null ? ` · ${comment.chapterLabel} ${comment.chapterNumber}` : ""}
                      {` · ${relativeTime(comment.createdAt, lang)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReply(comment)}
                    aria-label={`${t.wr2Reply}: ${comment.author.displayName}`}
                    aria-expanded={replyTo === comment.id}
                    title={t.wr2Reply}
                    className="aks-icon-btn shrink-0 text-ice-deep dark:text-ice-bright"
                  >
                    <ReplyIcon />
                  </button>
                </div>
                {replyTo === comment.id && (
                  <div className="mt-2">
                    <div className="flex min-w-0 items-end gap-2">
                      <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder={t.wr2ReplyPlaceholder}
                        aria-label={t.wr2ReplyPlaceholder}
                        rows={2}
                        className="aks-input min-h-[44px] min-w-0 grow"
                      />
                      <button
                        type="button"
                        disabled={busy || !draft.trim()}
                        onClick={() => void sendReply(comment)}
                        className="aks-btn-primary min-h-[44px] shrink-0"
                      >
                        {t.wr2SendReply}
                      </button>
                    </div>
                    {error && (
                      <p role="alert" className="mt-2 text-sm font-semibold text-danger dark:text-danger-bright">
                        {t.wr2ReplyError}
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[520px] table-fixed text-left text-sm">
              <thead>
                <tr className="border-b aks-divider bg-ink/[0.02] dark:bg-white/[0.03]">
                  <th scope="col" className="w-[26%] px-4 py-2.5 font-semibold text-ink/60 dark:text-white/60">{t.wr2ColBook}</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold text-ink/60 dark:text-white/60">{t.wr2ColComment}</th>
                  <th scope="col" className="w-[76px] px-2 py-2.5 text-right font-semibold text-ink/60 dark:text-white/60">{t.wr2ColTime}</th>
                  <th scope="col" className="w-[52px] px-2 py-2.5">
                    <span className="sr-only">{t.wr2Reply}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
                {visible.map((comment) => (
                  <Fragment key={comment.id}>
                    <tr className={comment.isRead ? "" : "bg-ice-soft/60 dark:bg-ice/10"}>
                      <td className="min-w-0 px-4 py-2.5 align-top">
                        <span className="block truncate font-semibold text-ink dark:text-white">{comment.novelTitle}</span>
                        <span className="aks-meta block truncate">
                          {comment.chapterLabel}
                          {comment.chapterNumber !== null ? ` ${comment.chapterNumber}` : ""}
                        </span>
                      </td>
                      <td className="min-w-0 px-2 py-2.5 align-top">
                        <span className="block truncate font-semibold text-ink/80 dark:text-white/80">{comment.author.displayName}</span>
                        <span className="line-clamp-2 break-words text-ink/75 dark:text-white/75">{comment.body}</span>
                        {comment.replies.length > 0 && (
                          <span className="aks-meta mt-0.5 block line-clamp-1">
                            ↳ {comment.replies[comment.replies.length - 1].body}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right align-top tabular-nums text-ink/60 dark:text-white/60">
                        {relativeTime(comment.createdAt, lang)}
                      </td>
                      <td className="px-2 py-1.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => openReply(comment)}
                          aria-label={`${t.wr2Reply}: ${comment.author.displayName}`}
                          aria-expanded={replyTo === comment.id}
                          title={t.wr2Reply}
                          className="aks-icon-btn text-ice-deep dark:text-ice-bright"
                        >
                          <ReplyIcon />
                        </button>
                      </td>
                    </tr>
                    {replyTo === comment.id && (
                      <tr key={`${comment.id}-reply`}>
                        <td colSpan={4} className="px-4 py-3">
                          <div className="flex min-w-0 items-end gap-2">
                            <textarea
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              placeholder={t.wr2ReplyPlaceholder}
                              aria-label={t.wr2ReplyPlaceholder}
                              rows={2}
                              className="aks-input min-h-[44px] min-w-0 grow"
                            />
                            <button
                              type="button"
                              disabled={busy || !draft.trim()}
                              onClick={() => void sendReply(comment)}
                              className="aks-btn-primary min-h-[44px] shrink-0"
                            >
                              {t.wr2SendReply}
                            </button>
                          </div>
                          {error && (
                            <p role="alert" className="mt-2 text-sm font-semibold text-danger dark:text-danger-bright">
                              {t.wr2ReplyError}
                            </p>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-3">
            <Pagination page={current} total={comments.length} onPage={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
