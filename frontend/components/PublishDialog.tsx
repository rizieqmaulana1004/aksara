"use client";

// Publish dialog (Maulana, 2026-12-13): when a chapter is published
// the author explicitly chooses free vs locked and sets the unlock
// price themselves (1-1,000 coins, default 10).

import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { missingChapterWords } from "@/lib/chapterPublish";
import { ModalShell } from "./ModalShell";

export function PublishDialog({
  initialLocked,
  initialPrice,
  wordCount,
  onConfirm,
  onCancel,
}: {
  initialLocked: boolean;
  initialPrice: number;
  /** Current chapter words; publishing needs at least 1,000. */
  wordCount: number;
  onConfirm: (locked: boolean, price: number) => void;
  onCancel: () => void;
}) {
  const { t, lang } = useI18n();
  const missing = missingChapterWords(wordCount);
  const fmt = (n: number) =>
    n.toLocaleString(lang === "id" ? "id-ID" : "en-US");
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
    <ModalShell label={t.pubDialogTitle} onClose={onCancel} panelClassName="max-w-md">
      <div>
        <h2 className="font-display text-2xl font-extrabold">{t.pubDialogTitle}</h2>
        <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
          {t.pubDialogBody}
        </p>
        <p
          role={missing > 0 ? "alert" : undefined}
          className={`mt-3 rounded-lg px-3 py-2 text-sm font-bold ${
            missing > 0
              ? "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200"
              : "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
          }`}
        >
          {missing > 0
            ? t.pubMinWords
                .replace("{count}", fmt(wordCount))
                .replace("{missing}", fmt(missing))
            : t.pubMinWordsReady.replace("{count}", fmt(wordCount))}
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
            disabled={missing > 0 || (locked && !priceValid)}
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
    </ModalShell>
  );
}
