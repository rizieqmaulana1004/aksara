"use client";

// Per-chapter audio deliveries for one audiobook project: voice
// actor uploads, writer listens (party-only blob playback) and
// accepts (escrow release) or requests revision with a reason.

import { useCallback, useEffect, useState } from "react";
import { API_URL, getAccessToken } from "@/lib/api";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  fetchAudioDeliveries,
  fetchAudiobookManuscript,
  savePronunciationNotes,
  reviewAudioDelivery,
  uploadAudioDelivery,
  type AudioDelivery,
  type AudiobookProject,
} from "@/lib/studio";
import { inputClass, labelClass, primaryButtonClass } from "./MarketplaceUi";

export function VoiceDeliveries({
  project,
  isVoiceActor,
  isWriter,
  onChanged,
}: {
  project: AudiobookProject;
  isVoiceActor: boolean;
  isWriter: boolean;
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const [deliveries, setDeliveries] = useState<AudioDelivery[]>([]);
  const [chapterNumber, setChapterNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [revisionFor, setRevisionFor] = useState<string | null>(null);
  const [revisionReason, setRevisionReason] = useState("");
  const [manuscript, setManuscript] = useState<{
    title: string;
    body: string;
    pronunciationNotes: string;
  } | null>(null);
  const [pronunciation, setPronunciation] = useState("");

  const load = useCallback(async () => {
    try {
      setDeliveries(await fetchAudioDeliveries(project.id));
    } catch {
      // Deliveries panel stays empty on transient failure.
    }
  }, [project.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      for (const url of Object.values(audioUrls)) URL.revokeObjectURL(url);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  async function play(delivery: AudioDelivery) {
    if (audioUrls[delivery.id]) return;
    const token = getAccessToken();
    const res = await fetch(
      `${API_URL}/api/v1/audiobook/projects/${project.id}/deliveries/${delivery.id}/audio`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
    if (!res.ok) {
      setError(t.wbSourceMissing);
      return;
    }
    const blob = await res.blob();
    setAudioUrls((prev) => ({
      ...prev,
      [delivery.id]: URL.createObjectURL(blob),
    }));
  }

  async function onUpload() {
    const number = Number(chapterNumber);
    if (!file || !Number.isInteger(number) || number < 1) return;
    setBusy("upload");
    setError(null);
    try {
      const duration = await new Promise<number>((resolve) => {
        const audio = document.createElement("audio");
        audio.preload = "metadata";
        audio.onloadedmetadata = () => {
          URL.revokeObjectURL(audio.src);
          resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
        };
        audio.onerror = () => resolve(0);
        audio.src = URL.createObjectURL(file);
      });
      await uploadAudioDelivery(project.id, number, file, duration);
      setFile(null);
      setChapterNumber("");
      await load();
      onChanged();
    } catch {
      setError(t.ctErrDeliver);
    } finally {
      setBusy(null);
    }
  }

  async function onReview(
    delivery: AudioDelivery,
    decision: "accept" | "revision",
  ) {
    setBusy(delivery.id);
    setError(null);
    try {
      await reviewAudioDelivery(
        project.id,
        delivery.id,
        decision,
        decision === "revision" ? revisionReason.trim() : "",
      );
      setRevisionFor(null);
      setRevisionReason("");
      await load();
      onChanged();
    } catch {
      setError(t.ctErrDeliver);
    } finally {
      setBusy(null);
    }
  }

  const statusLabel = (delivery: AudioDelivery) =>
    delivery.status === "accepted"
      ? t.voiceDeliveryAccepted
      : delivery.status === "revision"
        ? t.voiceDeliveryRevision
        : t.voiceDeliverySubmitted;

  return (
    <div className="mt-4 border-t border-ice-deep/10 pt-4 dark:border-white/10">
      <h4 className="text-sm font-extrabold text-navy dark:text-white">
        {t.voiceDeliveriesTitle}
      </h4>
      {project.escrowTotal > 0 && (
        <p className="mt-1 text-sm font-semibold text-ice-deep dark:text-ice-bright">
          {`${t.voiceEscrowHeld}: ${formatCount(project.escrowTotal - project.escrowReleased - project.escrowRefunded, lang)} ${t.coins} · ${t.voiceEscrowReleased}: ${formatCount(project.escrowReleased, lang)} ${t.coins}`}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm font-bold text-red-700 dark:text-red-300" role="alert">
          {error}
        </p>
      )}
      {deliveries.length > 0 && (
        <ul className="mt-3 space-y-3">
          {deliveries.map((delivery) => (
            <li
              key={delivery.id}
              className="rounded-2xl bg-ice-soft/60 p-3 dark:bg-white/5"
            >
              <p className="text-sm font-bold text-navy dark:text-white">
                {`${t.chapter} ${delivery.chapterNumber} · ${statusLabel(delivery)}`}
                {delivery.releasedCoins > 0
                  ? ` · ${formatCount(delivery.releasedCoins, lang)} ${t.coins}`
                  : ""}
              </p>
              {delivery.status === "revision" && delivery.revisionReason && (
                <p className="mt-1 text-sm font-semibold text-ice-deep dark:text-ice-bright">
                  {`${t.ctRejectReasonShown}: ${delivery.revisionReason}`}
                </p>
              )}
              {audioUrls[delivery.id] ? (
                <audio
                  controls
                  src={audioUrls[delivery.id]}
                  className="mt-2 w-full"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => void play(delivery)}
                  className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-white px-4 text-sm font-bold text-ice-deep ring-1 ring-ice-deep/20 transition hover:bg-ice-soft dark:bg-graphite-surface dark:text-ice-bright dark:ring-white/15"
                >
                  {`${t.readNow} ▶`}
                </button>
              )}
              {isWriter && delivery.status === "submitted" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void onReview(delivery, "accept")}
                    className={primaryButtonClass}
                  >
                    {t.voiceAcceptDelivery}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      setRevisionFor(
                        revisionFor === delivery.id ? null : delivery.id,
                      )
                    }
                    className="inline-flex min-h-[48px] items-center rounded-full bg-white px-5 font-bold text-ice-deep ring-1 ring-ice-deep/20 transition hover:bg-ice-soft dark:bg-graphite-surface dark:text-ice-bright dark:ring-white/15"
                  >
                    {t.voiceRequestRevision}
                  </button>
                </div>
              )}
              {revisionFor === delivery.id && (
                <div className="mt-3 space-y-2">
                  <label
                    htmlFor={`revision-${delivery.id}`}
                    className={labelClass}
                  >
                    {t.voiceRevisionReason}
                  </label>
                  <textarea
                    id={`revision-${delivery.id}`}
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    rows={2}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    disabled={busy !== null || revisionReason.trim().length < 3}
                    onClick={() => void onReview(delivery, "revision")}
                    className={primaryButtonClass}
                  >
                    {t.ctRejectConfirm}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-ice-deep/10 pt-4 dark:border-white/10">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor={`ms-ch-${project.id}`} className={labelClass}>
              {t.ctChapterNumber}
            </label>
            <input
              id={`ms-ch-${project.id}`}
              type="number"
              min={1}
              max={project.chaptersCount}
              value={chapterNumber}
              onChange={(e) => setChapterNumber(e.target.value)}
              className={`${inputClass} w-28`}
            />
          </div>
        </div>
        <button
          type="button"
          disabled={!chapterNumber}
          onClick={async () => {
            const result = await fetchAudiobookManuscript(
              project.id,
              Number(chapterNumber),
            );
            setManuscript(result);
            setPronunciation(result.pronunciationNotes);
          }}
          className="inline-flex min-h-[44px] items-center rounded-full bg-ice-soft px-4 text-sm font-bold text-ice-deep transition hover:bg-ice-soft/70 disabled:opacity-60 dark:bg-white/10 dark:text-ice-bright"
        >
          {t.voiceManuscript}
        </button>
        {manuscript && (
          <div className="mt-3">
            <p className="font-display text-lg font-bold text-navy dark:text-white">
              {manuscript.title}
            </p>
            {manuscript.pronunciationNotes && (
              <p className="mt-1 rounded-xl bg-ice-soft px-3 py-2 text-sm font-semibold text-ice-deep dark:bg-white/5 dark:text-ice-bright">
                {`${t.voicePronunciation}: ${manuscript.pronunciationNotes}`}
              </p>
            )}
            <div className="mt-2 max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ice-soft/60 p-4 font-serif text-[15px] leading-relaxed text-ink/85 dark:bg-white/5 dark:text-white/85">
              {manuscript.body}
            </div>
          </div>
        )}
        {isWriter && (
          <div className="mt-3 space-y-2">
            <label htmlFor={`pron-${project.id}`} className={labelClass}>
              {t.voicePronunciation}
            </label>
            <textarea
              id={`pron-${project.id}`}
              value={pronunciation}
              onChange={(e) => setPronunciation(e.target.value)}
              rows={2}
              className={inputClass}
            />
            <button
              type="button"
              onClick={() =>
                void savePronunciationNotes(project.id, pronunciation)
              }
              className={primaryButtonClass}
            >
              {t.studioSaveChanges}
            </button>
          </div>
        )}
      </div>

      {isVoiceActor && project.status === "active" && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <div>
              <label htmlFor={`voice-ch-${project.id}`} className={labelClass}>
                {t.ctChapterNumber}
              </label>
              <input
                id={`voice-ch-${project.id}`}
                type="number"
                min={1}
                max={project.chaptersCount}
                step={1}
                inputMode="numeric"
                value={chapterNumber}
                onChange={(e) => setChapterNumber(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor={`voice-file-${project.id}`} className={labelClass}>
                {t.voiceAudioFile}
              </label>
              <input
                id={`voice-file-${project.id}`}
                type="file"
                accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className={`${inputClass} file:mr-3 file:rounded-full file:border-0 file:bg-ice-soft file:px-3 file:py-1 file:font-bold file:text-ice-deep`}
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy !== null || !file || !chapterNumber}
            onClick={() => void onUpload()}
            className={primaryButtonClass}
          >
            {busy === "upload" ? t.studioSaving : t.voiceUploadAudio}
          </button>
        </div>
      )}
    </div>
  );
}
