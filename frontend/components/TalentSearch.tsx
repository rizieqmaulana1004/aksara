"use client";

// Talent discovery across editor/translator/voice/illustrator.

import { useCallback, useEffect, useState } from "react";
import { API_URL } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { searchTalent, type TalentCard } from "@/lib/studio";
import { languageName } from "./MarketplaceUi";

const ROLES = ["editor", "translator", "voice_over", "illustrator"] as const;

export function TalentSearch() {
  const { t, lang } = useI18n();
  const [capability, setCapability] = useState("");
  const [accepting, setAccepting] = useState(true);
  const [cards, setCards] = useState<TalentCard[]>([]);

  const load = useCallback(async () => {
    try {
      setCards(await searchTalent({ capability, accepting }));
    } catch {
      setCards([]);
    }
  }, [capability, accepting]);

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

  return (
    <section className="aks-card p-6 sm:p-7">
      <h2 className="font-display text-[22px] font-bold tracking-tight text-navy dark:text-white">
        {t.talentTitle}
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          value={capability}
          onChange={(e) => setCapability(e.target.value)}
          aria-label={t.talentTitle}
          className="min-h-[48px] rounded-xl border border-ice-deep/25 bg-white px-3 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
        >
          <option value="">{t.talentAllRoles}</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {roleLabel(role)}
            </option>
          ))}
        </select>
        <label className="flex min-h-[48px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
          <input
            type="checkbox"
            checked={accepting}
            onChange={(e) => setAccepting(e.target.checked)}
            className="h-5 w-5 accent-[#0284c7]"
          />
          {t.talentAccepting}
        </label>
      </div>
      {cards.length > 0 && (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          {cards.map((card) => (
            <li
              key={`${card.capability}-${card.userId}`}
              className="rounded-2xl border border-ice-deep/15 p-4 dark:border-white/10"
            >
              <p className="font-display text-lg font-bold text-navy dark:text-white">
                {card.displayName}
              </p>
              <p className="text-sm font-bold text-ice-deep dark:text-ice-bright">
                {roleLabel(card.capability)}
                {card.ratingCount > 0
                  ? ` · ${card.ratingAverage.toFixed(1)} ★ (${card.ratingCount})`
                  : ""}
              </p>
              {card.headline && (
                <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
                  {card.headline}
                </p>
              )}
              <p className="mt-1 text-sm font-semibold text-ink/60 dark:text-white/60">
                {[
                  card.languages
                    .map((language) => languageName(language.trim(), lang))
                    .join(", "),
                  card.rateNote,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {card.sampleUrl && (
                <audio
                  controls
                  src={`${API_URL}${card.sampleUrl}`}
                  className="mt-3 w-full"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
