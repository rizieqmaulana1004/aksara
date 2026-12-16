"use client";

// Voice recording room: active-project queue (side panel) with
// per-chapter status, the contracted script reader, the browser
// recorder, local draft takes (IndexedDB, survive refresh), send /
// resend via the existing party-only delivery endpoint, revision
// notes from the writer, and escrow/earnings for the project.
// Audio bytes never get a public URL: takes stay local until sent
// through the authenticated delivery upload.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { formatCount, useI18n } from "@/lib/i18n";
import { vt, vtFill } from "@/lib/voiceText";
import {
  fetchAudiobookManuscript,
  uploadAudioDelivery,
  type AudiobookProject,
} from "@/lib/studio";
import {
  fetchVoiceProjectMeta,
  type VoiceProjectMeta,
} from "@/lib/voiceStudio";
import {
  chapterWorkStatus,
  chosenTake,
  countUnsentTakes,
  deleteTake,
  draftChapters,
  formatDuration,
  listTakes,
  markBestTake,
  markTakeSent,
  nextChapterToRecord,
  saveTake,
  takeFileName,
  type ChapterWorkStatus,
  type VoiceTake,
} from "@/lib/voiceTakes";
import { VoiceAudioPlayer } from "./VoiceAudioPlayer";
import { VoiceRecorder } from "./VoiceRecorder";
import { VoiceScriptReader } from "./VoiceScriptReader";
import { EmptyState, formatDate } from "./StudioUi";
import {
  StatusBadge,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./MarketplaceUi";

const STATUS_KEY: Record<ChapterWorkStatus, string> = {
  none: "vstudio.chapterStatus.none",
  draft: "vstudio.chapterStatus.draft",
  submitted: "vstudio.chapterStatus.submitted",
  accepted: "vstudio.chapterStatus.accepted",
  revision: "vstudio.chapterStatus.revision",
};

const STATUS_TONE: Record<ChapterWorkStatus, "green" | "ice" | "navy" | "muted"> = {
  none: "muted",
  draft: "ice",
  submitted: "navy",
  accepted: "green",
  revision: "ice",
};

export function VoiceRecordingRoom({
  projects,
  onChanged,
}: {
  /** Active projects where the user is the voice actor. */
  projects: AudiobookProject[];
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [metas, setMetas] = useState<Record<string, VoiceProjectMeta>>({});
  const [drafts, setDrafts] = useState<Record<string, Set<number>>>({});
  const [projectId, setProjectId] = useState<string | null>(null);
  const [chapter, setChapter] = useState<number>(1);
  const [manuscript, setManuscript] = useState<{
    title: string;
    body: string;
    pronunciationNotes: string;
  } | null>(null);
  const [scriptError, setScriptError] = useState(false);
  const [scriptKey, setScriptKey] = useState(0);
  const [takes, setTakes] = useState<VoiceTake[]>([]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [takeUrls, setTakeUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(0);
  // Uploaded file awaiting preview/confirmation — selecting a file
  // must never send it straight to the writer.
  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    url: string;
    chapter: number;
    duration: number | null;
    state: "preview" | "sending" | "sent" | "error";
  } | null>(null);
  const urlsRef = useRef<Record<string, string>>({});
  const jumpedForRef = useRef<string | null>(null);

  const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? null;
  const meta = project ? metas[project.id] : undefined;
  const projectDrafts = project ? (drafts[project.id] ?? new Set<number>()) : new Set<number>();

  const refreshQueue = useCallback(async () => {
    const entries = await Promise.all(
      projects.map(async (p) => {
        const [m, d] = await Promise.all([
          fetchVoiceProjectMeta(p.id).catch(() => null),
          draftChapters(p.id),
        ]);
        return { id: p.id, meta: m, drafts: d };
      }),
    );
    setMetas((prev) => {
      const next = { ...prev };
      for (const e of entries) if (e.meta) next[e.id] = e.meta;
      return next;
    });
    setDrafts(Object.fromEntries(entries.map((e) => [e.id, e.drafts])));
    setUnsent(await countUnsentTakes());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects.map((p) => p.id).join(",")]);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  // Default selection: first project, its next chapter to record.
  useEffect(() => {
    if (!project) return;
    if (projectId !== project.id) setProjectId(project.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  // On first meta load for a project, land on its next chapter.
  useEffect(() => {
    if (!project || !meta || jumpedForRef.current === project.id) return;
    jumpedForRef.current = project.id;
    const next = nextChapterToRecord(
      project.chaptersCount,
      meta.deliveries,
      drafts[project.id] ?? new Set(),
    );
    if (next) setChapter(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, meta]);

  const selectProject = useCallback(
    (p: AudiobookProject) => {
      setProjectId(p.id);
      jumpedForRef.current = p.id;
      const m = metas[p.id];
      const next = nextChapterToRecord(
        p.chaptersCount,
        m?.deliveries ?? [],
        drafts[p.id] ?? new Set(),
      );
      setChapter(next ?? 1);
      setNotice(null);
      setError(null);
    },
    [metas, drafts],
  );

  // Manuscript for the selected chapter (party-only endpoint).
  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    setManuscript(null);
    setScriptError(false);
    fetchAudiobookManuscript(project.id, chapter)
      .then((result) => {
        if (!cancelled) setManuscript(result);
      })
      .catch(() => {
        if (!cancelled) setScriptError(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, chapter, scriptKey]);

  // Local takes for the selected chapter (IndexedDB drafts).
  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    listTakes(project.id, chapter).then((rows) => {
      if (cancelled) return;
      setTakes(rows);
      setChosenId(null);
      const urls: Record<string, string> = {};
      for (const take of rows) urls[take.id] = URL.createObjectURL(take.blob);
      for (const url of Object.values(urlsRef.current)) URL.revokeObjectURL(url);
      urlsRef.current = urls;
      setTakeUrls(urls);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, chapter]);

  useEffect(
    () => () => {
      for (const url of Object.values(urlsRef.current)) URL.revokeObjectURL(url);
    },
    [],
  );

  // Warn before leaving with unsent draft takes.
  useEffect(() => {
    if (unsent === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [unsent]);

  const statusOf = useCallback(
    (n: number): ChapterWorkStatus =>
      chapterWorkStatus(n, meta?.deliveries ?? [], projectDrafts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta, drafts, project?.id],
  );

  const delivery = meta?.deliveries.find((d) => d.chapterNumber === chapter);
  const sendable = useMemo(
    () => chosenTake(takes.filter((take) => !take.sentAt), chosenId),
    [takes, chosenId],
  );

  async function onTake(blob: Blob, durationSeconds: number, mimeType: string) {
    if (!project) return;
    const take: VoiceTake = {
      id: `${project.id}-${chapter}-${Date.now()}`,
      projectId: project.id,
      chapterNumber: chapter,
      name: takeFileName(chapter, takes.length + 1, mimeType),
      mimeType,
      durationSeconds,
      createdAt: Date.now(),
      best: takes.length === 0,
      sentAt: null,
      blob,
    };
    // Show the take FIRST, persist after: if IndexedDB cannot
    // store the Blob on this phone, the take must still be visible,
    // playable, and sendable from memory — never vanish silently.
    const url = URL.createObjectURL(blob);
    urlsRef.current = { ...urlsRef.current, [take.id]: url };
    setTakeUrls(urlsRef.current);
    setTakes((prev) => [...prev, take]);
    setChosenId(take.id);
    const saved = await saveTake(take).catch(() => false);
    setNotice(
      saved ? vt(t, "vstudio.takeDraftSaved") : vt(t, "vstudio.takeDraftUnsaved"),
    );
    void refreshQueue();
  }

  // Honest send failures: format/size/timeout each need a
  // different user action, so do not collapse them into one line.
  function sendErrorMessage(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.code === "invalid_audio_type") return vt(t, "vstudio.sendErrorType");
      if (err.code === "audio_too_large" || err.code === "body_too_large")
        return vt(t, "vstudio.sendErrorLarge");
      if (err.code === "timeout") return vt(t, "vstudio.sendErrorTimeout");
    }
    return vt(t, "vstudio.sendError");
  }

  async function sendTake(take: VoiceTake) {
    if (!project) return;
    setBusy(take.id);
    setError(null);
    setNotice(null);
    try {
      const file = new File([take.blob], take.name, { type: take.mimeType });
      await uploadAudioDelivery(
        project.id,
        take.chapterNumber,
        file,
        take.durationSeconds,
      );
      const sent = await markTakeSent(take);
      setTakes((prev) => prev.map((x) => (x.id === sent.id ? sent : x)));
      setNotice(vt(t, "vstudio.sendSuccess"));
      await refreshQueue();
      onChanged();
    } catch (err) {
      setError(sendErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  function stageUpload(file: File) {
    setError(null);
    setNotice(null);
    setPendingUpload((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return {
        file,
        url: URL.createObjectURL(file),
        chapter,
        duration: null,
        state: "preview",
      };
    });
  }

  function clearPendingUpload() {
    setPendingUpload((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }

  // A staged file belongs to one chapter of one project; switching
  // either drops it so it can never land on the wrong chapter.
  useEffect(() => {
    clearPendingUpload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, chapter]);

  async function sendPendingUpload() {
    if (!project || !pendingUpload || pendingUpload.state === "sending") return;
    const staged = pendingUpload;
    setBusy("upload");
    setError(null);
    setNotice(null);
    setPendingUpload({ ...staged, state: "sending" });
    try {
      await uploadAudioDelivery(
        project.id,
        staged.chapter,
        staged.file,
        staged.duration ?? 0,
      );
      setPendingUpload({ ...staged, state: "sent" });
      setNotice(vt(t, "vstudio.sendSuccess"));
      await refreshQueue();
      onChanged();
    } catch (err) {
      // Keep the preview so the same file can be retried.
      setPendingUpload({ ...staged, state: "error" });
      setError(sendErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (projects.length === 0) {
    return <EmptyState title={vt(t, "vstudio.queueEmpty")} />;
  }
  if (!project) return null;

  const held = project.escrowTotal - project.escrowReleased - project.escrowRefunded;
  const history = (meta?.deliveries ?? []).filter(
    (d) => d.status === "revision" || d.reviewedAt,
  );

  return (
    <div className="grid gap-6">
      {/* Project + chapter picker: stacked above the recorder,
          not a third sidebar inside the studio shell. */}
      <nav aria-label={vt(t, "vstudio.queueTitle")} className="min-w-0">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
          {vt(t, "vstudio.queueTitle")}
        </h3>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const m = metas[p.id];
            const next = nextChapterToRecord(
              p.chaptersCount,
              m?.deliveries ?? [],
              drafts[p.id] ?? new Set(),
            );
            const selected = p.id === project.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => selectProject(p)}
                  className={`flex min-h-[52px] w-full flex-col justify-center rounded-xl px-3 py-2 text-left transition ${
                    selected
                      ? "bg-ice-soft ring-1 ring-ice-deep/25 dark:bg-ice/15 dark:ring-ice/40"
                      : "hover:bg-ice-soft/60 dark:hover:bg-white/5"
                  }`}
                >
                  <span className="font-display text-base font-semibold leading-snug text-navy dark:text-white">
                    {p.novel.title}
                  </span>
                  <span className="text-sm font-semibold text-ink/65 dark:text-white/65">
                    {next
                      ? vtFill(t, "vstudio.nextChapter", { chapter: next })
                      : vt(t, "vstudio.allChaptersSent")}
                    {m?.deadlineAt
                      ? ` · ${vt(t, "vstudio.deadline")} ${formatDate(m.deadlineAt, lang)}`
                      : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
          {vt(t, "vstudio.chaptersTitle")}
        </h3>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: project.chaptersCount }, (_, i) => i + 1).map(
            (n) => {
              const status = statusOf(n);
              const selected = n === chapter;
              return (
                <li key={n}>
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={() => setChapter(n)}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left transition ${
                      selected
                        ? "bg-ice-soft ring-1 ring-ice-deep/25 dark:bg-ice/15 dark:ring-ice/40"
                        : "hover:bg-ice-soft/60 dark:hover:bg-white/5"
                    }`}
                  >
                    <span className="font-semibold text-navy dark:text-white">
                      {`${t.chapter} ${n}`}
                    </span>
                    <StatusBadge label={vt(t, STATUS_KEY[status])} tone={STATUS_TONE[status]} />
                  </button>
                </li>
              );
            },
          )}
        </ul>

        <dl className="mt-5 space-y-1.5 border-t border-ice-deep/10 pt-4 text-sm dark:border-white/10">
          <div className="flex justify-between gap-3">
            <dt className="font-semibold text-ink/65 dark:text-white/65">
              {vt(t, "vstudio.deadline")}
            </dt>
            <dd className="font-semibold text-navy dark:text-white">
              {meta?.deadlineAt
                ? formatDate(meta.deadlineAt, lang)
                : vt(t, "vstudio.deadlineNone")}
            </dd>
          </div>
          {project.scheme === "revenue_share" ? (
            <div className="flex justify-between gap-3">
              <dt className="font-semibold text-ink/65 dark:text-white/65">
                {vt(t, "vstudio.earningsShare")}
              </dt>
              <dd className="font-semibold text-navy dark:text-white">
                {`${project.revenueSharePercent ?? 0}%`}
              </dd>
            </div>
          ) : (
            <>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink/65 dark:text-white/65">
                  {vt(t, "vstudio.earningsHeld")}
                </dt>
                <dd className="font-semibold text-navy dark:text-white">
                  {`${formatCount(Math.max(0, held), lang)} ${t.coins}`}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink/65 dark:text-white/65">
                  {vt(t, "vstudio.earningsReleased")}
                </dt>
                <dd className="font-semibold text-navy dark:text-white">
                  {`${formatCount(project.escrowReleased, lang)} ${t.coins}`}
                </dd>
              </div>
            </>
          )}
          {(meta?.revisionsIncluded ?? 0) > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="font-semibold text-ink/65 dark:text-white/65">
                {vt(t, "vstudio.revisionsIncluded")}
              </dt>
              <dd className="font-semibold text-navy dark:text-white">
                {meta?.revisionsIncluded}
              </dd>
            </div>
          )}
        </dl>
        {unsent > 0 && (
          <p className="mt-3 text-sm font-semibold text-ice-deep dark:text-ice-bright" aria-live="polite">
            {vtFill(t, "vstudio.unsentDrafts", { count: unsent })}
          </p>
        )}
      </nav>

      {/* Main column: script, recorder, takes */}
      <div className="min-w-0">
        <h3 className="font-display text-xl font-bold text-navy dark:text-white">
          {`${project.novel.title} · ${t.chapter} ${chapter}`}
        </h3>
        {delivery?.status === "revision" && delivery.revisionReason && (
          <p
            role="note"
            className="mt-3 rounded-xl border border-ice-deep/25 bg-ice-soft px-4 py-3 text-sm font-semibold leading-relaxed text-ice-deep dark:border-ice/30 dark:bg-ice/10 dark:text-ice-bright"
          >
            {`${vt(t, "vstudio.revisionFromWriter")}: ${delivery.revisionReason}`}
            <span className="mt-1 block font-medium">{vt(t, "vstudio.resendHint")}</span>
          </p>
        )}
        {notice && (
          <p role="status" className="mt-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        <section aria-label={vt(t, "vstudio.scriptTitle")} className="mt-5">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
            {vt(t, "vstudio.scriptTitle")}
          </h4>
          <div className="mt-2">
            {scriptError ? (
              <div>
                <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
                  {vt(t, "vstudio.scriptError")}
                </p>
                <button
                  type="button"
                  onClick={() => setScriptKey((k) => k + 1)}
                  className={`${secondaryButtonClass} mt-2`}
                >
                  {vt(t, "vstudio.scriptRetry")}
                </button>
              </div>
            ) : manuscript ? (
              <VoiceScriptReader
                title={manuscript.title}
                body={manuscript.body}
                pronunciationNotes={
                  manuscript.pronunciationNotes || meta?.pronunciationNotes || ""
                }
              />
            ) : (
              <p className="text-sm font-semibold text-ink/60 dark:text-white/60" aria-live="polite">
                {vt(t, "vstudio.scriptLoading")}
              </p>
            )}
          </div>
        </section>

        <section aria-label={vt(t, "vstudio.recorderTitle")} className="mt-7 border-t border-ice-deep/10 pt-5 dark:border-white/10">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
            {vt(t, "vstudio.recorderTitle")}
          </h4>
          <div className="mt-2">
            <VoiceRecorder onTake={(blob, dur, mime) => void onTake(blob, dur, mime)} />
          </div>

          <div className="mt-5">
            <label htmlFor={`voice-upload-${project.id}`} className={labelClass}>
              {vt(t, "vstudio.uploadFallback")}
            </label>
            <input
              id={`voice-upload-${project.id}`}
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,audio/aac,audio/amr,audio/3gpp,.mp3,.m4a,.mp4,.wav,.ogg,.opus,.webm,.aac,.amr,.3gp,.3ga"
              disabled={busy !== null}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) stageUpload(file);
                e.target.value = "";
              }}
              className="block min-h-[48px] w-full max-w-md text-sm font-semibold text-ink/80 file:mr-3 file:min-h-[44px] file:rounded-full file:border-0 file:bg-ice-soft file:px-4 file:font-semibold file:text-ice-deep dark:text-white/80 dark:file:bg-white/10 dark:file:text-ice-bright"
            />
            {pendingUpload && (
              <div className="mt-3 max-w-md rounded-xl border border-ice-deep/20 bg-ice-soft/50 p-3 dark:border-white/15 dark:bg-white/5">
                <p className="break-all text-sm font-semibold text-navy dark:text-white">
                  {pendingUpload.file.name}
                </p>
                <p className="mt-0.5 text-sm font-medium text-ink/70 dark:text-white/70">
                  {`${(pendingUpload.file.size / (1024 * 1024)).toFixed(1)} MB · ${
                    pendingUpload.duration !== null
                      ? formatDuration(pendingUpload.duration)
                      : lang === "id"
                        ? "durasi tidak terbaca dari file"
                        : "duration not readable from file"
                  } · ${t.chapter} ${pendingUpload.chapter}`}
                </p>
                <VoiceAudioPlayer
                  src={pendingUpload.url}
                  className="mt-2 min-h-[44px] w-full"
                  ariaLabel={lang === "id" ? "Pratinjau file audio" : "Audio file preview"}
                  onDuration={(seconds) =>
                    setPendingUpload((prev) =>
                      prev && prev.url === pendingUpload.url
                        ? { ...prev, duration: seconds }
                        : prev,
                    )
                  }
                />
                <p className="mt-2 text-sm font-semibold text-ice-deep dark:text-ice-bright" role="status">
                  {pendingUpload.state === "sent"
                    ? lang === "id"
                      ? `Terkirim ke penulis untuk Bab ${pendingUpload.chapter} — menunggu tinjauan.`
                      : `Sent to the writer for Chapter ${pendingUpload.chapter} — awaiting review.`
                    : pendingUpload.state === "sending"
                      ? vt(t, "vstudio.takeSending")
                      : pendingUpload.state === "error"
                        ? lang === "id"
                          ? "Pengiriman gagal — file masih di sini, coba kirim lagi."
                          : "Sending failed — the file is still here, try again."
                        : lang === "id"
                          ? "Belum terkirim. Dengarkan dulu, lalu kirim kalau sudah benar."
                          : "Not sent yet. Listen first, then send when it is right."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pendingUpload.state !== "sent" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void sendPendingUpload()}
                      className={primaryButtonClass}
                    >
                      {pendingUpload.state === "sending"
                        ? vt(t, "vstudio.takeSending")
                        : lang === "id"
                          ? "Kirim File Ini"
                          : "Send This File"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={clearPendingUpload}
                    className={secondaryButtonClass}
                  >
                    {pendingUpload.state === "sent"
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
          </div>
        </section>

        <section aria-label={vt(t, "vstudio.takesTitle")} className="mt-7 border-t border-ice-deep/10 pt-5 dark:border-white/10">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
            {vt(t, "vstudio.takesTitle")}
          </h4>
          {takes.length === 0 ? (
            <p className="mt-2 text-sm font-semibold text-ink/60 dark:text-white/60">
              {vt(t, "vstudio.takesEmpty")}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-ice-deep/10 dark:divide-white/10">
              {takes.map((take) => (
                <li key={take.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-navy dark:text-white">{take.name}</span>
                    <span className="text-sm font-semibold text-ink/65 dark:text-white/65">
                      {`${formatDuration(take.durationSeconds)} · ${formatDate(new Date(take.createdAt).toISOString(), lang)}`}
                    </span>
                    {take.best && (
                      <StatusBadge label={vt(t, "vstudio.takeBest")} tone="green" />
                    )}
                    {take.sentAt ? (
                      <StatusBadge label={vt(t, "vstudio.takeSent")} tone="navy" />
                    ) : (
                      <StatusBadge label={vt(t, "vstudio.chapterStatus.draft")} tone="ice" />
                    )}
                  </div>
                  {takeUrls[take.id] && (
                    <VoiceAudioPlayer src={takeUrls[take.id]} className="mt-2 min-h-[44px] w-full max-w-md" ariaLabel={take.name} />
                  )}
                  {!take.sentAt && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        aria-pressed={sendable?.id === take.id}
                        onClick={() => setChosenId(take.id)}
                        className={secondaryButtonClass}
                      >
                        {vt(t, "vstudio.takeChoose")}
                      </button>
                      {!take.best && (
                        <button
                          type="button"
                          onClick={() =>
                            void markBestTake(takes, take.id).then(setTakes)
                          }
                          className={secondaryButtonClass}
                        >
                          {vt(t, "vstudio.takeMarkBest")}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void sendTake(take)}
                        className={primaryButtonClass}
                      >
                        {busy === take.id
                          ? vt(t, "vstudio.takeSending")
                          : vt(t, "vstudio.takeSend")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteTake(take.id).then(() => {
                            setTakes((prev) => prev.filter((x) => x.id !== take.id));
                            void refreshQueue();
                          });
                        }}
                        className="inline-flex min-h-[48px] items-center rounded-full px-5 font-semibold text-red-700 ring-1 ring-red-700/30 transition hover:bg-red-50 dark:text-red-300 dark:ring-red-300/30 dark:hover:bg-red-950/40"
                      >
                        {vt(t, "vstudio.takeDelete")}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-sm font-medium text-ink/60 dark:text-white/60">
            {vt(t, "vstudio.newTakeHint")}
          </p>
        </section>

        {history.length > 0 && (
          <section aria-label={vt(t, "vstudio.historyTitle")} className="mt-7 border-t border-ice-deep/10 pt-5 dark:border-white/10">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-ink/60 dark:text-white/60">
              {vt(t, "vstudio.historyTitle")}
            </h4>
            <ul className="mt-3 space-y-3">
              {history.map((d) => (
                <li key={d.id} className="text-sm leading-relaxed">
                  <span className="font-semibold text-navy dark:text-white">
                    {`${t.chapter} ${d.chapterNumber} · ${vt(t, STATUS_KEY[d.status])}`}
                  </span>
                  <span className="font-semibold text-ink/65 dark:text-white/65">
                    {` · ${formatDate(d.reviewedAt ?? d.submittedAt, lang)}`}
                    {d.releasedCoins > 0
                      ? ` · ${formatCount(d.releasedCoins, lang)} ${t.coins}`
                      : ""}
                  </span>
                  {d.revisionReason && (
                    <span className="block font-medium text-ink/75 dark:text-white/75">
                      {`${vt(t, "vstudio.revisionFromWriter")}: ${d.revisionReason}`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
