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
    `flex w-full items-start gap-3 rounded-lg border p-4 text-left transition ${
      active
        ? "border-ice-deep/60 bg-ice-soft/60 dark:border-ice/50 dark:bg-ice/10"
        : "border-ink/15 hover:border-ink/30 dark:border-white/15 dark:hover:border-white/35"
    }`;
  const radioClass = (active: boolean) =>
    `mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border ${
      active
        ? "border-ice-calm bg-ice-calm"
        : "border-ink/30 bg-white dark:border-white/35 dark:bg-transparent"
    }`;

  return (
    <ModalShell label={t.pubDialogTitle} onClose={onCancel} panelClassName="max-w-md">
      <div>
        <h2 className="font-reader text-[22px] font-semibold leading-tight text-ink dark:text-white">{t.pubDialogTitle}</h2>
        <p className="mt-1.5 text-sm leading-6 text-ink/65 dark:text-white/65">
          {t.pubDialogBody}
        </p>
        <p
          role={missing > 0 ? "alert" : undefined}
          className={`mt-4 rounded-lg border px-3 py-2.5 text-sm font-medium leading-6 ${
            missing > 0
              ? "border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
              : "border-ice-deep/20 bg-ice-soft/60 text-ice-deep dark:border-ice/25 dark:bg-ice/10 dark:text-ice-bright"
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
            <span aria-hidden="true" className={radioClass(!locked)}>
              {!locked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink dark:text-white">{t.pubFree}</span>
              <span className="mt-0.5 block text-sm leading-6 text-ink/60 dark:text-white/60">
                {t.pubFreeHint}
              </span>
            </span>
          </button>
          <button
            type="button"
            aria-pressed={locked}
            onClick={() => setLocked(true)}
            className={optionClass(locked)}
          >
            <span aria-hidden="true" className={radioClass(locked)}>
              {locked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[15px] font-semibold text-ink dark:text-white">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0 text-ink/55 dark:text-white/55"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                {t.pubLocked}
              </span>
              <span className="mt-0.5 block text-sm leading-6 text-ink/60 dark:text-white/60">
                {t.pubLockedHint}
              </span>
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
            <span className="mt-1.5 block text-[13px] leading-5 text-ink/60 dark:text-white/60">
              {priceValid ? t.pubPriceHint : t.pubPriceError}
            </span>
          </label>
        )}
        <div className="mt-6 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="aks-btn-secondary">
            {t.pubCancel}
          </button>
          <button
            type="button"
            disabled={missing > 0 || (locked && !priceValid)}
            onClick={() => onConfirm(locked, price)}
            className="aks-btn-primary"
          >
            {t.pubConfirm}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
