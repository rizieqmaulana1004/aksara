"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Voice Over studio: voice profile (saving activates voice_over),
// open audiobook jobs + apply, my projects with progress, and the
// writer side (post a job, review applicants, accept).
// Direct-scheme escrow is live (000031): hold at accept, release per accepted audio chapter.

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { API_URL, ApiError } from "@/lib/api";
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
  fetchEarningsBreakdown,
  fetchEarningsSeries,
  type EarningsSeries,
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
  ghostButtonClass,
  inputClass,
  labelClass,
  languageName,
  primaryButtonClass,
  secondaryButtonClass,
} from "./MarketplaceUi";
import {
  EmptyState,
  LoadingCards,
  StudioSection,
  formatDate,
  studioErrorMessage,
  studioPageClass,
} from "./StudioUi";
import { PendingLink } from "./PendingLink";
import { VoiceDeliveries } from "./VoiceDeliveries";
import { VoiceRecordingRoom } from "./VoiceRecordingRoom";
import { VoiceRecorder } from "./VoiceRecorder";
import { vt } from "@/lib/voiceText";
import { formatDuration, takeFileName } from "@/lib/voiceTakes";
import { VoiceAudioPlayer } from "./VoiceAudioPlayer";
import { StudioDealActions } from "./StudioDealActions";
import { StudioSubTabs, VoiceRolePanel } from "./StudioRolePanels";
import {
  CreatorStats,
  CreatorStudioFrame,
  CreatorWorkActions,
  CreatorWorkNav,
  CreatorHeadline,
  type CreatorTopTab,
} from "./CreatorStudioFrame";
import { fetchMyVoiceOffers } from "@/lib/creatorOffersApi";
import type { CreatorOffer, CreatorWork } from "@/lib/creatorStudio";
import { fetchMyAchievements } from "@/lib/api";
import type { MyAchievements } from "@/lib/achievements";
import {
  resolveStudioSection,
  type StudioSectionKey,
} from "@/lib/studioShell";
import { TalentPackagesEditor } from "./TalentPackagesEditor";
import { StudioDealExtras } from "./StudioDealExtras";
import {
  withdrawAudiobookApplication,
  type TalentPackage,
} from "@/lib/roleWorkflows";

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
      <h3 className="mt-2 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
        {job.novel.title}
      </h3>
      <p className="aks-meta mt-1">
        {`${t.mpWriter}: ${job.writer.displayName} · ${languageName(job.language, lang)} · ${job.chaptersCount} ${t.chapters} · ${t.studioApplicationsCount.replace("{count}", String(job.applicationCount))}`}
      </p>
      <p className="mt-1.5 text-[15px] font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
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
  const [packages, setPackages] = useState<TalentPackage[]>([]);
  const [availableFrom, setAvailableFrom] = useState("");
  const [weeklyHours, setWeeklyHours] = useState("");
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
  // Sample file staged for preview — picking a file must not
  // publish it as the public voice sample immediately.
  const [pendingSample, setPendingSample] = useState<{
    file: File;
    url: string;
    duration: number | null;
    state: "preview" | "sending" | "sent" | "error";
  } | null>(null);

  // Canonical StudioShell taxonomy. Fitur khas stay as sub-tabs:
  // Ruang Kerja = recording room + sessions/pronunciation;
  // Lowongan = open jobs + post a job + my posted jobs; Antrean =
  // my projects. Sections stay mounted (hidden) so recorder and
  // form state survive switching.
  const [section, setSection] = useState<StudioSectionKey>("queue");
  const [home, setHome] = useState(true);
  const [offers, setOffers] = useState<CreatorOffer[]>([]);
  const [series, setSeries] = useState<EarningsSeries | null>(null);
  const [voiceEarnings, setVoiceEarnings] = useState<number | null>(null);
  const [achievements, setAchievements] = useState<MyAchievements | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<"room" | "panel">("room");
  const [jobsTab, setJobsTab] = useState<"open" | "post" | "mine">("open");
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("section");
    setSection(resolveStudioSection("voice", param));
    if (param) setHome(false);
    if (param === "panel") setWorkspaceTab("panel");
    if (param === "post") setJobsTab("post");
    if (param === "myjobs") setJobsTab("mine");
  }, []);
  function selectSection(next: StudioSectionKey) {
    setHome(false);
    setSection(next);
    const url = new URL(window.location.href);
    url.searchParams.set("section", next);
    window.history.replaceState(null, "", url);
  }
  const L = (id: string, en: string) => (lang === "id" ? id : en);

  // Apply flow (per open job)
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [applyMessage, setApplyMessage] = useState("");
  const [applyCounter, setApplyCounter] = useState("");
  const [appliedJobIds, setAppliedJobIds] = useState<Set<string>>(new Set());
  const [appliedApplications, setAppliedApplications] = useState<Record<string, string>>({});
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
    const [profileR, openR, mineR, projectsR, novelsR, offersR, seriesR, earningsR, achievementsR] = await Promise.allSettled([
      fetchVoiceProfile(),
      fetchAudiobookJobs(false),
      fetchAudiobookJobs(true),
      fetchMyAudiobookProjects(),
      fetchMyNovels(),
      fetchMyVoiceOffers(),
      fetchEarningsSeries(90),
      fetchEarningsBreakdown(),
      fetchMyAchievements(),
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
        setPackages(profileR.value.packages ?? []);
        setAvailableFrom(profileR.value.availableFrom ?? "");
        setWeeklyHours(
          profileR.value.weeklyHours ? String(profileR.value.weeklyHours) : "",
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
    if (offersR.status === "fulfilled") setOffers(offersR.value);
    if (seriesR.status === "fulfilled") setSeries(seriesR.value);
    if (earningsR.status === "fulfilled") setVoiceEarnings(earningsR.value.byRole.voiceOver);
    if (achievementsR.status === "fulfilled") setAchievements(achievementsR.value);
    const first = failures[0];
    if (first instanceof ApiError && first.status === 401) setNeedsLogin(true);
    else if (first) setError(studioErrorMessage(t, first));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const header = <CreatorHeadline title={lang === "id" ? "Studio Voice Over" : "Voice Over Studio"} iconPath="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />;

  if (authLoading) {
    return (
      <div className={studioPageClass}>
        {header}
        <LoadingCards />
      </div>
    );
  }
  if (!user || needsLogin) {
    return (
      <div className={studioPageClass}>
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
        packages,
        availableFrom: availableFrom || null,
        weeklyHours: weeklyHours ? Number(weeklyHours) : null,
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
      const counter = Number(applyCounter);
      const application = await applyAudiobookJob(
        job.id,
        applyMessage,
        counter > 0
          ? job.scheme === "direct"
            ? { priceCoins: counter }
            : { revenuePercent: Math.min(80, counter) }
          : undefined,
      );
      setAppliedJobIds((prev) => new Set(prev).add(job.id));
      setAppliedApplications((prev) => ({ ...prev, [job.id]: application.id }));
      setApplyingJobId(null);
      setApplyMessage("");
      setApplyCounter("");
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

  const activeProjects = (projects ?? []).filter(
    (project) => project.status === "active",
  );

  const myProjects = (projects ?? []).filter((project) => project.voiceActor.id === user.id);
  const myActiveProjects = myProjects.filter((project) => project.status === "active");
  const topTab: CreatorTopTab = home ? "home" : section === "earnings" ? "stats" : "work";
  const goTopTab = (next: CreatorTopTab) => {
    if (next === "home") { setHome(true); setSection("queue"); }
    else if (next === "stats") selectSection("earnings");
    else selectSection("queue");
  };
  const monthPrefix = new Intl.DateTimeFormat("en-CA", { timeZone: series?.timezone ?? "Asia/Jakarta", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const monthEarnings = series ? series.points.filter((pt) => pt.date.startsWith(monthPrefix)).reduce((sum, pt) => sum + (pt.byCategory.voice_over ?? 0), 0) : 0;
  const gelar = achievements?.items.filter((i) => i.category === "voice" && i.unlocked).sort((a, b) => b.tier - a.tier)[0];
  const works: CreatorWork[] = myProjects.map((project) => ({ novelId: project.novel.id, title: project.novel.title, status: project.status, earningsCoins: project.escrowReleased ?? 0, createdAt: project.createdAt }));
  const workNav = topTab === "work" ? (
    <>
      <CreatorWorkActions
        workIconPath="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3"
        onNewJob={() => { setJobsTab("open"); selectSection("jobs"); }}
        onWorkStudio={() => { setWorkspaceTab("room"); selectSection("workspace"); }}
      />
      <CreatorWorkNav
        label={L("Bagian pekerjaan", "Job sections")}
        items={[
          { key: "queue", label: L("Proyek", "Projects"), badge: myActiveProjects.length, active: section === "queue", onClick: () => selectSection("queue") },
          { key: "workspace", label: L("Studio Kerja", "Work Studio"), active: section === "workspace", onClick: () => selectSection("workspace") },
          { key: "jobs", label: L("Lowongan & Kontrak", "Jobs & Contracts"), active: section === "jobs", onClick: () => selectSection("jobs") },
          { key: "profile", label: L("Profil & Portofolio", "Profile & Portfolio"), active: section === "profile", onClick: () => selectSection("profile") },
        ]}
      />
    </>
  ) : undefined;
  return (
    <CreatorStudioFrame
      title={L("Studio Voice Over", "Voice Over Studio")}
      iconPath="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3"
      topTab={topTab}
      onTopTab={goTopTab}
      belowTabs={workNav}
    >
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="mt-6 min-w-0">
      {home && (
        <section aria-label={L("Beranda", "Home")} className="aks-page-in">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-ink dark:text-white">{L(`Halo, ${user.displayName}`, `Hi, ${user.displayName}`)}</h2>
            {gelar && <span className="aks-badge bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">{lang === "id" ? gelar.titleId : gelar.titleEn}</span>}
          </div>
          <div className="aks-stagger aks-stagger-in mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: L("Antrean proyek", "Project queue"), value: formatCount(myActiveProjects.length, lang), hint: L("proyek berjalan", "active projects"), onClick: () => selectSection("queue") },
              { label: L("Kontrak aktif", "Active contracts"), value: formatCount(myActiveProjects.length, lang), hint: L("audiobook", "audiobooks"), onClick: () => selectSection("queue") },
              { label: L("Pendapatan bulan ini", "Earnings this month"), value: formatCount(monthEarnings, lang), hint: t.coins, onClick: () => selectSection("earnings") },
              { label: L("Gelar", "Title"), value: gelar ? (lang === "id" ? gelar.titleId : gelar.titleEn) : "—", hint: gelar ? `${L("tingkat", "tier")} ${gelar.tier}` : L("belum ada", "none yet"), onClick: () => selectSection("profile") },
            ].map((card) => (
              <button key={card.label} type="button" onClick={card.onClick} className="aks-card aks-card-pad-compact text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60 dark:hover:bg-white/[0.04]">
                <span className="aks-stat-label block">{card.label}</span>
                <span className="aks-stat-num mt-1 block break-words">{card.value}</span>
                <span className="aks-meta mt-0.5 block">{card.hint}</span>
              </button>
            ))}
          </div>
          {myActiveProjects.length > 0 && (
            <div className="aks-stagger aks-stagger-in mt-6 grid gap-3 md:grid-cols-2">
              {myActiveProjects.slice(0, 4).map((project) => (
                <button key={project.id} type="button" onClick={() => { setWorkspaceTab("room"); selectSection("workspace"); }} className="aks-card aks-card-pad text-left transition hover:border-ice-calm/70 hover:bg-ice-soft/40 dark:hover:bg-white/[0.04]">
                  <span className="block truncate font-reader text-[18px] font-bold text-ink dark:text-white">{project.novel.title}</span>
                  <span className="aks-meta mt-2 block tabular-nums">{`${project.deliveredChapters}/${project.chaptersCount} ${t.chapters} · ${projectTerms(t, project, lang)}`}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {!home && section === "workspace" && (
        <StudioSubTabs
          idPrefix="voice-workspace"
          label={L("Ruang Kerja", "Workspace")}
          tabs={[
            { key: "room" as const, label: L("Ruang Rekaman", "Recording Room") },
            {
              key: "panel" as const,
              label: L("Sesi & Pelafalan", "Sessions & Pronunciation"),
            },
          ]}
          active={workspaceTab}
          onChange={setWorkspaceTab}
        />
      )}
      {!home && section === "jobs" && (
        <StudioSubTabs
          idPrefix="voice-jobs"
          label={L("Lowongan", "Jobs")}
          tabs={[
            { key: "open" as const, label: L("Lowongan Terbuka", "Open Jobs") },
            { key: "post" as const, label: L("Pasang Lowongan", "Post a Job") },
            { key: "mine" as const, label: L("Lowonganku", "My Jobs") },
          ]}
          active={jobsTab}
          onChange={setJobsTab}
        />
      )}
      {/* Recording room: active projects where I am the voice actor */}
      <div className={!home && section === "workspace" && workspaceTab === "room" ? "mt-5" : "hidden"}>
      <StudioSection
        hideTitle
        title={vt(t, "vstudio.roomTitle")}
        subtitle={vt(t, "vstudio.roomSubtitle")}
        className="mt-0 !border-t-0 !pt-0"
      >
        <VoiceRecordingRoom
          projects={(projects ?? []).filter(
            (project) =>
              project.voiceActor.id === user.id && project.status === "active",
          )}
          onChanged={() => setReloadKey((k) => k + 1)}
        />
      </StudioSection>
      </div>

      {/* Voice profile */}
      <div className={!home && section === "profile" ? "" : "hidden"}>
      <StudioSection
        title={t.studioVoiceProfileTitle}
        subtitle={t.studioVoiceProfileHint}
        className="mt-0 !border-t-0 !pt-0"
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
              <p className="aks-meta mt-1">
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
                      className="h-5 w-5 shrink-0 accent-[#0369a1]"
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
            <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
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
                <input type="checkbox" checked={acceptingJobs} onChange={(e) => setAcceptingJobs(e.target.checked)} className="h-5 w-5 accent-[#0369a1]" />
                {t.talentAccepting}
              </label>
            </div>
            <TalentPackagesEditor
              idPrefix="voice"
              packages={packages}
              onPackagesChange={setPackages}
              availability={{ availableFrom, weeklyHours }}
              onAvailabilityChange={(next) => {
                setAvailableFrom(next.availableFrom);
                setWeeklyHours(next.weeklyHours);
              }}
            />
            <div>
              <button type="submit" disabled={savingProfile} className={primaryButtonClass}>
                {savingProfile ? t.studioSaving : t.studioSaveVoiceProfile}
              </button>
            </div>
          </form>
          <div className="mt-5 border-t aks-divider pt-4">
            <h3 className="aks-h2">
              {t.voiceSampleTitle}
            </h3>
            <p className="aks-meta mt-1">
              {t.voiceSampleHint}
            </p>
            <label className="aks-btn-secondary mt-3 cursor-pointer">
              {t.voiceSampleUpload}
              <input
                type="file"
                accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,audio/aac,audio/amr,audio/3gpp,.mp3,.m4a,.mp4,.wav,.ogg,.opus,.webm,.aac,.amr,.3gp,.3ga"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setError(null);
                  setNotice(null);
                  setPendingSample((prev) => {
                    if (prev) URL.revokeObjectURL(prev.url);
                    return {
                      file,
                      url: URL.createObjectURL(file),
                      duration: null,
                      state: "preview",
                    };
                  });
                }}
              />
            </label>
            {pendingSample && (
              <div className="mt-3 max-w-md rounded-xl border border-ice-deep/20 bg-ice-soft/50 p-3 dark:border-white/15 dark:bg-white/5">
                <p className="break-all text-sm font-semibold text-navy dark:text-white">
                  {pendingSample.file.name}
                </p>
                <p className="mt-0.5 text-sm font-medium text-ink/70 dark:text-white/70">
                  {`${(pendingSample.file.size / (1024 * 1024)).toFixed(1)} MB · ${
                    pendingSample.duration !== null
                      ? formatDuration(pendingSample.duration)
                      : lang === "id"
                        ? "durasi tidak terbaca dari file"
                        : "duration not readable from file"
                  }`}
                </p>
                <VoiceAudioPlayer
                  src={pendingSample.url}
                  className="mt-2 min-h-[44px] w-full"
                  ariaLabel={lang === "id" ? "Pratinjau contoh suara" : "Voice sample preview"}
                  onDuration={(seconds) =>
                    setPendingSample((prev) =>
                      prev && prev.url === pendingSample.url
                        ? { ...prev, duration: seconds }
                        : prev,
                    )
                  }
                />
                <p className="mt-2 text-sm font-semibold text-ice-deep dark:text-ice-bright" role="status">
                  {pendingSample.state === "sent"
                    ? lang === "id"
                      ? "Contoh suara terpasang dan tampil di profilmu."
                      : "Voice sample installed and shown on your profile."
                    : pendingSample.state === "sending"
                      ? lang === "id"
                        ? "Mengunggah…"
                        : "Uploading…"
                      : pendingSample.state === "error"
                        ? lang === "id"
                          ? "Unggahan gagal — file masih di sini, coba lagi."
                          : "Upload failed — the file is still here, try again."
                        : lang === "id"
                          ? "Belum terpasang. Dengarkan dulu, lalu pasang kalau sudah benar."
                          : "Not installed yet. Listen first, then install when it is right."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pendingSample.state !== "sent" && (
                    <button
                      type="button"
                      disabled={pendingSample.state === "sending"}
                      onClick={async () => {
                        const staged = pendingSample;
                        setError(null);
                        setPendingSample({ ...staged, state: "sending" });
                        try {
                          await uploadVoiceSample(staged.file);
                          setPendingSample({ ...staged, state: "sent" });
                          setNotice(vt(t, "vstudio.sampleRecorded"));
                          setReloadKey((k) => k + 1);
                        } catch (err) {
                          // Never fail silently: a rejected format or a
                          // slow phone upload must say what happened.
                          setPendingSample({ ...staged, state: "error" });
                          setError(studioErrorMessage(t, err));
                        }
                      }}
                      className={primaryButtonClass}
                    >
                      {pendingSample.state === "sending"
                        ? lang === "id"
                          ? "Mengunggah…"
                          : "Uploading…"
                        : lang === "id"
                          ? "Pasang Contoh Suara Ini"
                          : "Install This Voice Sample"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pendingSample.state === "sending"}
                    onClick={() =>
                      setPendingSample((prev) => {
                        if (prev) URL.revokeObjectURL(prev.url);
                        return null;
                      })
                    }
                    className={secondaryButtonClass}
                  >
                    {pendingSample.state === "sent"
                      ? lang === "id"
                        ? "Tutup"
                        : "Close"
                      : lang === "id"
                        ? "Batal / Ganti File"
                        : "Cancel / Replace File"}
                  </button>
                </div>
              </div>
            )}
            <div className="mt-4 max-w-xl">
              <h4 className="aks-h3">
                {vt(t, "vstudio.sampleRecord")}
              </h4>
              <p className="aks-meta mt-1">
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
                    setError(null);
                    try {
                      await uploadVoiceSample(file);
                      setNotice(vt(t, "vstudio.sampleRecorded"));
                      setReloadKey((k) => k + 1);
                    } catch (err) {
                      setError(studioErrorMessage(t, err));
                    }
                  }}
                />
              </div>
            </div>
            {profile?.hasSample ? (
              <VoiceAudioPlayer
                src={`${API_URL}/api/v1/voice-samples/${user.id}`}
                className="mt-3 min-h-[44px] w-full max-w-md"
                ariaLabel={t.voiceSampleTitle}
              />
            ) : (
              <p className="aks-meta mt-3">
                {t.profVoiceNoSample}
              </p>
            )}
          </div>
          </>
        )}
      </StudioSection>
      </div>

      {/* Open jobs */}
      <div className={!home && section === "jobs" && jobsTab === "open" ? "mt-5" : "hidden"}>
      <StudioSection hideTitle title={t.studioAudiobookOpenJobs} className="mt-0 !border-t-0 !pt-0">
        <div className="mb-4 flex flex-wrap gap-3">
          <label className="text-sm font-semibold text-ink/70 dark:text-white/70">
            {t.studioFilterLanguage}
            <select
              value={filterLanguage}
              onChange={(e) => setFilterLanguage(e.target.value)}
              className="ml-2 min-h-[40px] rounded-lg border border-ink/15 bg-white px-2 font-semibold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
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
          <label className="text-sm font-semibold text-ink/70 dark:text-white/70">
            {t.mpSchemeDirect} / {t.mpSchemeRevenueShare}
            <select
              value={filterScheme}
              onChange={(e) => setFilterScheme(e.target.value)}
              className="ml-2 min-h-[40px] rounded-lg border border-ink/15 bg-white px-2 font-semibold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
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
          <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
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
                  className="flex flex-col py-4"
                >
                  <JobMeta job={job} />
                  <div className="mt-3">
                    {isMine ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.ctYouWriter}
                      </p>
                    ) : applied ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                          {t.studioAppliedMsg}
                        </p>
                        {appliedApplications[job.id] && (
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={applyBusy}
                            onClick={async () => {
                              setApplyBusy(true);
                              setError(null);
                              try {
                                await withdrawAudiobookApplication(job.id, appliedApplications[job.id]);
                                setAppliedJobIds((prev) => {
                                  const next = new Set(prev);
                                  next.delete(job.id);
                                  return next;
                                });
                                setAppliedApplications((prev) => {
                                  const next = { ...prev };
                                  delete next[job.id];
                                  return next;
                                });
                                setNotice(L("Lamaranmu ditarik.", "Your application was withdrawn."));
                              } catch (err) {
                                setError(studioErrorMessage(t, err));
                              } finally {
                                setApplyBusy(false);
                              }
                            }}
                          >
                            {L("Tarik lamaran", "Withdraw application")}
                          </button>
                        )}
                      </div>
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
                        <div className="mt-3 max-w-xs">
                          <label className={labelClass} htmlFor={`apply-counter-${job.id}`}>
                            {job.scheme === "direct"
                              ? L("Tawaran harga total (koin, opsional)", "Your total price (coins, optional)")
                              : L("Tawaran bagi hasil % (opsional)", "Your revenue share % (optional)")}
                          </label>
                          <input
                            id={`apply-counter-${job.id}`}
                            type="number"
                            min={1}
                            max={job.scheme === "direct" ? 1000000 : 80}
                            inputMode="numeric"
                            className={inputClass}
                            value={applyCounter}
                            placeholder={
                              job.scheme === "direct"
                                ? String(job.priceCoins ?? "")
                                : String(job.revenueSharePercent ?? "")
                            }
                            onChange={(e) => setApplyCounter(e.target.value)}
                          />
                        </div>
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
                            className={ghostButtonClass}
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
                          setApplyCounter("");
                        }}
                        className={secondaryButtonClass}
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
      </div>

      {/* My projects */}
      <div className={!home && section === "queue" ? "" : "hidden"}>
      <StudioSection title={t.studioAudiobookProjects} className="mt-0 !border-t-0 !pt-0">
        {projects === null ? (
          <LoadingCards count={2} />
        ) : projects.length === 0 ? (
          <EmptyState title={t.studioAudiobookProjectsEmpty} />
        ) : (
          <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
            {projects.map((project) => {
              const isVoiceActor = project.voiceActor.id === user.id;
              const busy = projectBusyId === project.id;
              return (
                <article
                  key={project.id}
                  className="flex flex-col py-4"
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
                  <h3 className="mt-2 font-reader text-[20px] font-bold leading-snug text-ink dark:text-white">
                    {project.novel.title}
                  </h3>
                  <p className="aks-meta mt-1">
                    {`${t.studioProjectWriter}: ${project.writer.displayName} · ${t.studioProjectVoiceActor}: ${project.voiceActor.displayName}${isVoiceActor ? ` (${t.studioYouVoiceActor})` : ` (${t.ctYouWriter})`}`}
                  </p>
                  <p className="mt-1.5 text-[15px] font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
                    {projectTerms(t, project, lang)} · {languageName(project.language, lang)}
                  </p>
                  <p className="aks-meta mt-2 font-semibold tabular-nums">
                    {`${t.ctProgress}: ${t.studioProgressOf.replace("{done}", String(project.deliveredChapters)).replace("{total}", String(project.chaptersCount))}`}
                  </p>
                  <div
                    aria-hidden="true"
                    className="mt-2 h-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10"
                  >
                    <div
                      className="h-full rounded-full bg-ice-calm dark:bg-ice"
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
                    <div className="mt-3 flex flex-wrap items-end gap-2">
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
                            className={
                              project.id ===
                              (projects ?? []).find(
                                (row) =>
                                  row.status === "active" &&
                                  row.voiceActor.id === user.id,
                              )?.id
                                ? primaryButtonClass
                                : secondaryButtonClass
                            }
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
                        className={ghostButtonClass}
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
                  <StudioDealExtras
                    refType="audiobook_project"
                    dealId={project.id}
                    currentUserId={user.id}
                    active={project.status === "active"}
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
      </div>

      {/* Writer side: post a job */}
      <div className={!home && section === "jobs" && jobsTab === "post" ? "mt-5" : "hidden"}>
      <StudioSection
        hideTitle
        title={t.studioPostAudiobookJob}
        subtitle={t.studioPostAudiobookJobSubtitle}
        className="mt-0 !border-t-0 !pt-0"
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
            <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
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
      </div>

      {/* Writer side: my jobs + applicants */}
      <div className={!home && section === "jobs" && jobsTab === "mine" ? "mt-5" : "hidden"}>
      <StudioSection hideTitle title={t.studioMyAudiobookJobs} className="mt-0 !border-t-0 !pt-0">
        {myJobs === null ? (
          <LoadingCards count={2} />
        ) : myJobs.length === 0 ? (
          <EmptyState title={t.studioMyAudiobookJobsEmpty} />
        ) : (
          <div className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
            {myJobs.map((job) => (
              <article
                key={job.id}
                className="py-4"
              >
                <JobMeta job={job} />
                <p className="mt-1 aks-meta">
                  {formatDate(job.createdAt, lang)}
                </p>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={applicantsLoadingId === job.id}
                    aria-expanded={Boolean(applicants[job.id])}
                    onClick={() => void onToggleApplicants(job)}
                    className={ghostButtonClass}
                  >
                    {applicantsLoadingId === job.id
                      ? t.mpLoading
                      : `${t.studioApplicants} (${job.applicationCount})`}
                  </button>
                </div>
                {applicants[job.id] && (
                  <div className="mt-4 border-t aks-divider pt-4">
                    {applicants[job.id].length === 0 ? (
                      <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
                        {t.studioNoApplicants}
                      </p>
                    ) : (
                      <ul className="divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
                        {applicants[job.id].map((application, applicationIndex) => (
                          <li
                            key={application.id}
                            className="flex flex-wrap items-start justify-between gap-3 px-1 py-3"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <strong className="font-reader text-[16px] font-semibold text-ink dark:text-white">
                                  {`${application.applicant.displayName} `}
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
                              {(application.proposedPriceCoins !== null ||
                                application.proposedRevenuePercent !== null) && (
                                <span className="mt-1 block text-[15px] font-semibold tabular-nums text-ice-deep dark:text-ice-bright">
                                  {`${L("Tawaran", "Offer")}: ${
                                    application.proposedPriceCoins !== null
                                      ? `${formatCount(application.proposedPriceCoins, lang)} ${t.coins}`
                                      : `${application.proposedRevenuePercent}% ${t.mpRevenueShare}`
                                  }`}
                                </span>
                              )}
                              <span className="mt-1 block aks-meta">
                                {formatDate(application.createdAt, lang)}
                              </span>
                            </span>
                            {job.status === "open" && application.status === "pending" && (
                              <button
                                type="button"
                                disabled={acceptingId === application.id}
                                onClick={() => void onAcceptApplicant(job, application)}
                                className={`max-w-full whitespace-normal ${
                                  applicationIndex ===
                                  applicants[job.id].findIndex(
                                    (row) => row.status === "pending",
                                  )
                                    ? primaryButtonClass
                                    : secondaryButtonClass
                                }`}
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
      </div>

      {/* Role extras: session log, pronunciation, voice stats —
          a Ruang Kerja sub-tab. */}
      <div
        className={
          !home && section === "workspace" && workspaceTab === "panel"
            ? "mt-5"
            : "hidden"
        }
      >
        <VoiceRolePanel className="mt-0 !border-t-0 !pt-0" />
      </div>

      {!home && section === "earnings" && (
        <CreatorStats
          category="voice_over"
          roleLabelId="voice over"
          roleLabelEn="Voice over"
          totalEarnings={voiceEarnings ?? 0}
          series={series}
          offers={offers}
          works={works}
        />
      )}
      </div>
    </CreatorStudioFrame>
  );
}
