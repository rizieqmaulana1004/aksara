"use client";

// Publish dialog (Maulana, 2026-12-13): when a chapter is published
// the author explicitly chooses free vs locked and sets the unlock
// price themselves (1-1,000 coins, default 10).

import { useState } from "react";
import { useI18n } from "@/lib/i18n";

export function PublishDialog({
  initialLocked,
  initialPrice,
  onConfirm,
  onCancel,
}: {
  initialLocked: boolean;
  initialPrice: number;
  onConfirm: (locked: boolean, price: number) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [locked, setLocked] = useState(initialLocked);
  const [price, setPrice] = useState(
    initialPrice >= 1 && initialPrice <= 1000 ? initialPrice : 10,
  );
  const priceValid = Number.isInteger(price) && price >= 1 && price <= 1000;

  const optionClass = (active: boolean) =>
    `w-full rounded-2xl border p-4 text-left transition ${
      active
        ? "border-ice bg-ice-soft dark:bg-ice/15"
        : "border-ice-deep/15 hover:border-ice/60 dark:border-white/15"
    }`;

  return (
    <div
      className="aks-drawer-backdrop fixed inset-0 z-50 flex items-end justify-center bg-graphite/50 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t.pubDialogTitle}
      onClick={onCancel}
    >
      <div
        className="aks-modal-panel w-full max-w-md rounded-t-3xl bg-white p-6 shadow-lift dark:bg-graphite sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-2xl font-extrabold">{t.pubDialogTitle}</h2>
        <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
          {t.pubDialogBody}
        </p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            aria-pressed={!locked}
            onClick={() => setLocked(false)}
            className={optionClass(!locked)}
          >
            <span className="block font-display text-lg font-extrabold">{t.pubFree}</span>
            <span className="mt-0.5 block text-sm font-semibold text-ink/60 dark:text-white/60">
              {t.pubFreeHint}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={locked}
            onClick={() => setLocked(true)}
            className={optionClass(locked)}
          >
            <span className="block font-display text-lg font-extrabold">
              🔒 {t.pubLocked}
            </span>
            <span className="mt-0.5 block text-sm font-semibold text-ink/60 dark:text-white/60">
              {t.pubLockedHint}
            </span>
          </button>
        </div>
        {locked && (
          <label className="mt-4 block">
            <span className="aks-label">{t.pubPrice}</span>
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
              className="aks-input mt-1.5 w-full"
              aria-invalid={!priceValid}
            />
            <span className="mt-1 block text-sm font-semibold text-ink/60 dark:text-white/60">
              {priceValid ? t.pubPriceHint : t.pubPriceError}
            </span>
          </label>
        )}
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            disabled={locked && !priceValid}
            onClick={() => onConfirm(locked, price)}
            className="aks-btn-primary disabled:opacity-50"
          >
            {t.pubConfirm}
          </button>
          <button type="button" onClick={onCancel} className="aks-btn-secondary">
            {t.pubCancel}
          </button>
        </div>
      </div>
    </div>
  );
}
