"use client";

// Talent discovery across editor/translator/voice/illustrator.
// Editorial list (ruled rows, not uniform cards); the whole row is
// clickable through a stretched name link to the public profile,
// while the voice sample player stays independently usable.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { API_URL } from "@/lib/api";
import { formatCount, formatDecimal, useI18n } from "@/lib/i18n";
import { MARKET_LANGUAGES } from "@/lib/marketplace";
import { searchTalent, type TalentCard } from "@/lib/studio";
import { ErrorBox, languageName } from "./MarketplaceUi";

const ROLES = ["editor", "translator", "voice_over", "illustrator"] as const;

const selectClass =
  "min-h-[48px] rounded-lg border border-ice-deep/25 bg-white px-3 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white";

export function TalentSearch() {
  const { t, lang } = useI18n();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const [capability, setCapability] = useState("");
  const [language, setLanguage] = useState("");
  const [accepting, setAccepting] = useState(true);
  const [cards, setCards] = useState<TalentCard[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    setRefreshing(true);
    try {
      const next = await searchTalent({
        capability: capability || undefined,
        language: language || undefined,
        accepting,
      });
      if (seqRef.current !== seq) return;
      setCards(next);
      setError(false);
    } catch {
      if (seqRef.current !== seq) return;
      setError(true);
    } finally {
      if (seqRef.current === seq) setRefreshing(false);
    }
  }, [capability, language, accepting]);

  useEffect(() => {
    void load();
  }, [load]);

  const roleLabel = (role: string) =>
    role === "editor"
      ? t.mpTypeEditor
      : role === "translator"
        ? t.mpTranslator
        : role === "voice_over"
          ? t.studioRoleVoice
          : t.studioRoleIllustrator;

  const hasFilters = Boolean(capability || language || !accepting);
  const clearFilters = () => {
    setCapability("");
    setLanguage("");
    setAccepting(true);
  };

  return (
    <section aria-label={t.talentTitle} className="border-t-2 border-ice-deep/60 pt-5 dark:border-ice-bright/50">
      <h2 className="font-reader text-[25px] font-semibold leading-tight text-ink dark:text-white">
        {t.talentTitle}
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          value={capability}
          onChange={(e) => setCapability(e.target.value)}
          aria-label={t.talentAllRoles}
          className={selectClass}
        >
          <option value="">{t.talentAllRoles}</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {roleLabel(role)}
            </option>
          ))}
        </select>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          aria-label={L("Bahasa talenta", "Talent language")}
          className={selectClass}
        >
          <option value="">{t.allLanguages}</option>
          {MARKET_LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {languageName(code, lang)}
            </option>
          ))}
        </select>
        <label className="flex min-h-[48px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
          <input
            type="checkbox"
            checked={accepting}
            onChange={(e) => setAccepting(e.target.checked)}
            className="h-5 w-5 accent-[#0369a1]"
          />
          {t.talentAccepting}
        </label>
      </div>

      {error && cards === null ? (
        <ErrorBox message={t.mpLoadError} onRetry={() => void load()} />
      ) : cards === null ? (
        <div role="status" aria-label={t.mpLoading} className="mt-5">
          <p className="text-sm font-bold text-ink/60 dark:text-white/60">{t.mpLoading}</p>
          <div aria-hidden="true" className="mt-3 grid gap-x-10 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="border-t border-ice-deep/10 py-4 dark:border-white/[0.07]">
                <div className="aks-skeleton h-5 w-2/5" />
                <div className="aks-skeleton mt-2 h-3.5 w-3/5" />
              </div>
            ))}
          </div>
        </div>
      ) : cards.length === 0 ? (
        <div className="mt-5 border-y border-ice-deep/10 px-1 py-6 dark:border-white/10">
          <p className="font-display text-lg font-bold text-navy dark:text-white">
            {L("Belum ada talenta yang cocok", "No matching talent yet")}
          </p>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-ink/65 dark:text-white/65">
            {L(
              "Coba longgarkan filter peran atau bahasa, atau tampilkan juga yang sedang tidak menerima pekerjaan.",
              "Try loosening the role or language filter, or include people who are not currently accepting work.",
            )}
          </p>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="aks-btn-secondary mt-4">
              {t.filterClear}
            </button>
          )}
        </div>
      ) : (
        <>
          {error && (
            <p role="alert" className="mt-4 text-sm font-bold text-danger dark:text-danger-bright">
              {t.mpLoadError}{" "}
              <button
                type="button"
                onClick={() => void load()}
                className="underline underline-offset-4"
              >
                {t.retry}
              </button>
            </p>
          )}
          <ul
            aria-busy={refreshing}
            className={`mt-2 grid gap-x-10 transition-opacity sm:grid-cols-2 ${refreshing ? "opacity-60" : ""}`}
          >
            {cards.map((card) => (
              <li
                key={`${card.capability}-${card.userId}`}
                className="relative border-b border-ice-deep/10 py-4 dark:border-white/[0.07]"
              >
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ice-deep dark:text-ice-bright">
                  {roleLabel(card.capability)}
                  {card.ratingCount > 0
                    ? ` · ★ ${formatDecimal(card.ratingAverage, lang)} (${formatCount(card.ratingCount, lang)})`
                    : ""}
                  {card.acceptingJobs
                    ? ` · ${t.pubProfileAccepting}`
                    : ` · ${t.pubProfileNotAccepting}`}
                </p>
                <h3 className="mt-1 font-reader text-[20px] font-semibold leading-snug text-ink dark:text-white">
                  <Link
                    href={`/users/${encodeURIComponent(card.userId)}`}
                    className="transition after:absolute after:inset-0 hover:text-ice-deep dark:hover:text-ice-bright"
                  >
                    {card.displayName}
                  </Link>
                </h3>
                {card.headline && (
                  <p className="mt-1 text-sm leading-relaxed text-ink/70 dark:text-white/70">
                    {card.headline}
                  </p>
                )}
                <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
                  {[
                    card.languages
                      .map((code) => languageName(code.trim(), lang))
                      .join(", "),
                    card.rateNote
                      ? `${t.pubProfileRate}: ${card.rateNote}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {card.sampleUrl && (
                  <audio
                    controls
                    preload="none"
                    src={`${API_URL}${card.sampleUrl}`}
                    className="relative z-10 mt-3 min-h-[44px] w-full"
                    aria-label={L(
                      `Contoh suara ${card.displayName}`,
                      `Voice sample by ${card.displayName}`,
                    )}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
