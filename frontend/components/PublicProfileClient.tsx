"use client";

// Public profile (/users/[id]): one even layout for every role —
// identity, roles/capabilities, bio, joined date, marketplace
// rating + reviews, editor/translator worker profiles with
// samples, the structured voice profile (sample player ONLY when a
// sample really exists) and illustrator profile (portfolio grid),
// and the author's public novels. Data: GET /users/{id}/profile
// (public, no login required — the payload is public-only; the
// hire CTA sends anonymous visitors to login first). The hire CTA
// never shows on your own profile;
// you get Edit profile / Studio instead. There is no follow
// backend yet, so no follow button is faked here.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  formatCount,
  formatDecimal,
  useI18n,
  type Dict,
  type UiLanguage,
} from "@/lib/i18n";
import {
  fetchPublicProfile,
  voiceSampleUrl,
  type PublicProfile,
} from "@/lib/platformApi";
import { languageName } from "./MarketplaceUi";
import { prefixedText } from "./StudioQueueLogic";

const CAPABILITY_LABEL_KEY: Record<string, keyof Dict> = {
  translator: "capTranslator",
  editor: "capEditor",
  voice_over: "capVoiceOver",
  illustrator: "capIllustrator",
  partner: "profRolePartner",
  author: "roleAuthor",
  reader: "roleReader",
  admin: "roleAdmin",
  super_admin: "roleSuperAdmin",
};

const GENRE_LABEL_KEY: Record<string, keyof Dict> = {
  romance: "genreRomance",
  mystery: "genreMystery",
  historical: "genreHistorical",
  contemporary: "genreContemporary",
  fantasy: "genreFantasy",
  "science-fiction": "genreScienceFiction",
  thriller: "genreThriller",
  horror: "genreHorror",
  comedy: "genreComedy",
  drama: "genreDrama",
};

const HIREABLE = ["editor", "translator", "voice_over", "illustrator"];

function capabilityLabel(t: Dict, capability: string): string {
  const key = CAPABILITY_LABEL_KEY[capability];
  return key ? String(t[key]) : capability.replace(/_/g, " ");
}

function formatDate(iso: string | null, lang: UiLanguage): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** One value + unit, e.g. "7 hari" / "1 day" — never doubled. */
function turnaroundText(t: Dict, lang: UiLanguage, days: number): string {
  const template = days === 1 ? t.profDaysOne : t.profDaysMany;
  return template.replace("{days}", formatCount(days, lang));
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-ice-deep/10 py-3 dark:border-white/[0.07] sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
      <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
        {label}
      </dt>
      <dd className="min-w-0 font-semibold text-ink/85 dark:text-white/85">
        {children}
      </dd>
    </div>
  );
}

function AcceptingBadge({ accepting }: { accepting: boolean }) {
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex min-h-[28px] items-center rounded-full border px-3 py-1 text-[13px] font-extrabold ${
        accepting
          ? "border-ice-deep/40 bg-ice-soft text-ice-deep dark:border-ice-bright/40 dark:bg-ice/15 dark:text-ice-bright"
          : "border-ink/15 text-ink/55 dark:border-white/15 dark:text-white/55"
      }`}
    >
      {accepting ? t.pubProfileAccepting : t.pubProfileNotAccepting}
    </span>
  );
}

function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 font-reader text-[17px] italic leading-relaxed text-ink/60 dark:text-white/60">
      {children}
    </p>
  );
}

export function PublicProfileClient({ userId }: { userId: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [state, setState] = useState<
    "loading" | "ready" | "notFound" | "error"
  >("loading");
  const [voiceSampleFailed, setVoiceSampleFailed] = useState(false);
  const [failedPortfolio, setFailedPortfolio] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    if (authLoading) return;
    // Public profile: anonymous visitors read it too; a signed-in
    // token only matters for the self view / suspended owner case.
    let cancelled = false;
    setState("loading");
    setVoiceSampleFailed(false);
    setFailedPortfolio(new Set());
    fetchPublicProfile(userId)
      .then((loaded) => {
        if (cancelled) return;
        setProfile(loaded);
        setState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setState("notFound");
        } else {
          setState("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId, user, authLoading]);

  useEffect(() => {
    if (profile) {
      document.title = `${profile.displayName} — Novelovia`;
    }
  }, [profile]);

  if (state === "loading") {
    return (
      <div className="py-10" aria-busy="true">
        <div className="aks-skeleton h-10 w-64" />
        <div className="aks-skeleton mt-4 h-24" />
        <div className="aks-skeleton mt-4 h-40" />
      </div>
    );
  }

  if (state !== "ready" || !profile) {
    return (
      <div className="aks-card mx-auto my-14 max-w-md px-6 py-14 text-center">
        <p className="aks-section-title">
          {state === "notFound"
            ? t.pubProfileNotFound
            : t.pubProfileLoadError}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className="aks-btn-secondary min-h-[44px]">
            {t.backHome}
          </Link>
        </div>
      </div>
    );
  }

  const isSelf = user !== null && user.id === profile.id;
  const hireable = profile.capabilities.some((c) =>
    HIREABLE.includes(c.capability),
  );
  const voice = profile.voiceProfile;
  const illustrator = profile.illustratorProfile;
  const hasVoice =
    voice !== null ||
    profile.capabilities.some((c) => c.capability === "voice_over");
  const hasIllustrator =
    illustrator !== null ||
    profile.capabilities.some((c) => c.capability === "illustrator");
  // Capability bios already shown in the header; a structured
  // profile bio only repeats there when it says something else.
  const capabilityBio = (capability: string) =>
    profile.capabilities
      .find((c) => c.capability === capability)
      ?.bio.trim() ?? "";
  const joined = formatDate(profile.joinedAt, lang);
  const portfolio = (illustrator?.portfolioUrls ?? []).filter(
    (url) => !failedPortfolio.has(url),
  );

  return (
    <div className="pb-6 pt-6 sm:pt-10">
      <header className="border-b-2 border-ice-deep/70 pb-6 dark:border-ice-bright/60 sm:pb-8">
        <div className="flex flex-wrap items-center gap-4 sm:items-start sm:gap-5">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ice-soft font-display text-xl font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright sm:h-16 sm:w-16 sm:text-2xl"
          >
            {(profile.displayName.trim()[0] ?? "?").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-reader text-[26px] font-semibold leading-[1.12] text-ink [overflow-wrap:anywhere] dark:text-white sm:text-[40px] sm:leading-[1.05]">
              {profile.displayName}
            </h1>
            <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm font-bold text-ice-deep dark:text-ice-bright">
              {profile.roles.map((role, i) => (
                <span key={role} className="inline-flex items-center gap-2">
                  {i > 0 && (
                    <span
                      aria-hidden="true"
                      className="text-ink/30 dark:text-white/30"
                    >
                      {" · "}
                    </span>
                  )}
                  {capabilityLabel(t, role)}
                </span>
              ))}
            </p>
            <p className="mt-2 text-sm font-semibold text-ink/65 dark:text-white/65">
              {profile.ratingCount > 0
                ? `${t.mpRating} ★ ${formatDecimal(profile.ratingAverage, lang)} · ${formatCount(profile.ratingCount, lang)} ${t.mpReviews}`
                : t.mpNoRating}
              {joined && (
                <>
                  {" · "}
                  {t.profJoined.replace("{date}", joined)}
                </>
              )}
            </p>
          </div>
          {isSelf ? (
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href="/pengaturan" className="aks-btn-primary min-h-[44px]">
                {t.profEditProfile}
              </Link>
              <Link href="/studio" className="aks-btn-secondary min-h-[44px]">
                {t.profOpenStudio}
              </Link>
            </div>
          ) : (
            hireable &&
            (user ? (
              <Link href="/marketplace" className="aks-btn-primary min-h-[44px] shrink-0">
                {`${t.pubProfileHire} →`}
              </Link>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent("/marketplace")}`}
                className="aks-btn-primary min-h-[44px] shrink-0"
              >
                {`${prefixedText(t, lang, "prof2", "hireLogin", "Masuk untuk merekrut", "Log in to hire")} →`}
              </Link>
            ))
          )}
        </div>
        {profile.capabilities.some((c) => c.bio.trim()) && (
          <dl className="mt-6 space-y-3">
            {profile.capabilities
              .filter((c) => c.bio.trim())
              .map((c) => (
                <div key={c.capability} className="flex flex-wrap gap-x-3">
                  <dt className="text-sm font-extrabold text-navy dark:text-white">
                    {capabilityLabel(t, c.capability)}
                  </dt>
                  <dd className="min-w-0 flex-1 leading-relaxed text-ink/80 dark:text-white/80">
                    {c.bio}
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </header>

      {profile.workerProfiles.map((worker) => (
        <section
          key={worker.capability}
          aria-label={capabilityLabel(t, worker.capability)}
          className="mt-12"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="aks-section-title">
              {capabilityLabel(t, worker.capability)}
            </h2>
            <AcceptingBadge accepting={worker.acceptingJobs} />
          </div>
          {worker.headline && (
            <p className="mt-2 font-reader text-[18px] italic leading-relaxed text-ink/85 dark:text-white/85">
              {worker.headline}
            </p>
          )}
          <dl className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
            {worker.specialties && (
              <DetailRow label={t.pubProfileSpecialties}>
                {worker.specialties}
              </DetailRow>
            )}
            {worker.languages && (
              <DetailRow label={t.pubProfileLanguages}>
                {worker.languages
                  .split(",")
                  .map((code) => languageName(code.trim(), lang))
                  .join(", ")}
              </DetailRow>
            )}
            {worker.rateNote && (
              <DetailRow label={t.pubProfileRate}>{worker.rateNote}</DetailRow>
            )}
            {worker.turnaroundDays !== null && (
              <DetailRow label={t.profTurnaroundLabel}>
                {turnaroundText(t, lang, worker.turnaroundDays)}
              </DetailRow>
            )}
          </dl>
          <div className="mt-6">
            <h3 className="font-display text-lg font-extrabold text-navy dark:text-white">
              {t.pubProfileSamples}
            </h3>
            {worker.samples.length === 0 ? (
              <EmptyNote>{t.profNoSamples}</EmptyNote>
            ) : (
              <div className="mt-3 space-y-5">
                {worker.samples.map((sample, i) => (
                  <article
                    key={`${sample.title}-${i}`}
                    className="border-l-2 border-ice-deep/50 pl-4 dark:border-ice-bright/50"
                  >
                    {sample.title && (
                      <p className="font-bold text-navy dark:text-white">
                        {sample.title}
                      </p>
                    )}
                    {sample.before && (
                      <p className="mt-1.5 text-sm leading-relaxed text-ink/65 dark:text-white/65">
                        <span className="font-extrabold">
                          {`${t.pubProfileBefore}: `}
                        </span>
                        {sample.before}
                      </p>
                    )}
                    {sample.after && (
                      <p className="mt-1 text-sm leading-relaxed text-ink/85 dark:text-white/85">
                        <span className="font-extrabold">
                          {`${t.pubProfileAfter}: `}
                        </span>
                        {sample.after}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ))}

      {hasVoice && (
        <section
          aria-label={capabilityLabel(t, "voice_over")}
          className="mt-12"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="aks-section-title">
              {capabilityLabel(t, "voice_over")}
            </h2>
            {voice && <AcceptingBadge accepting={voice.acceptingJobs} />}
          </div>
          {voice?.bio.trim() && voice.bio.trim() !== capabilityBio("voice_over") && (
            <p className="mt-2 max-w-2xl leading-relaxed text-ink/80 dark:text-white/80">
              {voice.bio}
            </p>
          )}
          {voice && (
            <dl className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
              {voice.vocalRange && (
                <DetailRow label={t.profVoiceRange}>{voice.vocalRange}</DetailRow>
              )}
              {voice.accent && (
                <DetailRow label={t.profAccent}>{voice.accent}</DetailRow>
              )}
              {voice.equipment && (
                <DetailRow label={t.profEquipment}>{voice.equipment}</DetailRow>
              )}
              {voice.languages.length > 0 && (
                <DetailRow label={t.pubProfileLanguages}>
                  {voice.languages
                    .map((code) => languageName(code.trim(), lang))
                    .join(", ")}
                </DetailRow>
              )}
              {voice.rateNote && (
                <DetailRow label={t.pubProfileRate}>{voice.rateNote}</DetailRow>
              )}
              {voice.turnaroundDays !== null && (
                <DetailRow label={t.profTurnaroundLabel}>
                  {turnaroundText(t, lang, voice.turnaroundDays)}
                </DetailRow>
              )}
            </dl>
          )}
          <div className="mt-6">
            <h3 className="font-display text-lg font-extrabold text-navy dark:text-white">
              {t.pubProfileVoiceSample}
            </h3>
            {voice?.hasSample && !voiceSampleFailed ? (
              <>
                <audio
                  src={voiceSampleUrl(profile.id)}
                  controls
                  preload="none"
                  onError={() => setVoiceSampleFailed(true)}
                  className="mt-3 min-h-[44px] w-full max-w-xl"
                  aria-label={t.pubProfileVoiceSample}
                />
                {voice.sampleNote && (
                  <p className="mt-2 text-sm leading-relaxed text-ink/65 dark:text-white/65">
                    <span className="font-extrabold">{`${t.profSampleNote}: `}</span>
                    {voice.sampleNote}
                  </p>
                )}
              </>
            ) : (
              <EmptyNote>
                {voice?.hasSample ? t.profVoiceSampleFailed : t.profVoiceNoSample}
              </EmptyNote>
            )}
          </div>
        </section>
      )}

      {hasIllustrator && (
        <section
          aria-label={capabilityLabel(t, "illustrator")}
          className="mt-12"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="aks-section-title">
              {capabilityLabel(t, "illustrator")}
            </h2>
            {illustrator && (
              <AcceptingBadge accepting={illustrator.acceptingJobs} />
            )}
          </div>
          {illustrator?.bio.trim() &&
            illustrator.bio.trim() !== capabilityBio("illustrator") && (
              <p className="mt-2 max-w-2xl leading-relaxed text-ink/80 dark:text-white/80">
                {illustrator.bio}
              </p>
            )}
          {illustrator && (
            <dl className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
              {illustrator.styles.length > 0 && (
                <DetailRow label={t.profStyles}>
                  {illustrator.styles.join(", ")}
                </DetailRow>
              )}
              {illustrator.rateNote && (
                <DetailRow label={t.pubProfileRate}>
                  {illustrator.rateNote}
                </DetailRow>
              )}
              {illustrator.turnaroundDays !== null && (
                <DetailRow label={t.profTurnaroundLabel}>
                  {turnaroundText(t, lang, illustrator.turnaroundDays)}
                </DetailRow>
              )}
            </dl>
          )}
          <div className="mt-6">
            <h3 className="font-display text-lg font-extrabold text-navy dark:text-white">
              {t.profPortfolio}
            </h3>
            {portfolio.length === 0 ? (
              <EmptyNote>{t.profPortfolioEmpty}</EmptyNote>
            ) : (
              <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {portfolio.map((url) => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="block min-h-[44px] overflow-hidden rounded-lg border border-ice-deep/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice-deep dark:border-white/10 dark:focus-visible:ring-ice-bright"
                    >
                      {/* Portfolio URLs are illustrator-supplied https
                          links (validated server-side); plain img so a
                          dead host degrades to the empty state. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={t.profPortfolioItemAlt.replace(
                          "{name}",
                          profile.displayName,
                        )}
                        loading="lazy"
                        onError={() =>
                          setFailedPortfolio((prev) => new Set(prev).add(url))
                        }
                        className="aspect-[3/4] w-full object-cover"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section aria-label={t.profWorks} className="mt-12">
        <h2 className="aks-section-title">{t.profWorks}</h2>
        {profile.novels.length === 0 ? (
          <EmptyNote>{t.profNoNovels}</EmptyNote>
        ) : (
          <ul className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
            {profile.novels.map((novel) => {
              const genreKey = GENRE_LABEL_KEY[novel.genre];
              const meta = [
                genreKey ? String(t[genreKey]) : novel.genre,
                (novel.chapterCount === 1
                  ? t.profChapterCountOne
                  : t.profChapterCountMany
                ).replace(
                  "{count}",
                  formatCount(novel.chapterCount, lang),
                ),
                novel.status === "completed"
                  ? t.completed
                  : novel.status === "hiatus"
                    ? t.statusHiatus
                    : t.ongoing,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={novel.id}
                  className="border-b border-ice-deep/10 dark:border-white/[0.07]"
                >
                  <Link
                    href={`/novel/${novel.slug}`}
                    className="flex min-h-[44px] items-center gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice-deep dark:focus-visible:ring-ice-bright"
                  >
                    {novel.coverUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={novel.coverUrl}
                        alt=""
                        loading="lazy"
                        className="h-[72px] w-[54px] shrink-0 rounded-md border border-ice-deep/15 object-cover dark:border-white/10"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-[72px] w-[54px] shrink-0 items-center justify-center rounded-md bg-ice-soft px-1 text-center font-reader text-[13px] font-semibold leading-tight text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      >
                        {novel.title}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-reader text-[19px] font-semibold leading-snug text-ink dark:text-white">
                        {novel.title}
                      </span>
                      <span className="mt-0.5 block text-sm font-semibold text-ink/60 dark:text-white/60">
                        {meta}
                      </span>
                      {novel.synopsis && (
                        <span className="mt-1 line-clamp-2 block text-sm leading-relaxed text-ink/70 dark:text-white/70">
                          {novel.synopsis}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label={t.profReviews} className="mt-12">
        <h2 className="aks-section-title">{t.profReviews}</h2>
        {profile.reviews.length === 0 ? (
          <EmptyNote>{t.profNoReviews}</EmptyNote>
        ) : (
          <ul className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
            {profile.reviews.map((review, i) => (
              <li
                key={`${review.raterName}-${review.createdAt}-${i}`}
                className="border-b border-ice-deep/10 py-4 dark:border-white/[0.07]"
              >
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-extrabold text-navy dark:text-white">
                    {review.raterName}
                  </span>
                  <span
                    role="img"
                    aria-label={t.profReviewStars.replace(
                      "{stars}",
                      formatCount(review.stars, lang),
                    )}
                    className="font-bold text-ice-deep dark:text-ice-bright"
                  >
                    {`★ ${formatCount(review.stars, lang)}`}
                  </span>
                  {review.createdAt && (
                    <span className="text-sm font-semibold text-ink/55 dark:text-white/55">
                      {formatDate(review.createdAt, lang)}
                    </span>
                  )}
                </p>
                {review.comment && (
                  <p className="mt-1.5 max-w-2xl leading-relaxed text-ink/80 dark:text-white/80">
                    {review.comment}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
