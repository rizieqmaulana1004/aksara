"use client";

// Talent discovery across editor/translator/voice/illustrator.
// Editorial list (ruled rows, not uniform cards); the whole row is
// clickable through a stretched name link to the public profile,
// while the voice sample player stays independently usable.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { API_URL, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, formatDecimal, useI18n } from "@/lib/i18n";
import { MARKET_LANGUAGES } from "@/lib/marketplace";
import { searchTalent, type TalentCard } from "@/lib/studio";
import { ErrorBox, languageName } from "./MarketplaceUi";
import { TalentPackageList } from "./TalentPackagesEditor";

const ROLES = ["editor", "translator", "voice_over", "illustrator"] as const;

const selectClass =
  "min-h-[40px] rounded-lg border border-ink/15 bg-white px-3 text-[15px] font-semibold text-ink transition hover:border-ink/30 focus:border-ice-deep focus:outline-none focus:ring-2 focus:ring-ice/25 dark:border-white/15 dark:bg-graphite dark:text-white dark:hover:border-white/30";

export function TalentSearch() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const [capability, setCapability] = useState("");
  const [language, setLanguage] = useState("");
  const [accepting, setAccepting] = useState(true);
  const [query, setQuery] = useState("");
  const [minRating, setMinRating] = useState("");
  const [cards, setCards] = useState<TalentCard[] | null>(null);
  const [error, setError] = useState(false);
  // 401 is a login gate, not a connection failure (audit HP):
  // guests get an honest sign-in prompt, never "periksa koneksi".
  const [needsLogin, setNeedsLogin] = useState(false);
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
        q: query.trim() || undefined,
        minRating: minRating ? Number(minRating) : undefined,
      });
      if (seqRef.current !== seq) return;
      setCards(next);
      setError(false);
      setNeedsLogin(false);
    } catch (err) {
      if (seqRef.current !== seq) return;
      if (err instanceof ApiError && err.status === 401) {
        setNeedsLogin(true);
        setError(false);
        setCards([]);
      } else {
        setError(true);
      }
    } finally {
      if (seqRef.current === seq) setRefreshing(false);
    }
  }, [capability, language, accepting, query, minRating]);

  useEffect(() => {
    // Katalog talenta publik read-only (audit UI 2026-12-16):
    // tamu ikut melihat; rekrut tetap butuh akun.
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

  const hasFilters = Boolean(capability || language || !accepting || query || minRating);
  const clearFilters = () => {
    setCapability("");
    setLanguage("");
    setAccepting(true);
    setQuery("");
    setMinRating("");
  };

  if (needsLogin) {
    return (
      <section aria-label={t.talentTitle} className="border-t border-ink/10 pt-5 dark:border-white/10">
        <h2 className="aks-section-title">{t.talentTitle}</h2>
        <div className="aks-empty mt-4 text-center">
          <p className="aks-h3">
            {L(
              "Masuk dulu untuk mencari talenta",
              "Log in first to find talent",
            )}
          </p>
          <p className="aks-empty-sub">
            {L(
              "Daftar editor, penerjemah, pengisi suara, dan ilustrator hanya bisa dilihat akun yang sudah masuk.",
              "The editor, translator, voice actor, and illustrator directory is only visible to signed-in accounts.",
            )}
          </p>
          <Link
            href="/login?next=%2Fmarketplace"
            className="aks-btn-secondary mt-5 inline-block"
          >
            {t.login}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={t.talentTitle} className="border-t border-ink/10 pt-5 dark:border-white/10">
      <h2 className="aks-section-title">
        {t.talentTitle}
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={L("Cari nama atau keahlian", "Search name or specialty")}
          placeholder={L("Cari nama / keahlian…", "Search name / specialty…")}
          className={`${selectClass} min-w-[180px] flex-1 sm:max-w-xs`}
        />
        <select
          value={minRating}
          onChange={(e) => setMinRating(e.target.value)}
          aria-label={L("Rating minimum", "Minimum rating")}
          className={selectClass}
        >
          <option value="">{L("Semua rating", "Any rating")}</option>
          {[3, 4, 4.5].map((value) => (
            <option key={value} value={value}>
              {`★ ${formatDecimal(value, lang)}+`}
            </option>
          ))}
        </select>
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
        <label className="flex min-h-[40px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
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
          <p className="aks-meta font-semibold">{t.mpLoading}</p>
          <div aria-hidden="true" className="mt-3 grid gap-x-10 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="border-t border-ink/10 py-4 dark:border-white/[0.07]">
                <div className="aks-skeleton h-5 w-2/5" />
                <div className="aks-skeleton mt-2 h-3.5 w-3/5" />
              </div>
            ))}
          </div>
        </div>
      ) : cards.length === 0 ? (
        <div className="aks-empty mt-5">
          <p className="aks-h3">
            {L("Belum ada talenta yang cocok", "No matching talent yet")}
          </p>
          <p className="aks-empty-sub">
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
            <p role="alert" className="mt-4 text-sm font-semibold text-danger dark:text-danger-bright">
              {`${t.mpLoadError} `}
              <button
                type="button"
                onClick={() => void load()}
                className="aks-link"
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
                className="relative border-b border-ink/10 py-4 dark:border-white/[0.07]"
              >
                <p className="aks-kicker text-ice-deep dark:text-ice-bright">
                  {roleLabel(card.capability)}
                  {card.ratingCount > 0
                    ? ` · ★ ${formatDecimal(card.ratingAverage, lang)} (${formatCount(card.ratingCount, lang)})`
                    : ""}
                  {card.acceptingJobs
                    ? ` · ${t.pubProfileAccepting}`
                    : ` · ${t.pubProfileNotAccepting}`}
                </p>
                <h3 className="mt-1 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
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
                <p className="aks-meta mt-1 font-semibold">
                  {[
                    card.languages
                      .map((code) => languageName(code.trim(), lang))
                      .join(", "),
                    card.rateNote
                      ? `${t.pubProfileRate}: ${card.rateNote}`
                      : "",
                    card.turnaroundDays
                      ? L(`selesai ±${card.turnaroundDays} hari`, `turnaround ±${card.turnaroundDays} days`)
                      : "",
                    card.availableFrom
                      ? L(`tersedia mulai ${card.availableFrom}`, `available from ${card.availableFrom}`)
                      : "",
                    card.weeklyHours
                      ? L(`${card.weeklyHours} jam/minggu`, `${card.weeklyHours} hrs/week`)
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="relative z-10">
                  <TalentPackageList packages={card.packages} />
                </div>
                <p className="relative z-10 mt-3">
                  <Link
                    href={
                      user
                        ? `/marketplace/new?talent=${encodeURIComponent(card.userId)}&role=${encodeURIComponent(card.capability)}`
                        : `/login?next=${encodeURIComponent(`/marketplace/new?talent=${card.userId}&role=${card.capability}`)}`
                    }
                    className="aks-btn-secondary aks-btn-sm"
                  >
                    {L("Rekrut", "Recruit")}
                  </Link>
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
