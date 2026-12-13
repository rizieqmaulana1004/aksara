"use client";

// Reusable Studio empty state: Velo still (static only, no GIF) +
// title + optional hint + CTA. Also hosts the studio2 i18n fallback
// helper shared by the newer Studio components.
//
// i18n: the parallel studio2 keys may land either flat
// (`studio2ContinueWriting`, matching the existing Dict shape in
// lib/i18n.tsx) or nested (`studio2.continueWriting`). useStudio2Text
// checks both, then falls back to the inline ID/EN strings supplied at
// the call site, so these components compile and read correctly before
// the keys exist and pick the dictionary text up automatically after.

import type { ReactNode } from "react";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { MascotStill, type MascotVariant } from "./MascotAnimation";

export type Studio2Vars = Record<string, string | number>;

/**
 * Resolve one studio2 string.
 * key is camelCase, e.g. "continueWriting" ->
 * t.studio2ContinueWriting ?? t.studio2.continueWriting ?? fallback.
 * Templates may contain {name} placeholders filled from vars.
 */
export function studio2Text(
  t: Dict,
  lang: UiLanguage,
  key: string,
  fallbackId: string,
  fallbackEn: string,
  vars?: Studio2Vars,
): string {
  const dict = t as unknown as Record<string, unknown>;
  const flatKey = `studio2${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  const nested = dict.studio2;
  const nestedValue =
    nested && typeof nested === "object"
      ? (nested as Record<string, unknown>)[key]
      : undefined;
  const raw =
    typeof dict[flatKey] === "string"
      ? (dict[flatKey] as string)
      : typeof nestedValue === "string"
        ? nestedValue
        : lang === "id"
          ? fallbackId
          : fallbackEn;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/** Hook form: const s2 = useStudio2Text(); s2("save", "Simpan", "Save") */
export function useStudio2Text() {
  const { t, lang } = useI18n();
  return (
    key: string,
    fallbackId: string,
    fallbackEn: string,
    vars?: Studio2Vars,
  ): string => studio2Text(t, lang, key, fallbackId, fallbackEn, vars);
}

export interface StudioEmptyStateProps {
  title: string;
  hint?: string;
  ctaLabel?: string;
  onCta?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Velo pose. Default "waving" (official standalone pose). */
  variant?: MascotVariant;
  /** Smaller mascot + tighter padding, for panels/inboxes. */
  compact?: boolean;
  children?: ReactNode;
}

export function StudioEmptyState({
  title,
  hint,
  ctaLabel,
  onCta,
  secondaryLabel,
  onSecondary,
  variant = "waving",
  compact = false,
  children,
}: StudioEmptyStateProps) {
  return (
    <div
      className={`rounded-2xl border border-dashed border-ice-deep/25 bg-white text-center dark:border-white/20 dark:bg-graphite-surface ${
        compact ? "px-5 py-6" : "px-5 py-10"
      }`}
    >
      <div className="flex justify-center">
        <MascotStill
          variant={variant}
          className={compact ? "h-24 w-24" : "h-36 w-36"}
        />
      </div>
      <p className="mt-3 font-display text-lg font-bold text-navy dark:text-white">
        {title}
      </p>
      {hint && (
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink/65 dark:text-white/65">
          {hint}
        </p>
      )}
      {children}
      {(ctaLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {ctaLabel && (
            <button type="button" onClick={onCta} className="aks-btn-primary">
              {ctaLabel}
            </button>
          )}
          {secondaryLabel && (
            <button
              type="button"
              onClick={onSecondary}
              className="aks-btn-secondary"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
