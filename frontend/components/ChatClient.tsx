"use client";

// Chat (Maulana, 2026-12-16): inbox + thread, WA-like bubbles.
// User mode: support (admin) + direct reader/creator threads.
// Admin mode: support inbox from the console + chat reports.
// Polling keeps it fresh without websockets (10s thread, 15s inbox).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  adminFetchChatReports,
  adminResolveChatReport,
  adminSetChatStatus,
  blockChatUser,
  fetchChatConversations,
  fetchChatMessages,
  reportChatConversation,
  sendChatMessage,
  startSupportChat,
  unblockChatUser,
  type ChatConversation,
  type ChatMessage,
  type ChatReport,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

function timeLabel(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    ...(sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short" }),
  }).format(d);
}

function Avatar({ name, url }: { name: string; url?: string | null }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ice-soft font-reader text-lg font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export function ChatClient({ admin = false }: { admin?: boolean }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("c");

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Older pages loaded on demand; the 10s poll only refreshes the
  // newest page, so history lives separately and is merged for
  // display (deduped by id).
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const olderRef = useRef<ChatMessage[]>([]);
  olderRef.current = older;
  const [active, setActive] = useState<ChatConversation | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reports, setReports] = useState<ChatReport[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadInbox = useCallback(async () => {
    try {
      setConversations(await fetchChatConversations(admin));
    } catch {
      // Keep the last good inbox; polling retries.
    }
  }, [admin]);

  const loadThread = useCallback(
    async (id: string) => {
      try {
        const { conversation, messages: msgs, hasMore: more } =
          await fetchChatMessages(id, admin);
        if (olderRef.current.length === 0) setHasMore(more);
        setActive((prev) => {
          const fromInbox = conversations.find((c) => c.id === id);
          return {
            ...conversation,
            peer: conversation.peer ?? fromInbox?.peer ?? prev?.peer ?? null,
            blockedByMe: fromInbox?.blockedByMe ?? prev?.blockedByMe ?? false,
            blockedMe: fromInbox?.blockedMe ?? prev?.blockedMe ?? false,
          };
        });
        setMessages(msgs);
      } catch {
        setError(t.errNotFound);
      }
    },
    // conversations intentionally read fresh via inbox poll
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [admin, t],
  );

  useEffect(() => {
    void loadInbox();
    const timer = window.setInterval(() => void loadInbox(), 15000);
    return () => window.clearInterval(timer);
  }, [loadInbox]);

  useEffect(() => {
    setOlder([]);
    setHasMore(false);
    if (!selectedId) {
      setActive(null);
      setMessages([]);
      return;
    }
    void loadThread(selectedId);
    const timer = window.setInterval(() => void loadThread(selectedId), 10000);
    return () => window.clearInterval(timer);
  }, [selectedId, loadThread]);

  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [lastMessageId, selectedId]);

  const visibleMessages = (() => {
    const seen = new Set<string>();
    return [...older, ...messages].filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  })();

  async function loadOlder() {
    const first = visibleMessages[0];
    if (!selectedId || !first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const { messages: page, hasMore: more } = await fetchChatMessages(
        selectedId,
        admin,
        `${first.createdAt}|${first.id}`,
      );
      setOlder((prev) => [...page, ...prev]);
      setHasMore(more);
    } catch {
      // Keep the button; the reader can retry.
    } finally {
      setLoadingOlder(false);
    }
  }

  useEffect(() => {
    if (!admin) return;
    adminFetchChatReports().then(setReports).catch(() => setReports([]));
  }, [admin]);

  const select = (id: string | null) => {
    setMenuOpen(false);
    setError(null);
    setNotice(null);
    router.replace(id ? `${admin ? "/admin/chat" : "/chat"}?c=${id}` : admin ? "/admin/chat" : "/chat");
  };

  async function openSupport() {
    try {
      const conv = await startSupportChat();
      await loadInbox();
      select(conv.id);
    } catch {
      setError("Chat");
    }
  }

  async function onSend() {
    const body = draft.trim();
    if (!body || !selectedId || sending) return;
    setSending(true);
    setError(null);
    try {
      const msg = await sendChatMessage(selectedId, body, admin);
      setMessages((prev) => [...prev, msg]);
      setDraft("");
      void loadInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  const peerName = (c: ChatConversation) =>
    c.kind === "support" && !admin
      ? t["chat.support"]
      : (c.peer?.displayName ?? t["chat.support"]);

  const blocked = Boolean(active?.blockedByMe || active?.blockedMe);
  const closed = active?.status === "closed" && !admin;

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* Inbox */}
      <section
        aria-label={t["chat.title"]}
        className={`${selectedId ? "hidden lg:block" : ""} aks-card overflow-hidden`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-ink/[0.07] px-4 py-3 dark:border-white/[0.07]">
          <h2 className="aks-h3">{t["chat.title"]}</h2>
          {!admin && (
            <button type="button" onClick={() => void openSupport()} className="aks-btn-primary px-3 py-1.5 text-sm">
              {t["chat.newSupport"]}
            </button>
          )}
        </div>
        {conversations.length === 0 ? (
          <div className="px-4 py-8">
            <p className="aks-empty-title">{t["chat.empty"]}</p>
            <p className="aks-empty-sub">{t["chat.emptySub"]}</p>
          </div>
        ) : (
          <ul className="divide-y divide-ink/[0.05] dark:divide-white/[0.05]">
            {conversations.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => select(c.id)}
                  aria-current={selectedId === c.id ? "true" : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03] dark:hover:bg-white/[0.04] ${
                    selectedId === c.id ? "bg-ice-soft/60 dark:bg-ice/10" : ""
                  }`}
                >
                  <Avatar name={peerName(c)} url={c.peer?.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink dark:text-white">
                        {`${peerName(c)} `}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-ink/45 dark:text-white/45">
                        {timeLabel(c.lastMessageAt, lang)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13px] text-ink/60 dark:text-white/60">
                        {`${c.lastBody
                          ? `${c.lastFromMe ? `${t["chat.you"]}: ` : ""}${c.lastBody}`
                          : c.kind === "support"
                            ? t["chat.supportSub"]
                            : ""} `}
                      </span>
                      {c.unreadCount > 0 && (
                        <span className="inline-flex min-h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-ice-deep px-1 text-[10px] font-bold text-white">
                          {c.unreadCount > 99 ? "99+" : c.unreadCount}
                        </span>
                      )}
                    </span>
                    {c.peer && c.kind === "direct" && (
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-ice-deep/70 dark:text-ice-bright/70">
                        {c.peer.classification === "creator"
                          ? t["chat.creator"]
                          : t["chat.reader"]}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {admin && (
          <div className="border-t border-ink/[0.07] px-4 py-3 dark:border-white/[0.07]">
            <h3 className="text-sm font-bold text-ink dark:text-white">
              {t["chat.reports"]}
            </h3>
            {reports.length === 0 ? (
              <p className="aks-meta mt-1">{t["chat.noReports"]}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {reports.slice(0, 10).map((rep) => (
                  <li key={rep.id} className="rounded-lg border border-ink/[0.07] p-2.5 dark:border-white/[0.07]">
                    <p className="text-[13px] text-ink dark:text-white">
                      <strong>{rep.reporterName}</strong> → <strong>{rep.reportedName}</strong>
                    </p>
                    <p className="aks-meta mt-0.5 break-words">{rep.reason}</p>
                    {rep.status === "open" ? (
                      <span className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          className="aks-pill"
                          onClick={() =>
                            void adminResolveChatReport(rep.id, "actioned").then(() =>
                              setReports((prev) =>
                                prev.map((x) => (x.id === rep.id ? { ...x, status: "actioned" } : x)),
                              ),
                            )
                          }
                        >
                          {t["chat.actioned"]}
                        </button>
                        <button
                          type="button"
                          className="aks-pill"
                          onClick={() =>
                            void adminResolveChatReport(rep.id, "dismissed").then(() =>
                              setReports((prev) =>
                                prev.map((x) => (x.id === rep.id ? { ...x, status: "dismissed" } : x)),
                              ),
                            )
                          }
                        >
                          {t["chat.dismiss"]}
                        </button>
                      </span>
                    ) : (
                      <span className="aks-meta">{rep.status}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Thread */}
      <section
        aria-label={active ? peerName(active) : t["chat.title"]}
        className={`${selectedId ? "" : "hidden lg:flex"} aks-card flex min-h-[60dvh] flex-col overflow-hidden`}
      >
        {!active ? (
          <div className="flex flex-1 items-center justify-center px-6 py-16">
            <p className="aks-meta">{t["chat.pickThread"]}</p>
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-ink/[0.07] px-4 py-3 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => select(null)}
                aria-label={t.menuClose}
                className="aks-icon-btn lg:hidden"
              >
                ←
              </button>
              <Avatar name={peerName(active)} url={active.peer?.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink dark:text-white">
                  {peerName(active)}
                </p>
                <p className="aks-meta truncate">
                  {active.kind === "support" && !admin
                    ? t["chat.supportSub"]
                    : active.peer?.classification === "creator"
                      ? t["chat.creator"]
                      : active.peer
                        ? t["chat.reader"]
                        : ""}
                </p>
              </div>
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="aks-icon-btn"
                >
                  ⋯
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-20 mt-1 w-52 rounded-lg border border-ink/10 bg-white p-1.5 shadow-lg dark:border-white/10 dark:bg-graphite-surface"
                  >
                    {admin && active.kind === "support" && (
                      <button
                        type="button"
                        role="menuitem"
                        className="flex min-h-[40px] w-full items-center rounded-md px-3 text-left text-sm font-semibold text-ink hover:bg-ink/[0.04] dark:text-white dark:hover:bg-white/[0.06]"
                        onClick={() => {
                          const next = active.status === "closed" ? "open" : "closed";
                          void adminSetChatStatus(active.id, next).then(() => {
                            setActive({ ...active, status: next });
                            setMenuOpen(false);
                            void loadInbox();
                          });
                        }}
                      >
                        {active.status === "closed"
                          ? t["chat.reopenThread"]
                          : t["chat.closeThread"]}
                      </button>
                    )}
                    {!admin && active.peer && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          className="flex min-h-[40px] w-full items-center rounded-md px-3 text-left text-sm font-semibold text-ink hover:bg-ink/[0.04] dark:text-white dark:hover:bg-white/[0.06]"
                          onClick={() => {
                            const peerId = active.peer!.id;
                            const action = active.blockedByMe
                              ? unblockChatUser(peerId)
                              : blockChatUser(peerId);
                            void action.then(() => {
                              setActive({
                                ...active,
                                blockedByMe: !active.blockedByMe,
                              });
                              setMenuOpen(false);
                              void loadInbox();
                            });
                          }}
                        >
                          {active.blockedByMe ? t["chat.unblock"] : t["chat.block"]}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="flex min-h-[40px] w-full items-center rounded-md px-3 text-left text-sm font-semibold text-ink hover:bg-ink/[0.04] dark:text-white dark:hover:bg-white/[0.06]"
                          onClick={() => {
                            const reason = window.prompt(t["chat.reportReason"]);
                            if (!reason?.trim()) return;
                            void reportChatConversation(active.id, reason.trim()).then(() => {
                              setNotice(t["chat.reportSent"]);
                              setMenuOpen(false);
                            });
                          }}
                        >
                          {t["chat.report"]}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto bg-ice-soft/30 px-3 py-4 dark:bg-black/20 sm:px-5">
              <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
                {hasMore && (
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void loadOlder()}
                    className="aks-btn-secondary mx-auto mb-2 min-h-[40px] px-4 text-sm"
                  >
                    {loadingOlder
                      ? t.submitting
                      : lang === "id"
                        ? "Muat pesan lama"
                        : "Load older messages"}
                  </button>
                )}
                {visibleMessages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`relative max-w-[82%] px-3 py-2 shadow-sm sm:max-w-[70%] ${
                          mine
                            ? "rounded-2xl rounded-br-sm bg-ice-deep text-white"
                            : "rounded-2xl rounded-bl-sm bg-white text-ink dark:bg-graphite-surface dark:text-white"
                        }`}
                      >
                        {!mine && (active.kind === "support" || m.senderIsStaff) && (
                          <p className="mb-0.5 text-[11px] font-bold text-ice-deep dark:text-ice-bright">
                            {m.senderIsStaff ? t["chat.support"] : m.senderName}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                          {m.body}
                        </p>
                        <p
                          className={`mt-0.5 text-right text-[10px] tabular-nums ${
                            mine ? "text-white/70" : "text-ink/40 dark:text-white/40"
                          }`}
                        >
                          {timeLabel(m.createdAt, lang)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
            </div>

            {notice && (
              <p role="status" className="border-t border-ink/[0.07] px-4 py-2 text-sm text-ice-deep dark:border-white/[0.07] dark:text-ice-bright">
                {notice}
              </p>
            )}
            {error && (
              <p role="alert" className="border-t border-ink/[0.07] px-4 py-2 text-sm text-danger dark:border-white/[0.07]">
                {error}
              </p>
            )}

            {blocked || closed ? (
              <p className="border-t border-ink/[0.07] px-4 py-3.5 text-center text-sm text-ink/60 dark:border-white/[0.07] dark:text-white/60">
                {closed
                  ? t["chat.closed"]
                  : active.blockedByMe
                    ? t["chat.blockedNote"]
                    : t["chat.blockedMeNote"]}
              </p>
            ) : (
              <form
                className="flex items-end gap-2 border-t border-ink/[0.07] px-3 py-3 dark:border-white/[0.07]"
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSend();
                }}
              >
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void onSend();
                    }
                  }}
                  rows={1}
                  maxLength={2000}
                  placeholder={t["chat.placeholder"]}
                  aria-label={t["chat.placeholder"]}
                  className="aks-input max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl px-4 py-2.5"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="aks-btn-primary min-h-[44px] shrink-0 rounded-full px-5"
                >
                  {t["chat.send"]}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
