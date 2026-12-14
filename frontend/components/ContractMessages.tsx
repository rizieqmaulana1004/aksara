"use client";

// In-contract message thread (append-only, dispute evidence).

import { useCallback, useEffect, useState } from "react";
import { relativeTime, useI18n } from "@/lib/i18n";
import {
  fetchContractMessages,
  sendContractMessage,
  type ContractMessage,
} from "@/lib/marketplace";
import { inputClass, primaryButtonClass } from "./MarketplaceUi";

export function ContractMessages({
  contractId,
  currentUserId,
}: {
  contractId: string;
  currentUserId: string;
}) {
  const { t, lang } = useI18n();
  const [messages, setMessages] = useState<ContractMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setMessages(await fetchContractMessages(contractId));
    } catch {
      // Thread stays as-is on transient failure.
    }
  }, [contractId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSend() {
    if (!draft.trim()) return;
    setBusy(true);
    try {
      await sendContractMessage(contractId, draft.trim());
      setDraft("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 aks-card p-6 sm:p-7">
      <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
        {t.ctMessagesTitle}
      </h2>
      {messages.length === 0 ? (
        <p className="mt-3 text-ink/60 dark:text-white/60">{t.ctNoMessages}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {messages.map((message) => {
            const mine = message.senderId === currentUserId;
            return (
              <li
                key={message.id}
                className={`max-w-[85%] rounded-2xl p-3 ${
                  mine
                    ? "ml-auto bg-ice-deep text-white dark:bg-ice-bright dark:text-graphite"
                    : "bg-ice-soft/70 text-ink dark:bg-white/5 dark:text-white"
                }`}
              >
                <p className="text-xs font-extrabold opacity-75">
                  {`${message.senderName} · ${relativeTime(message.createdAt, lang)}`}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm font-medium">
                  {message.body}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void onSend();
          }}
          placeholder={t.ctMessagePlaceholder}
          aria-label={t.ctMessagesTitle}
          className={`${inputClass} min-w-0 flex-1 basis-56`}
        />
        <button
          type="button"
          disabled={busy || !draft.trim()}
          onClick={() => void onSend()}
          className={primaryButtonClass}
        >
          {busy ? t.submitting : t.ctMessageSend}
        </button>
      </div>
    </section>
  );
}
