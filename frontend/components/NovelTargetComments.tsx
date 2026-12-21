"use client";

// Editor comments per novel target (Rizieq, 2026-12-21): cover,
// synopsis, title, structure, outline, novel detail. The guest
// editor room mounts this in its Detail/Outline/Struktur sidebar
// sections; the author mounts the same panel in the novel manager
// and replies there. Server enforces author-or-active-editor;
// nobody edits the target through this panel.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createTargetComment,
  fetchTargetComments,
  replyToTargetComment,
  type NovelCommentTarget,
  type NovelTargetComment,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { SkeletonLines } from "@/components/LogoLoader";

export const TARGET_COMMENT_LABELS: Record<
  NovelCommentTarget,
  { id: string; en: string }
> = {
  title: { id: "Judul", en: "Title" },
  cover: { id: "Cover", en: "Cover" },
  synopsis: { id: "Sinopsis", en: "Synopsis" },
  detail: { id: "Detail Novel", en: "Novel Detail" },
  outline: { id: "Outline", en: "Outline" },
  structure: { id: "Struktur Konflik", en: "Conflict Structure" },
};

export function NovelTargetComments({
  slug,
  targets,
  currentUserId,
}: {
  slug: string;
  targets: NovelCommentTarget[];
  currentUserId: string;
}) {
  const { lang } = useI18n();
  const L = useCallback(
    (id: string, en: string) => (lang === "id" ? id : en),
    [lang],
  );
  const [comments, setComments] = useState<NovelTargetComment[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [drafts, setDrafts] = useState<Partial<Record<NovelCommentTarget, string>>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(() => {
    const seq = ++seqRef.current;
    setState("loading");
    fetchTargetComments(slug)
      .then((rows) => {
        if (seqRef.current !== seq) return;
        setComments(rows);
        setState("ready");
      })
      .catch(() => {
        if (seqRef.current === seq) setState("error");
      });
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (target: NovelCommentTarget) => {
    const body = (drafts[target] ?? "").trim();
    if (!body || busy) return;
    setBusy(`new:${target}`);
    setNotice(null);
    try {
      const created = await createTargetComment(slug, target, body);
      setComments((prev) => [...prev, created]);
      setDrafts((prev) => ({ ...prev, [target]: "" }));
    } catch {
      setNotice(L("Komentar gagal terkirim.", "Comment failed to send."));
    } finally {
      setBusy(null);
    }
  };

  const submitReply = async (comment: NovelTargetComment) => {
    const body = (replyDrafts[comment.id] ?? "").trim();
    if (!body || busy) return;
    setBusy(`reply:${comment.id}`);
    setNotice(null);
    try {
      const reply = await replyToTargetComment(comment.id, body);
      setComments((prev) =>
        prev.map((c) =>
          c.id === comment.id ? { ...c, replies: [...c.replies, reply] } : c,
        ),
      );
      setReplyDrafts((prev) => ({ ...prev, [comment.id]: "" }));
    } catch {
      setNotice(L("Balasan gagal terkirim.", "Reply failed to send."));
    } finally {
      setBusy(null);
    }
  };

  const dateLabel = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(lang === "id" ? "id-ID" : "en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const authorLine = (
    name: string,
    authorId: string,
    isNovelAuthor: boolean,
    iso: string,
  ) => (
    <p className="flex flex-wrap items-center gap-1.5 text-[13px] leading-5">
      <span className="font-semibold text-ink dark:text-white">
        {name || L("Tanpa nama", "Unnamed")}
        {authorId === currentUserId && (
          <span className="font-medium text-ink/45 dark:text-white/45">
            {` · ${L("Kamu", "You")}`}
          </span>
        )}
      </span>
      <span
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
          isNovelAuthor
            ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
            : "bg-ink/[0.05] text-ink/60 dark:bg-white/[0.07] dark:text-white/60"
        }`}
      >
        {isNovelAuthor ? L("Penulis", "Author") : "Editor"}
      </span>
      {dateLabel(iso) && (
        <span className="font-medium tabular-nums text-ink/45 dark:text-white/45">
          {dateLabel(iso)}
        </span>
      )}
    </p>
  );

  if (state === "loading") {
    return (
      <SkeletonLines
        label={L("Memuat komentar…", "Loading comments…")}
        lines={3}
      />
    );
  }
  if (state === "error") {
    return (
      <div>
        <p role="alert" className="text-sm font-semibold text-ink/80 dark:text-white/80">
          {L("Komentar gagal dimuat.", "Comments failed to load.")}
        </p>
        <button
          type="button"
          onClick={load}
          className="aks-btn-primary mt-3 !px-5 text-sm"
        >
          {L("Coba lagi", "Retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {notice && (
        <p
          role="alert"
          className="aks-popover rounded-[20px] border border-danger/25 bg-danger-soft/80 px-3.5 py-2.5 text-sm font-medium text-danger dark:border-danger-bright/30 dark:bg-danger/10 dark:text-danger-bright"
        >
          {notice}
        </p>
      )}
      {targets.map((target) => {
        const rows = comments.filter((c) => c.target === target);
        const label = TARGET_COMMENT_LABELS[target][lang];
        return (
          <section key={target} aria-label={`${L("Komentar", "Comments")} ${label}`}>
            <h3 className="aks-kicker">
              {`${L("Komentar", "Comments")} · ${label}`}
              {rows.length > 0 && (
                <span className="tabular-nums">{` · ${rows.length}`}</span>
              )}
            </h3>
            {rows.length === 0 ? (
              <p className="mt-2 text-sm font-medium text-ink/55 dark:text-white/55">
                {L("Belum ada komentar.", "No comments yet.")}
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {rows.map((comment) => (
                  <li
                    key={comment.id}
                    className="aks-fade-in rounded-[20px] border border-ink/10 bg-white/60 p-3.5 backdrop-blur dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    {authorLine(
                      comment.authorName,
                      comment.authorId,
                      comment.isNovelAuthor,
                      comment.createdAt,
                    )}
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-[1.6] text-ink/90 dark:text-white/90">
                      {comment.body}
                    </p>
                    {comment.replies.length > 0 && (
                      <ul className="mt-2.5 space-y-2.5 border-t border-ink/[0.08] pt-2.5 dark:border-white/10">
                        {comment.replies.map((reply) => (
                          <li key={reply.id} className="pl-3">
                            {authorLine(
                              reply.authorName,
                              reply.authorId,
                              reply.isNovelAuthor,
                              reply.createdAt,
                            )}
                            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-[1.6] text-ink/90 dark:text-white/90">
                              {reply.body}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-2.5 flex gap-1.5">
                      <input
                        value={replyDrafts[comment.id] ?? ""}
                        maxLength={2000}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [comment.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitReply(comment);
                          }
                        }}
                        placeholder={L("Balas…", "Reply…")}
                        aria-label={`${L("Balasan", "Reply")} ${label}`}
                        className="aks-input !mt-0 min-w-0 flex-1 text-sm"
                      />
                      <button
                        type="button"
                        disabled={
                          !(replyDrafts[comment.id] ?? "").trim() ||
                          busy === `reply:${comment.id}`
                        }
                        onClick={() => void submitReply(comment)}
                        className="aks-btn-primary shrink-0"
                      >
                        {L("Balas", "Reply")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex gap-1.5">
              <input
                value={drafts[target] ?? ""}
                maxLength={2000}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [target]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void submit(target);
                  }
                }}
                placeholder={L(
                  `Komentar soal ${label.toLowerCase()}…`,
                  `Comment on the ${label.toLowerCase()}…`,
                )}
                aria-label={`${L("Komentar", "Comment")} ${label}`}
                className="aks-input !mt-0 min-w-0 flex-1 text-sm"
              />
              <button
                type="button"
                disabled={!(drafts[target] ?? "").trim() || busy === `new:${target}`}
                onClick={() => void submit(target)}
                className="aks-btn-primary shrink-0"
              >
                {L("Kirim", "Send")}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
