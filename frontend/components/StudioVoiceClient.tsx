"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Voice Over studio: voice profile (saving activates voice_over),
// open audiobook jobs + apply, my projects with progress, and the
// writer side (post a job, review applicants, accept).
// Direct-scheme escrow is live (000031): hold at accept, release per accepted audio chapter.

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n, type Dict } from "@/lib/i18n";
import { MARKET_LANGUAGES } from "@/lib/marketplace";
import {
  acceptAudiobookApplication,
  applyAudiobookJob,
  cancelAudiobookProject,
  completeAudiobookProject,
  createAudiobookJob,
  fetchAudiobookJob,
  fetchAudiobookJobs,
  fetchMyAudiobookProjects,
  fetchMyNovels,
  fetchVoiceProfile,
  saveVoiceProfile,
  uploadVoiceSample,
  updateAudiobookProgress,
  type AudiobookApplication,
  type AudiobookJob,
  type AudiobookProject,
  type AudiobookScheme,
  type StudioNovel,
  type VoiceProfile,
} from "@/lib/studio";
import {
  ErrorBox,
  LoginPrompt,
  StatusBadge,
  SuccessBox,
  inputClass,
  labelClass,
  languageName,
  primaryButtonClass,
  secondaryButtonClass,
} from "./MarketplaceUi";
import {
  EmptyState,
  LoadingCards,
  StudioHeader,
  StudioSection,
  formatDate,
  studioErrorMessage,
} from "./StudioUi";
import { PendingLink } from "./PendingLink";
import { VoiceDeliveries } from "./VoiceDeliveries";
import { VoiceRecordingRoom } from "./VoiceRecordingRoom";
import { VoiceRecorder } from "./VoiceRecorder";
import { vt } from "@/lib/voiceText";
import { takeFileName } from "@/lib/voiceTakes";
import { StudioDealActions } from "./StudioDealActions";
import { VoiceRolePanel } from "./StudioRolePanels";

function jobTerms(t: Dict, job: AudiobookJob, lang: "id" | "en"): string {
  if (job.scheme === "revenue_share") {
    return `${job.revenueSharePercent ?? 0}% ${t.mpRevenueShare}`;
  }
  return `${formatCount(job.priceCoins ?? 0, lang)} ${t.coins}`;
}

function projectTerms(t: Dict, project: AudiobookProject, lang: "id" | "en"): string {
  if (project.scheme === "revenue_share") {
    return `${project.revenueSharePercent ?? 0}% ${t.mpRevenueShare}`;
  }
  return `${formatCount(project.priceCoins ?? 0, lang)} ${t.coins}`;
}

function JobMeta({ job }: { job: AudiobookJob }) {
  const { t, lang } = useI18n();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge
          label={
            job.scheme === "revenue_share" ? t.mpSchemeRevenueShare : t.mpSchemeDirect
          }
          tone="ice"
        />
        <StatusBadge
          label={
            job.status === "open"
              ? t.mpStatusOpen
              : job.status === "filled"
                ? t.mpStatusFilled
                : job.status === "cancelled"
                  ? t.mpStatusCancelled
                  : t.ctStatusCompleted
          }
          tone={job.status === "open" ? "green" : job.status === "filled" ? "navy" : "muted"}
        />
      </div>
      <h3 className="mt-2 font-display text-xl font-bold leading-snug text-navy dark:text-white">
        {job.novel.title}
      </h3>
      <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
        {`${t.mpWriter}: ${job.writer.displayName} · ${languageName(job.language, lang)} · ${job.chaptersCount} ${t.chapters} · ${t.studioApplicationsCount.replace("{count}", String(job.applicationCount))}`}
      </p>
      <p className="mt-1.5 font-semibold text-ice-deep dark:text-ice-bright">
        {jobTerms(t, job, lang)}
      </p>
      {job.description && (
        <p className="mt-1.5 text-sm leading-relaxed text-ink/70 dark:text-white/70">
          {job.description}
        </p>
      )}
    </>
  );
}

export function StudioVoiceClient() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const { user, loading: authLoading, refreshBalance } = useAuth();

  const [profile, setProfile] = useState<VoiceProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [voiceLanguages, setVoiceLanguages] = useState<string[]>([]);
  const [sampleNote, setSampleNote] = useState("");
  const [bio, setBio] = useState("");
  const [vocalRange, setVocalRange] = useState("");
  const [accent, setAccent] = useState("");
  const [equipment, setEquipment] = useState("");
  const [rateNote, setRateNote] = useState("");
  const [acceptingJobs, setAcceptingJobs] = useState(true);
  const [turnaroundDays, setTurnaroundDays] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [openJobs, setOpenJobs] = useState<AudiobookJob[] | null>(null);
  const [filterLanguage, setFilterLanguage] = useState("");
  const [filterScheme, setFilterScheme] = useState("");
  const [myJobs, setMyJobs] = useState<AudiobookJob[] | null>(null);
  const [projects, setProjects] = useState<AudiobookProject[] | null>(null);
  const [myNovels, setMyNovels] = useState<StudioNovel[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Apply flow (per open job)
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [applyMessage, setApplyMessage] = useState("");
  const [appliedJobIds, setAppliedJobIds] = useState<Set<string>>(new Set());
  const [applyBusy, setApplyBusy] = useState(false);

  // Project progress inputs
  const [progressInputs, setProgressInputs] = useState<Record<string, string>>({});
  const [projectBusyId, setProjectBusyId] = useState<string | null>(null);

  // Post-a-job form
  const [jobNovelSlug, setJobNovelSlug] = useState("");
  const [jobScheme, setJobScheme] = useState<AudiobookScheme>("direct");
  const [jobPrice, setJobPrice] = useState("");
  const [jobPercent, setJobPercent] = useState("");
  const [jobChapters, setJobChapters] = useState("");
  const [jobLanguage, setJobLanguage] = useState("id");
  const [jobDescription, setJobDescription] = useState("");
  const [jobDeadlineDays, setJobDeadlineDays] = useState("");
  const [jobRevisions, setJobRevisions] = useState("2");
  const [postingJob, setPostingJob] = useState(false);

  // Applicants per my-job
  const [applicants, setApplicants] = useState<Record<string, AudiobookApplication[]>>({});
  const [applicantsLoadingId, setApplicantsLoadingId] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setNeedsLogin(false);
    const [profileR, openR, mineR, projectsR, novelsR] = await Promise.allSettled([
      fetchVoiceProfile(),
      fetchAudiobookJobs(false),
      fetchAudiobookJobs(true),
      fetchMyAudiobookProjects(),
      fetchMyNovels(),
    ]);
    const failures: unknown[] = [];
    if (profileR.status === "fulfilled") {
      setProfile(profileR.value);
      setProfileLoaded(true);
      if (profileR.value) {
        setVoiceLanguages(profileR.value.languages);
        setSampleNote(profileR.value.sampleNote);
        setBio(profileR.value.bio);
        setVocalRange(profileR.value.vocalRange);
        setAccent(profileR.value.accent);
        setEquipment(profileR.value.equipment);
        setRateNote(profileR.value.rateNote);
        setAcceptingJobs(profileR.value.acceptingJobs);
        setTurnaroundDays(
          profileR.value.turnaroundDays
            ? String(profileR.value.turnaroundDays)
            : "",
        );
      }
    } else failures.push(profileR.reason);
    if (openR.status === "fulfilled") setOpenJobs(openR.value);
    else {
      setOpenJobs([]);
      failures.push(openR.reason);
    }
    if (mineR.status === "fulfilled") setMyJobs(mineR.value);
    else {
      setMyJobs([]);
      failures.push(mineR.reason);
    }
    if (projectsR.status === "fulfilled") {
      setProjects(projectsR.value);
      setProgressInputs(
        Object.fromEntries(projectsR.value.map((p) => [p.id, String(p.deliveredChapters)])),
      );
    } else {
      setProjects([]);
      failures.push(projectsR.reason);
    }
    // Readers have no novels (403) — that is expected, not an error banner.
    if (novelsR.status === "fulfilled") {
      setMyNovels(novelsR.value);
      setJobNovelSlug((prev) => prev || novelsR.value[0]?.slug || "");
    } else {
      setMyNovels([]);
    }
    const first = failures[0];
    if (first instanceof ApiError && first.status === 401) setNeedsLogin(true);
    else if (first) setError(studioErrorMessage(t, first));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const header = (
    <StudioHeader
      title={t.studioVoiceTitle}
      subtitle={t.studioVoiceSubtitle}
      actions={
        <PendingLink href="/studio?section=voice" className={secondaryButtonClass}>
          {t.studioBackToStudio}
        </PendingLink>
      }
    />
  );

  if (authLoading) {
    return (
      <div className="pb-4">
        {header}
        <LoadingCards />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className="pb-4">
        {header}
        <LoginPrompt next="/studio/voice" />
      </div>
    );
  }

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (voiceLanguages.length === 0) {
      setError(t.studioErrVoiceLanguages);
      return;
    }
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveVoiceProfile({
        languages: voiceLanguages,
        sampleNote,
        bio,
        vocalRange,
        accent,
        equipment,
        rateNote,
        acceptingJobs,
        turnaroundDays: turnaroundDays ? Number(turnaroundDays) : null,
      });
      setProfile(saved);
      setNotice(t.studioVoiceProfileSaved);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function onApply(job: AudiobookJob) {
    if (!applyMessage.trim()) {
      setError(t.studioErrApplyMessage);
      return;
    }
    setApplyBusy(true);
    setError(null);
    setNotice(null);
    try {
      await applyAudiobookJob(job.id, applyMessage);
      setAppliedJobIds((prev) => new Set(prev).add(job.id));
      setApplyingJobId(null);
      setApplyMessage("");
      setOpenJobs((prev) =>
        (prev ?? []).map((j) =>
          j.id === job.id ? { ...j, applicationCount: j.applicationCount + 1 } : j,
        ),
      );
      setNotice(t.studioAppliedMsg);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setApplyBusy(false);
    }
  }

  async function onUpdateProgress(project: AudiobookProject) {
    const delivered = Number(progressInputs[project.id]);
    if (
      !Number.isInteger(delivered) ||
      delivered < 0 ||
      delivered > project.chaptersCount
    ) {
      setError(t.studioErrDelivered);
      return;
    }
    setProjectBusyId(project.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateAudiobookProgress(project.id, delivered);
      setProjects((prev) =>
        (prev ?? []).map((p) => (p.id === updated.id ? updated : p)),
      );
      setNotice(t.studioProgressSaved);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setProjectBusyId(null);
    }
  }

  async function onCompleteProject(project: AudiobookProject) {
    if (!(await confirm(t.studioConfirmCompleteProject))) return;
    setProjectBusyId(project.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await completeAudiobookProject(project.id);
      setProjects((prev) =>
        (prev ?? []).map((p) => (p.id === updated.id ? updated : p)),
      );
      setNotice(t.studioProjectCompletedMsg);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setProjectBusyId(null);
    }
  }

  async function onPostJob(e: FormEvent) {
    e.preventDefault();
    if (!jobNovelSlug) {
      setError(t.studioErrPickNovel);
      return;
    }
    const chapters = Number(jobChapters);
    if (!Number.isInteger(chapters) || chapters < 1) {
      setError(t.mpErrChapters);
      return;
    }
    const price = Number(jobPrice);
    const percent = Number(jobPercent);
    if (jobScheme === "direct" && (!Number.isInteger(price) || price < 1)) {
      setError(t.studioErrPriceCoins);
      return;
    }
    if (
      jobScheme === "revenue_share" &&
      (!Number.isInteger(percent) || percent < 1 || percent > 100)
    ) {
      setError(t.mpErrPercent);
      return;
    }
    setPostingJob(true);
    setError(null);
    setNotice(null);
    try {
      const job = await createAudiobookJob({
        novelSlug: jobNovelSlug,
        scheme: jobScheme,
        priceCoins: jobScheme === "direct" ? price : undefined,
        revenueSharePercent: jobScheme === "revenue_share" ? percent : undefined,
        chaptersCount: chapters,
        language: jobLanguage,
        description: jobDescription,
        deadlineDays: jobDeadlineDays ? Number(jobDeadlineDays) : undefined,
        revisionsIncluded: jobRevisions ? Number(jobRevisions) : undefined,
      });
      setMyJobs((prev) => [job, ...(prev ?? [])]);
      setJobDescription("");
      setNotice(t.studioAudiobookJobPosted);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setPostingJob(false);
    }
  }

  async function onToggleApplicants(job: AudiobookJob) {
    if (applicants[job.id]) {
      setApplicants((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      return;
    }
    setApplicantsLoadingId(job.id);
    setError(null);
    try {
      const detail = await fetchAudiobookJob(job.id);
      setApplicants((prev) => ({ ...prev, [job.id]: detail.applications }));
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setApplicantsLoadingId(null);
    }
  }

  async function onAcceptApplicant(job: AudiobookJob, application: AudiobookApplication) {
    if (!(await confirm(t.studioConfirmAcceptApplicant))) return;
    setAcceptingId(application.id);
    setError(null);
    setNotice(null);
    try {
      const project = await acceptAudiobookApplication(job.id, application.id);
      void refreshBalance();
      setMyJobs((prev) =>
        (prev ?? []).map((j) => (j.id === job.id ? { ...j, status: "filled" } : j)),
      );
      setApplicants((prev) => ({
        ...prev,
        [job.id]: (prev[job.id] ?? []).map((a) =>
          a.id === application.id ? { ...a, status: "accepted" } : a,
        ),
      }));
      setProjects((prev) => [project, ...(prev ?? [])]);
      setProgressInputs((prev) => ({ ...prev, [project.id]: "0" }));
      setNotice(t.studioApplicantAccepted);
    } catch (err) {
      setError(studioErrorMessage(t, err));
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <div className="pb-4">
      {header}
      <p className="mt-4 rounded-2xl border border-ice-deep/20 bg-ice-soft/60 px-4 py-3 text-sm font-medium leading-relaxed text-ink/75 dark:border-ice/25 dark:bg-ice/10 dark:text-white/75">
        {t.studioAudiobookNote}
      </p>
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {/* Recording room: active projects where I am the voice actor */}
      <StudioSection
        title={vt(t, "vstudio.roomTitle")}
        subtitle={vt(t, "vstudio.roomSubtitle")}
      >
        <VoiceRecordingRoom
          projects={(projects ?? []).filter(
            (project) =>
              project.voiceActor.id === user.id && project.status === "active",
          )}
          onChanged={() => setReloadKey((k) => k + 1)}
        />
      </StudioSection>

      {/* Voice profile */}
      <StudioSection
        title={t.studioVoiceProfileTitle}
        subtitle={t.studioVoiceProfileHint}
        actions={
          profileLoaded ? (
            <StatusBadge
              label={profile ? t.studioActive : t.studioInactive}
              tone={profile ? "green" : "muted"}
            />
          ) : undefined
        }
      >
        {!profileLoaded ? (
          <LoadingCards count={1} />
        ) : (
          <>
          <form onSubmit={onSaveProfile} noValidate className="grid gap-5">
            <fieldset>
              <legend className={labelClass}>{t.studioVoiceLanguages}</legend>
              <p className="mt-1 text-sm text-ink/60 dark:text-white/60">
                {t.studioVoiceLanguagesHint}
              </p>
              <div className="mt-2 grid gap-x-4 sm:grid-cols-3 lg:grid-cols-4">
                {MARKET_LANGUAGES.map((code) => (
                  <label
                    key={code}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink/85 dark:text-white/85"
                  >
                    <input
                      type="checkbox"
                      checked={voiceLanguages.includes(code)}
                      onChange={(e) =>
                        setVoiceLanguages((prev) =>
                          e.target.checked
                            ? [...prev, code]
                            : prev.filter((c) => c !== code),
                        )
                      }
                      className="h-5 w-5 shrink-0 accent-ice-deep"
                    />
                    {languageName(code, lang)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className={labelClass} htmlFor="voice-sample">
                {t.studioVoiceSampleNote}
              </label>
              <textarea
                id="voice-sample"
                className={`${inputClass} min-h-[80px] resize-y`}
                value={sampleNote}
                placeholder={t.studioVoiceSampleNotePlaceholder}
                onChange={(e) => setSampleNote(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="voice-bio">
                {t.mpCapabilityBio}
              </label>
              <textarea
                id="voice-bio"
                className={`${inputClass} min-h-[80px] resize-y`}
                value={bio}
                placeholder={t.studioVoiceBioPlaceholder}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="voice-range" className={labelClass}>{t.profileVocalRange}</label>
                <input id="voice-range" value={vocalRange} onChange={(e) => setVocalRange(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="voice-accent" className={labelClass}>{t.profileAccent}</label>
                <input id="voice-accent" value={accent} onChange={(e) => setAccent(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="voice-equipment" className={labelClass}>{t.profileEquipment}</label>
                <input id="voice-equipment" value={equipment} onChange={(e) => setEquipment(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="voice-rate" className={labelClass}>{t.profileRateNote}</label>
                <input id="voice-rate" value={rateNote} onChange={(e) => setRateNote(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="voice-turnaround" className={labelClass}>{t.profileTurnaround}</label>
                <input id="voice-turnaround" type="number" min={1} max={365} value={turnaroundDays} onChange={(e) => setTurnaroundDays(e.target.value)} className={inputClass} />
              </div>
              <label className="flex min-h-[48px] items-center gap-2 font-semibold text-ink/80 dark:text-white/80">
                <input type="checkbox" checked={acceptingJobs} onChange={(e) => setAcceptingJobs(e.target.checked)} className="h-5 w-5 accent-[#0284c7]" />
                {t.talentAccepting}
              </label>
            </div>
            <div>
              <button type="submit" disabled={savingProfile} className={primaryButtonClass}>
                {savingProfile ? t.studioSaving : t.studioSaveVoiceProfile}
              </button>
            </div>
          </form>
          <div className="mt-5 border-t border-ice-deep/10 pt-4 dark:border-white/10">
            <h3 className="font-display text-lg font-bold text-navy dark:text-white">
              {t.voiceSampleTitle}
            </h3>
            <p className="mt-1 text-sm text-ink/60 dark:text-white/60">
              {t.voiceSampleHint}
            </p>
            <label className="mt-3 inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-ice-soft px-5 font-bold text-ice-deep transition hover:bg-ice-soft/70 dark:bg-white/10 dark:text-ice-bright">
              {t.voiceSampleUpload}
              <input
                type="file"
                accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  await uploadVoiceSample(file);
                  setReloadKey((k) => k + 1);
                }}
              />
            </label>
            <div className="mt-4 max-w-xl">
              <h4 className="text-sm font-extrabold text-navy dark:text-white">
                {vt(t, "vstudio.sampleRecord")}
              </h4>
              <p className="mt-1 text-sm text-ink/60 dark:text-white/60">
                {vt(t, "vstudio.sampleRecordHint")}
              </p>
              <div className="mt-2">
                <VoiceRecorder
                  onTake={async (blob, _duration, mimeType) => {
                    const file = new File(
                      [blob],
                      takeFileName(0, 1, mimeType).replace("bab-0", "sampel"),
                      { type: mimeType },
                    );
                    await uploadVoiceSample(file);
                    setNotice(vt(t, "vstudio.sampleRecorded"));
                    setReloadKey((k) => k + 1);
                  }}
                />
              </div>
            </div>
            {profile?.hasSample ? (
              <audio
                controls
                preload="none"
                src={`/api/v1/voice-samples/${user.id}`}
                className="mt-3 min-h-[44px] w-full max-w-md"
              />
            ) : (
              <p className="mt-3 text-sm text-ink/60 dark:text-white/60">
                {t.profVoiceNoSample}
              </p>
            )}
          </div>
          </>
        )}
      </StudioSection>

      {/* Open jobs */}
      <StudioSection title={t.studioAudiobookOpenJobs}>
        <div className="mb-4 flex flex-wrap gap-3">
          <label className="text-sm font-bold text-ink/70 dark:text-white/70">
            {t.studioFilterLanguage}
            <select
              value={filterLanguage}
              onChange={(e) => setFilterLanguage(e.target.value)}
              className="ml-2 min-h-[44px] rounded-xl border border-ice-deep/25 bg-white px-2 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
            >
              <option value="">{t.studioFilterAll}</option>
              {[...new Set((openJobs ?? []).map((job) => job.language))].map(
                (language) => (
                  <option key={language} value={language}>
                    {languageName(language, lang)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="text-sm font-bold text-ink/70 dark:text-white/70">
            {t.mpSchemeDirect} / {t.mpSchemeRevenueShare}
            <select
              value={filterScheme}
              onChange={(e) => setFilterScheme(e.target.value)}
              className="ml-2 min-h-[44px] rounded-xl border border-ice-deep/25 bg-white px-2 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
            >
              <option value="">{t.studioFilterAll}</option>
              <option value="direct">{t.mpSchemeDirect}</option>
              <option value="revenue_share">{t.mpSchemeRevenueShare}</option>
            </select>
          </label>
        </div>
        {openJobs === null ? (
          <LoadingCards count={2} />
        ) : openJobs.length === 0 ? (
          <EmptyState title={t.studioAudiobookOpenJobsEmpty} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {openJobs
              .filter(
                (job) =>
                  (!filterLanguage || job.language === filterLanguage) &&
                  (!filterScheme || job.scheme === filterScheme),
              )
              .map((job) => {
              const isMine = job.writer.id === user.id;
              const applied = appliedJobIds.has(job.id);
              return (
                <article
                  key={job.id}
                  className="flex flex-col rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  <JobMeta job={job} />
                  <div className="mt-auto pt-4">
                    {isMine ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.ctYouWriter}
                      </p>
                    ) : applied ? (
                      <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                        {t.studioAppliedMsg}
                      </p>
                    ) : applyingJobId === job.id ? (
                      <div>
                        <label className={labelClass} htmlFor={`apply-${job.id}`}>
                          {t.studioApplyMessage}
                        </label>
                        <textarea
                          id={`apply-${job.id}`}
                          className={`${inputClass} min-h-[90px] resize-y`}
                          value={applyMessage}
                          placeholder={t.studioApplyMessagePlaceholder}
                          onChange={(e) => setApplyMessage(e.target.value)}
                        />
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={applyBusy}
                            onClick={() => void onApply(job)}
                            className={primaryButtonClass}
                          >
                            {applyBusy ? t.submitting : t.studioApplySubmit}
                          </button>
                          <button
                            type="button"
                            disabled={applyBusy}
                            onClick={() => setApplyingJobId(null)}
                            className={secondaryButtonClass}
                          >
                            {t.studioCancel}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setApplyingJobId(job.id);
                          setApplyMessage("");
                        }}
                        className={primaryButtonClass}
                      >
                        {t.studioApply}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </StudioSection>

      {/* My projects */}
      <StudioSection title={t.studioAudiobookProjects}>
        {projects === null ? (
          <LoadingCards count={2} />
        ) : projects.length === 0 ? (
          <EmptyState title={t.studioAudiobookProjectsEmpty} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((project) => {
              const isVoiceActor = project.voiceActor.id === user.id;
              const busy = projectBusyId === project.id;
              return (
                <article
                  key={project.id}
                  className="flex flex-col rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={
                        project.scheme === "revenue_share"
                          ? t.mpSchemeRevenueShare
                          : t.mpSchemeDirect
                      }
                      tone="ice"
                    />
                    <StatusBadge
                      label={
                        project.status === "active"
                          ? t.ctStatusActive
                          : project.status === "completed"
                            ? t.ctStatusCompleted
                            : t.ctStatusCancelled
                      }
                      tone={
                        project.status === "active"
                          ? "green"
                          : project.status === "completed"
                            ? "navy"
                            : "muted"
                      }
                    />
                  </div>
                  <h3 className="mt-2 font-display text-xl font-bold leading-snug text-navy dark:text-white">
                    {project.novel.title}
                  </h3>
                  <p className="mt-1 text-sm text-ink/70 dark:text-white/70">
                    {`${t.studioProjectWriter}: ${project.writer.displayName} · ${t.studioProjectVoiceActor}: ${project.voiceActor.displayName}${isVoiceActor ? ` (${t.studioYouVoiceActor})` : ` (${t.ctYouWriter})`}`}
                  </p>
                  <p className="mt-1.5 font-semibold text-ice-deep dark:text-ice-bright">
                    {projectTerms(t, project, lang)} · {languageName(project.language, lang)}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-ink/70 dark:text-white/70">
                    {`${t.ctProgress}: ${t.studioProgressOf.replace("{done}", String(project.deliveredChapters)).replace("{total}", String(project.chaptersCount))}`}
                  </p>
                  <div
                    aria-hidden="true"
                    className="mt-2 h-2 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
                  >
                    <div
                      className="h-full rounded-full bg-ice"
                      style={{
                        width: `${
                          project.chaptersCount > 0
                            ? Math.min(
                                100,
                                (project.deliveredChapters / project.chaptersCount) * 100,
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  {project.status === "active" && (
                    <div className="mt-auto flex flex-wrap items-end gap-2 pt-4">
                      {isVoiceActor && (
                        <>
                          <div className="w-36">
                            <label
                              className={labelClass}
                              htmlFor={`progress-${project.id}`}
                            >
                              {t.studioDeliveredChapters}
                            </label>
                            <input
                              id={`progress-${project.id}`}
                              type="number"
                              min={0}
                              max={project.chaptersCount}
                              step={1}
                              inputMode="numeric"
                              className={inputClass}
                              value={progressInputs[project.id] ?? ""}
                              onChange={(e) =>
                                setProgressInputs((prev) => ({
                                  ...prev,
                                  [project.id]: e.target.value,
                                }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onUpdateProgress(project)}
                            className={primaryButtonClass}
                          >
                            {busy ? t.studioSaving : t.studioUpdateProgress}
                          </button>
                        </>
                      )}
                      {!isVoiceActor && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onCompleteProject(project)}
                          className={secondaryButtonClass}
                        >
                          {t.studioCompleteProject}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!(await confirm(t.voiceConfirmCancelProject, { destructive: true }))) return;
                          void cancelAudiobookProject(project.id).then(() =>
                            setReloadKey((k) => k + 1),
                          );
                        }}
                        className={secondaryButtonClass}
                      >
                        {t.voiceCancelProject}
                      </button>
                    </div>
                  )}
                  <StudioDealActions
                    refType="audiobook_project"
                    id={project.id}
                    status={project.status}
                    onChanged={() => setReloadKey((k) => k + 1)}
                  />
                  <VoiceDeliveries
                    project={project}
                    isVoiceActor={isVoiceActor}
                    isWriter={!isVoiceActor}
                    onChanged={() => setReloadKey((k) => k + 1)}
                  />
                </article>
              );
            })}
          </div>
        )}
      </StudioSection>

      {/* Writer side: post a job */}
      <StudioSection
        title={t.studioPostAudiobookJob}
        subtitle={t.studioPostAudiobookJobSubtitle}
      >
        {myNovels.length === 0 ? (
          <EmptyState
            title={t.studioNoNovelsForJob}
            action={
              <Link href="/studio/novels/new" className={primaryButtonClass}>
                {t.studioWriteNew}
              </Link>
            }
          />
        ) : (
          <form onSubmit={onPostJob} noValidate className="grid gap-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="audiobook-novel">
                  {t.studioPickNovel}
                </label>
                <select
                  id="audiobook-novel"
                  className={inputClass}
                  value={jobNovelSlug}
                  onChange={(e) => setJobNovelSlug(e.target.value)}
                >
                  {myNovels.map((novel) => (
                    <option key={novel.id} value={novel.slug}>
                      {novel.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="audiobook-scheme">
                  {t.mpScheme}
                </label>
                <select
                  id="audiobook-scheme"
                  className={inputClass}
                  value={jobScheme}
                  onChange={(e) => setJobScheme(e.target.value as AudiobookScheme)}
                >
                  <option value="direct">{t.mpSchemeDirect}</option>
                  <option value="revenue_share">{t.mpSchemeRevenueShare}</option>
                </select>
              </div>
              {jobScheme === "direct" ? (
                <div>
                  <label className={labelClass} htmlFor="audiobook-price">
                    {t.studioPriceCoins}
                  </label>
                  <input
                    id="audiobook-price"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    className={inputClass}
                    value={jobPrice}
                    onChange={(e) => setJobPrice(e.target.value)}
                  />
                </div>
              ) : (
                <div>
                  <label className={labelClass} htmlFor="audiobook-percent">
                    {t.mpPercent}
                  </label>
                  <input
                    id="audiobook-percent"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    inputMode="numeric"
                    className={inputClass}
                    value={jobPercent}
                    onChange={(e) => setJobPercent(e.target.value)}
                  />
                </div>
              )}
              <div>
                <label className={labelClass} htmlFor="audiobook-chapters">
                  {t.mpChaptersCount}
                </label>
                <input
                  id="audiobook-chapters"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  className={inputClass}
                  value={jobChapters}
                  onChange={(e) => setJobChapters(e.target.value)}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="audiobook-language">
                  {t.studioJobLanguage}
                </label>
                <select
                  id="audiobook-language"
                  className={inputClass}
                  value={jobLanguage}
                  onChange={(e) => setJobLanguage(e.target.value)}
                >
                  {MARKET_LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {languageName(code, lang)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="audiobook-description">
                {`${t.mpDescription} `}
                <span className="font-semibold text-ink/50 dark:text-white/50">
                  ({t.mpOptional})
                </span>
              </label>
              <textarea
                id="audiobook-description"
                className={`${inputClass} min-h-[90px] resize-y`}
                value={jobDescription}
                placeholder={t.mpDescriptionPlaceholder}
                onChange={(e) => setJobDescription(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="audiobook-deadline">{t.jobDeadlineDays}</label>
                <input id="audiobook-deadline" type="number" min={1} max={365} value={jobDeadlineDays} onChange={(e) => setJobDeadlineDays(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="audiobook-revisions">{t.jobRevisionsIncluded}</label>
                <input id="audiobook-revisions" type="number" min={0} max={20} value={jobRevisions} onChange={(e) => setJobRevisions(e.target.value)} className={inputClass} />
              </div>
            </div>
            <div>
              <button type="submit" disabled={postingJob} className={primaryButtonClass}>
                {postingJob ? t.submitting : t.studioCreateAudiobookJob}
              </button>
            </div>
          </form>
        )}
      </StudioSection>

      {/* Writer side: my jobs + applicants */}
      <StudioSection title={t.studioMyAudiobookJobs}>
        {myJobs === null ? (
          <LoadingCards count={2} />
        ) : myJobs.length === 0 ? (
          <EmptyState title={t.studioMyAudiobookJobsEmpty} />
        ) : (
          <div className="grid gap-4">
            {myJobs.map((job) => (
              <article
                key={job.id}
                className="rounded-2xl border border-ice-deep/15 p-5 dark:border-white/10"
              >
                <JobMeta job={job} />
                <p className="mt-1 text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {formatDate(job.createdAt, lang)}
                </p>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={applicantsLoadingId === job.id}
                    aria-expanded={Boolean(applicants[job.id])}
                    onClick={() => void onToggleApplicants(job)}
                    className={secondaryButtonClass}
                  >
                    {applicantsLoadingId === job.id
                      ? t.mpLoading
                      : `${t.studioApplicants} (${job.applicationCount})`}
                  </button>
                </div>
                {applicants[job.id] && (
                  <div className="mt-4 border-t border-ice-deep/10 pt-4 dark:border-white/10">
                    {applicants[job.id].length === 0 ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.studioNoApplicants}
                      </p>
                    ) : (
                      <ul className="grid gap-3">
                        {applicants[job.id].map((application) => (
                          <li
                            key={application.id}
                            className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-ice-soft/50 px-4 py-3 dark:bg-graphite/60"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <strong className="text-navy dark:text-white">
                                  {application.applicant.displayName}
                                </strong>
                                <StatusBadge
                                  label={
                                    application.status === "accepted"
                                      ? t.mpBidStatusAccepted
                                      : application.status === "rejected"
                                        ? t.mpBidStatusRejected
                                        : application.status === "withdrawn"
                                          ? t.mpBidStatusWithdrawn
                                          : t.mpBidStatusPending
                                  }
                                  tone={
                                    application.status === "accepted"
                                      ? "green"
                                      : application.status === "pending"
                                        ? "ice"
                                        : "muted"
                                  }
                                />
                              </span>
                              {application.message && (
                                <span className="mt-1 block text-sm leading-relaxed text-ink/70 dark:text-white/70">
                                  {application.message}
                                </span>
                              )}
                              <span className="mt-1 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                                {formatDate(application.createdAt, lang)}
                              </span>
                            </span>
                            {job.status === "open" && application.status === "pending" && (
                              <button
                                type="button"
                                disabled={acceptingId === application.id}
                                onClick={() => void onAcceptApplicant(job, application)}
                                className={primaryButtonClass}
                              >
                                {acceptingId === application.id
                                  ? t.submitting
                                  : t.studioAcceptApplicant}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </StudioSection>

      {/* Role extras: session log, voice stats, pronunciation. */}
      <VoiceRolePanel />
    </div>
  );
}
