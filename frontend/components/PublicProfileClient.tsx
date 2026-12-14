"use client";

// Public profile (/users/[id]): display name, roles/capabilities,
// marketplace rating, editor/translator worker profiles with
// samples, voice sample player, the author's public novels, and a
// hire CTA into the marketplace. Data: GET /users/{id}/profile
// (auth required today — logged-out readers get a login prompt, not
// a broken page) + the public catalogue filtered to this author.
// TalentSearch cards link here; that wiring is the coordinator's.

import Link from "next/link";
import { useEffect, useState } from "react";
import { NovelCard } from "@/components/NovelQuickView";
import { ApiError, fetchNovels } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  formatCount,
  formatDecimal,
  useI18n,
  type Dict,
} from "@/lib/i18n";
import type { Novel } from "@/lib/mock";
import {
  fetchPublicProfile,
  voiceSampleUrl,
  type PublicProfile,
} from "@/lib/platformApi";

const CAPABILITY_LABEL_KEY: Record<string, keyof Dict> = {
  translator: "capTranslator",
  editor: "capEditor",
  voice_over: "capVoiceOver",
  illustrator: "capIllustrator",
  author: "roleAuthor",
  reader: "roleReader",
  admin: "roleAdmin",
  super_admin: "roleSuperAdmin",
};

function capabilityLabel(t: Dict, capability: string): string {
  const key = CAPABILITY_LABEL_KEY[capability];
  return key ? String(t[key]) : capability.replace(/_/g, " ");
}

export function PublicProfileClient({ userId }: { userId: string }) {
  const { t, lang } = useI18n();
  const { user, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [novels, setNovels] = useState<Novel[]>([]);
  const [state, setState] = useState<
    "loading" | "ready" | "notFound" | "loginFirst" | "error"
  >("loading");
  const [voiceSampleFailed, setVoiceSampleFailed] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setState("loginFirst");
      return;
    }
    let cancelled = false;
    setState("loading");
    fetchPublicProfile(userId)
      .then(async (loaded) => {
        if (cancelled) return;
        setProfile(loaded);
        setState("ready");
        // Author novels from the public catalogue: search by name,
        // keep only exact author-id matches (names are not unique).
        try {
          const rows = await fetchNovels({ q: loaded.displayName, limit: 60 });
          if (!cancelled) {
            setNovels(rows.filter((n) => n.author.id === loaded.id));
          }
        } catch {
          if (!cancelled) setNovels([]);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setState("notFound");
        } else if (err instanceof ApiError && err.status === 401) {
          setState("loginFirst");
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
            : state === "loginFirst"
              ? t.pubProfileLoginFirst
              : t.pubProfileLoadError}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {state === "loginFirst" && (
            <Link
              href={`/login?next=${encodeURIComponent(`/users/${userId}`)}`}
              className="aks-btn-primary"
            >
              {t.login}
            </Link>
          )}
          <Link href="/" className="aks-btn-secondary">
            {t.backHome}
          </Link>
        </div>
      </div>
    );
  }

  const hasVoice = profile.capabilities.some(
    (c) => c.capability === "voice_over",
  );
  const isWorker = profile.capabilities.length > 0;

  return (
    <div className="pb-6 pt-10">
      <header className="border-b-2 border-ice-deep/70 pb-8 dark:border-ice-bright/60">
        <div className="flex flex-wrap items-start gap-5">
          <span
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-ice-soft font-display text-2xl font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
          >
            {(profile.displayName.trim()[0] ?? "?").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-4xl font-extrabold tracking-tight text-navy dark:text-white">
              {profile.displayName}
            </h1>
            <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm font-bold text-ice-deep dark:text-ice-bright">
              {profile.roles.map((role, i) => (
                <span key={role} className="inline-flex items-center gap-2">
                  {i > 0 && (
                    <span aria-hidden="true" className="text-ink/30 dark:text-white/30">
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
            </p>
          </div>
          {isWorker && (
            <Link href="/marketplace" className="aks-btn-primary shrink-0">
              {`${t.pubProfileHire} →`}
            </Link>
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
                  <dd className="min-w-0 flex-1 text-ink/80 dark:text-white/80">
                    {c.bio}
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </header>

      {hasVoice && !voiceSampleFailed && (
        <section aria-label={t.pubProfileVoiceSample} className="mt-10">
          <h2 className="aks-section-title">{t.pubProfileVoiceSample}</h2>
          <audio
            src={voiceSampleUrl(profile.id)}
            controls
            preload="none"
            onError={() => setVoiceSampleFailed(true)}
            className="mt-4 w-full max-w-xl"
            aria-label={t.pubProfileVoiceSample}
          />
        </section>
      )}

      {profile.workerProfiles.map((worker) => (
        <section
          key={worker.capability}
          aria-label={capabilityLabel(t, worker.capability)}
          className="mt-12"
        >
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="aks-section-title">
              {capabilityLabel(t, worker.capability)}
            </h2>
            <span
              className={`text-sm font-extrabold ${
                worker.acceptingJobs
                  ? "text-ice-deep dark:text-ice-bright"
                  : "text-ink/50 dark:text-white/50"
              }`}
            >
              {worker.acceptingJobs
                ? t.pubProfileAccepting
                : t.pubProfileNotAccepting}
            </span>
          </div>
          {worker.headline && (
            <p className="mt-2 font-reader text-[18px] italic leading-relaxed text-ink/85 dark:text-white/85">
              {worker.headline}
            </p>
          )}
          <dl className="mt-4 border-t border-ice-deep/15 dark:border-white/10">
            {worker.specialties && (
              <div className="grid gap-1 border-b border-ice-deep/10 py-3 dark:border-white/[0.07] sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
                <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.pubProfileSpecialties}
                </dt>
                <dd className="font-semibold text-ink/85 dark:text-white/85">
                  {worker.specialties}
                </dd>
              </div>
            )}
            {worker.languages && (
              <div className="grid gap-1 border-b border-ice-deep/10 py-3 dark:border-white/[0.07] sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
                <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.pubProfileLanguages}
                </dt>
                <dd className="font-semibold text-ink/85 dark:text-white/85">
                  {worker.languages}
                </dd>
              </div>
            )}
            {worker.rateNote && (
              <div className="grid gap-1 border-b border-ice-deep/10 py-3 dark:border-white/[0.07] sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
                <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.pubProfileRate}
                </dt>
                <dd className="font-semibold text-ink/85 dark:text-white/85">
                  {worker.rateNote}
                </dd>
              </div>
            )}
            {worker.turnaroundDays !== null && (
              <div className="grid gap-1 border-b border-ice-deep/10 py-3 dark:border-white/[0.07] sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5">
                <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink/50 dark:text-white/50">
                  {t.pubProfileTurnaround.replace(
                    "{days}",
                    formatCount(worker.turnaroundDays, lang),
                  )}
                </dt>
                <dd className="font-semibold text-ink/85 dark:text-white/85">
                  {formatCount(worker.turnaroundDays, lang)}
                </dd>
              </div>
            )}
          </dl>
          {worker.samples.length > 0 && (
            <div className="mt-6">
              <h3 className="font-display text-lg font-extrabold text-navy dark:text-white">
                {t.pubProfileSamples}
              </h3>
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
            </div>
          )}
        </section>
      ))}

      <section aria-label={t.pubProfileNovels} className="mt-12">
        <h2 className="aks-section-title">{t.pubProfileNovels}</h2>
        {novels.length === 0 ? (
          <p className="mt-3 font-reader text-[17px] italic text-ink/60 dark:text-white/60">
            {t.pubProfileNoNovels}
          </p>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {novels.map((novel) => (
              <NovelCard key={novel.id} novel={novel} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
