"use client";

// Reader -> author coin gift (hadiah koin). Amount is chosen by the reader but
// validated + ledgered server-side; self-gift is refused there and
// hidden here when the author is the signed-in user.

import { useState } from "react";
import { Alert, Modal } from "@/components/UiPrimitives";
import { useAuth } from "@/lib/auth";
import { sendGift } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

const PRESETS = [10, 50, 100, 500];

export function GiftButton({
  novelSlug,
  authorId,
  authorName,
  className = "aks-btn-secondary whitespace-nowrap",
}: {
  novelSlug?: string;
  authorId?: string;
  authorName?: string;
  className?: string;
}) {
  const { t, lang } = useI18n();
  const { user, balance, setBalance } = useAuth();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(50);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (user && authorId && user.id === authorId) return null;
  const id = lang !== "en";

  async function submit() {
    if (!user) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await sendGift({
        novelSlug, authorId, amount, message: message.trim(),
        idempotencyKey: crypto.randomUUID(),
      });
      setBalance(res.balance);
      setDone(true);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? (err instanceof Error ? err.message : "");
      setError(
        code.includes("insufficient")
          ? id ? "Koinmu tidak cukup. Isi koin dulu ya." : "Not enough coins."
          : code.includes("self_gift")
            ? id ? "Tidak bisa memberi hadiah ke diri sendiri." : "You cannot gift yourself."
            : id ? "Hadiah gagal terkirim. Coba lagi." : "Gift failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen(true); setDone(false); setError(""); }}>
        {id ? "Beri Hadiah" : "Send Gift"}
      </button>
      {open && (
        <Modal
          title={
            id
              ? `Hadiah untuk ${authorName || "penulis"}`
              : `Gift for ${authorName || "the author"}`
          }
          onClose={() => setOpen(false)}
          closeLabel={id ? "Tutup" : "Close"}
          footer={
            done ? (
              <button type="button" className="aks-btn-primary" onClick={() => setOpen(false)}>
                {id ? "Tutup" : "Close"}
              </button>
            ) : (
              <>
                <button type="button" className="aks-btn-secondary" onClick={() => setOpen(false)}>
                  {id ? "Batal" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={busy || amount < 1 || amount > 10000}
                  onClick={() => void submit()}
                  className="aks-btn-primary"
                >
                  {busy ? t.submitting : id ? `Kirim ${amount} koin` : `Send ${amount} coins`}
                </button>
              </>
            )
          }
        >
          {done ? (
            <Alert tone="success">
              {id
                ? `Hadiah ${amount} koin terkirim. Penulis menerima notifikasi.`
                : `Gift of ${amount} coins sent. The author was notified.`}
            </Alert>
          ) : (
            <>
              <p className="aks-meta">
                {id ? `Saldo koinmu: ${balance ?? "—"}` : `Your coin balance: ${balance ?? "—"}`}
              </p>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={id ? "Jumlah koin" : "Coin amount"}>
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={amount === p}
                    onClick={() => setAmount(p)}
                    className={amount === p ? "aks-pill aks-pill-active" : "aks-pill"}
                  >
                    {p} {id ? "koin" : "coins"}
                  </button>
                ))}
              </div>
              <label className="aks-label mt-4" htmlFor="gift-amount">
                {id ? "Jumlah lain (1–10.000)" : "Custom amount (1–10,000)"}
              </label>
              <input
                id="gift-amount"
                type="number"
                min={1}
                max={10000}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="aks-input"
              />
              <label className="aks-label mt-3" htmlFor="gift-message">
                {id ? "Pesan (opsional)" : "Message (optional)"}
              </label>
              <input
                id="gift-message"
                value={message}
                maxLength={200}
                onChange={(e) => setMessage(e.target.value)}
                className="aks-input"
                placeholder={id ? "Semangat menulisnya!" : "Keep writing!"}
              />
              {error && (
                <Alert tone="danger" className="mt-4">
                  {error}
                </Alert>
              )}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
