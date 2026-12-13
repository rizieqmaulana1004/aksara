"use client";

// Writing sprint timer: 15/25/45 min presets, word delta polled from
// the editor via getWordCount, result math from lib/authorHelpers.

import { useCallback, useEffect, useRef, useState } from "react";
import { calcSprintResult, type SprintResult } from "@/lib/authorHelpers";
import { useStudio2Text } from "./StudioEmptyState";

export interface SprintTimerProps {
  /** Current editor word count; polled while running. */
  getWordCount: () => number;
  durationsMinutes?: number[];
  defaultMinutes?: number;
  targetWords?: number;
  onFinish?: (result: SprintResult) => void;
  onStart?: (minutes: number) => void;
  className?: string;
}

type Phase = "idle" | "running" | "paused" | "done";

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function SprintTimer({
  getWordCount,
  durationsMinutes = [15, 25, 45],
  defaultMinutes = 25,
  targetWords,
  onFinish,
  onStart,
  className = "",
}: SprintTimerProps) {
  const s2 = useStudio2Text();
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [phase, setPhase] = useState<Phase>("idle");
  const [remaining, setRemaining] = useState(defaultMinutes * 60);
  const [liveWords, setLiveWords] = useState(0);
  const [result, setResult] = useState<SprintResult | null>(null);
  const startWordsRef = useRef(0);
  const startedAtRef = useRef(0);
  const elapsedBeforePauseRef = useRef(0);
  const getWordCountRef = useRef(getWordCount);
  getWordCountRef.current = getWordCount;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const finish = useCallback(
    (elapsedSeconds: number) => {
      const res = calcSprintResult({
        startWords: startWordsRef.current,
        endWords: getWordCountRef.current(),
        elapsedSeconds,
        targetWords,
      });
      setResult(res);
      setPhase("done");
      setRemaining(0);
      onFinishRef.current?.(res);
    },
    [targetWords],
  );

  useEffect(() => {
    if (phase !== "running") return;
    const tick = () => {
      const elapsed =
        elapsedBeforePauseRef.current + (Date.now() - startedAtRef.current) / 1000;
      const total = minutes * 60;
      setRemaining(Math.max(0, total - elapsed));
      setLiveWords(Math.max(0, getWordCountRef.current() - startWordsRef.current));
      if (elapsed >= total) finish(total);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [phase, minutes, finish]);

  const start = () => {
    startWordsRef.current = getWordCountRef.current();
    elapsedBeforePauseRef.current = 0;
    startedAtRef.current = Date.now();
    setResult(null);
    setLiveWords(0);
    setRemaining(minutes * 60);
    setPhase("running");
    onStart?.(minutes);
  };

  const pause = () => {
    elapsedBeforePauseRef.current += (Date.now() - startedAtRef.current) / 1000;
    setPhase("paused");
  };

  const resume = () => {
    startedAtRef.current = Date.now();
    setPhase("running");
  };

  const reset = () => {
    setPhase("idle");
    setResult(null);
    setLiveWords(0);
    elapsedBeforePauseRef.current = 0;
    setRemaining(minutes * 60);
  };

  const chooseMinutes = (m: number) => {
    setMinutes(m);
    if (phase === "idle" || phase === "done") {
      setPhase("idle");
      setResult(null);
      setRemaining(m * 60);
    }
  };

  return (
    <section className={`aks-card p-4 sm:p-5 ${className}`}>
      <h3 className="font-display text-lg font-bold text-navy dark:text-white">
        {s2("sprintTitle", "Sprint Menulis", "Writing Sprint")}
      </h3>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={s2("sprintDuration", "Durasi sprint", "Sprint duration")}>
        {durationsMinutes.map((m) => (
          <button
            key={m}
            type="button"
            disabled={phase === "running" || phase === "paused"}
            onClick={() => chooseMinutes(m)}
            className={`min-h-[44px] rounded-full px-4 text-sm font-bold transition disabled:opacity-50 ${
              minutes === m
                ? "bg-ice text-navy-deeper"
                : "border border-ice-deep/25 bg-white text-navy hover:border-ice dark:border-white/20 dark:bg-graphite-surface dark:text-white"
            }`}
          >
            {s2("sprintMinutes", "{count} menit", "{count} min", { count: m })}
          </button>
        ))}
      </div>
      <p className="mt-4 font-display text-4xl font-bold tabular-nums text-navy dark:text-white" aria-live="polite">
        {formatClock(remaining)}
      </p>
      {(phase === "running" || phase === "paused") && (
        <p className="mt-1 text-sm font-semibold text-ink/65 dark:text-white/65">
          {s2("sprintLiveWords", "+{count} kata sejauh ini", "+{count} words so far", { count: liveWords })}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {phase === "idle" || phase === "done" ? (
          <button type="button" className="aks-btn-primary min-h-[44px]" onClick={start}>
            {phase === "done"
              ? s2("sprintAgain", "Sprint Lagi", "Sprint Again")
              : s2("sprintStart", "Mulai Sprint", "Start Sprint")}
          </button>
        ) : phase === "running" ? (
          <button type="button" className="aks-btn-primary min-h-[44px]" onClick={pause}>
            {s2("sprintPause", "Jeda", "Pause")}
          </button>
        ) : (
          <button type="button" className="aks-btn-primary min-h-[44px]" onClick={resume}>
            {s2("sprintResume", "Lanjut", "Resume")}
          </button>
        )}
        {phase !== "idle" && (
          <button type="button" className="aks-btn-secondary min-h-[44px]" onClick={reset}>
            {s2("sprintReset", "Ulang", "Reset")}
          </button>
        )}
      </div>
      {phase === "done" && result && (
        <div className="mt-4 rounded-2xl bg-ice-soft/60 p-4 dark:bg-white/5" aria-live="polite">
          <p className="font-display text-base font-bold text-navy dark:text-white">
            {s2("sprintDone", "Sprint selesai!", "Sprint done!")}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink/75 dark:text-white/75">
            {s2(
              "sprintResult",
              "{words} kata dalam {minutes} menit ({wpm} kata/menit).",
              "{words} words in {minutes} minutes ({wpm} wpm).",
              {
                words: result.wordsWritten,
                minutes: Math.round(result.elapsedSeconds / 60),
                wpm: Math.round(result.wpm),
              },
            )}
            {result.goalProgress !== null &&
              ` ${s2("sprintGoal", "Target tercapai {percent}%.", "Goal reached {percent}%.", {
                percent: Math.round(result.goalProgress * 100),
              })}`}
          </p>
        </div>
      )}
    </section>
  );
}
