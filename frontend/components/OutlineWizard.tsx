"use client";

// Guided outline setup (Maulana, 2026-12-13): before making an
// outline, the author fills the needs first — Premis & tema → Tokoh
// utama → Struktur konflik nodes → Akhir cerita — every step
// skippable. On finish the parent auto-fills the outline from these
// answers + novel metadata + Tokoh entries + the conflict graph.
// Direct blank-outline creation stays available in the footer.

import { useEffect, useState } from "react";
import type { Dict } from "@/lib/i18n";
import {
  emptyOutlineCharacter,
  type OutlineCharacter,
} from "@/lib/documentFormats";
import type { GraphNodeType } from "@/lib/conflictGraph";

export interface WizardAnswers {
  logline: string;
  premise: string;
  theme: string;
  genrePromise: string;
  ending: string;
  characters: OutlineCharacter[];
  /** Conflict/clue/revelation node titles for Struktur Konflik. */
  nodes: { type: GraphNodeType; title: string }[];
}

interface Props {
  t: Dict;
  busy: boolean;
  error: string | null;
  initialPremise?: string;
  onFinish: (answers: WizardAnswers) => void;
  onDirect: () => void;
  onCancel: () => void;
}

const fieldClass =
  "mt-1.5 w-full rounded-xl border border-ice-deep/25 bg-white px-3.5 py-2.5 text-base leading-relaxed text-ink outline-none transition placeholder:text-ink/35 focus:border-ice focus:ring-4 focus:ring-ice/20 dark:border-white/15 dark:bg-graphite dark:text-white dark:placeholder:text-white/35";
const labelClass = "block text-sm font-extrabold text-navy dark:text-white";
// Sizing system: primary 44 / secondary+ghost 40 / small links 36.
const primaryButton = "aks-btn-primary font-extrabold";
const secondaryButton = "aks-btn-secondary font-extrabold";
const ghostButton = "aks-btn-ghost font-extrabold";

export function OutlineWizard({
  t,
  busy,
  error,
  initialPremise = "",
  onFinish,
  onDirect,
  onCancel,
}: Props) {
  const [step, setStep] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [logline, setLogline] = useState("");
  const [premise, setPremise] = useState(initialPremise);
  const [theme, setTheme] = useState("");
  const [genrePromise, setGenrePromise] = useState("");
  const [ending, setEnding] = useState("");
  const [characters, setCharacters] = useState<OutlineCharacter[]>([
    emptyOutlineCharacter(),
  ]);
  const [nodes, setNodes] = useState<{ type: GraphNodeType; title: string }[]>(
    [
      { type: "conflict", title: "" },
      { type: "clue", title: "" },
      { type: "revelation", title: "" },
    ],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [busy, onCancel]);

  const steps = [
    t.wrWizardStepPremise,
    t.wrWizardStepCharacters,
    t.wrWizardStepConflicts,
    t.wrWizardStepEnding,
  ];
  const finish = () =>
    onFinish({
      logline,
      premise,
      theme,
      genrePromise,
      ending,
      characters: characters.filter((c) => c.name.trim()),
      nodes: nodes.filter((n) => n.title.trim()),
    });

  const nodeTypeLabel = (type: GraphNodeType) =>
    type === "conflict"
      ? t.wrNodeConflict
      : type === "clue"
        ? t.wrNodeClue
        : t.wrNodeRevelation;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-deeper/50 p-2 backdrop-blur-[2px] dark:bg-black/60 sm:items-center sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={t.wrWizardTitle}
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="aks-fade-in flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-ice-deep/15 bg-white shadow-lift dark:border-white/10 dark:bg-graphite sm:max-h-[92dvh] [@media(max-height:600px)]:max-h-[calc(100dvh-1rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky header: title + steps never scroll away. */}
        <div className="shrink-0 border-b border-ice-deep/10 px-4 pb-3 pt-4 dark:border-white/10 sm:px-6 [@media(max-height:600px)]:px-4 [@media(max-height:600px)]:pb-2 [@media(max-height:600px)]:pt-3">
        <h2 className="font-display text-xl font-extrabold tracking-tight text-navy dark:text-white">
          {t.wrWizardTitle}
        </h2>
        <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink/65 dark:text-white/65 [@media(max-height:600px)]:hidden">
          {t.wrWizardHint}
        </p>
        <ol className="mt-4 flex flex-wrap gap-1.5 [@media(max-height:600px)]:mt-2" aria-label={t.wrWizardTitle}>
          {steps.map((label, i) => (
            <li
              key={label}
              aria-current={i === step ? "step" : undefined}
              className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                i === step
                  ? "bg-ice-calm text-white dark:bg-ice-calmDark"
                  : i < step
                    ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                    : "bg-ice-soft/50 text-ink/50 dark:bg-white/5 dark:text-white/50"
              }`}
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 [@media(max-height:600px)]:px-4 [@media(max-height:600px)]:py-2">
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm font-bold text-danger dark:bg-danger/10 dark:text-danger-bright">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-4 [@media(max-height:600px)]:mt-2 [@media(max-height:600px)]:space-y-3">
          {step === 0 && (
            <>
              <label className={labelClass}>
                {t.wrOutlineLogline}
                <textarea value={logline} rows={2} onChange={(e) => setLogline(e.target.value)} className={`${fieldClass}`} />
              </label>
              <label className={labelClass}>
                {t.wrOutlinePremise}
                <textarea value={premise} rows={4} onChange={(e) => setPremise(e.target.value)} className={`${fieldClass}`} />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  {t.wrOutlineTheme}
                  <textarea value={theme} rows={2} onChange={(e) => setTheme(e.target.value)} className={`${fieldClass}`} />
                </label>
                <label className={labelClass}>
                  {t.wrOutlineGenrePromise}
                  <textarea value={genrePromise} rows={2} onChange={(e) => setGenrePromise(e.target.value)} className={`${fieldClass}`} />
                </label>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              {characters.map((character, i) => {
                const update = (patch: Partial<OutlineCharacter>) =>
                  setCharacters((prev) =>
                    prev.map((c, j) => (j === i ? { ...c, ...patch } : c)),
                  );
                return (
                  <div key={i} className="space-y-3 rounded-2xl bg-ice-soft/50 p-4 dark:bg-ice/5">
                    <input
                      aria-label={t.wrOutlineCharName}
                      placeholder={t.wrOutlineCharName}
                      value={character.name}
                      onChange={(e) => update({ name: e.target.value })}
                      className={`${fieldClass} mt-0 font-bold`}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(
                        [
                          ["want", t.wrOutlineWant],
                          ["need", t.wrOutlineNeed],
                          ["wound", t.wrOutlineWound],
                          ["arc", t.wrOutlineArc],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className={labelClass}>
                          {label}
                          <textarea
                            value={character[key]}
                            rows={2}
                            onChange={(e) => update({ [key]: e.target.value })}
                            className={`${fieldClass}`}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  setCharacters((prev) => [...prev, emptyOutlineCharacter()])
                }
                className={ghostButton}
              >
                {t.wrOutlineAddCharacter}
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm font-medium text-ink/65 dark:text-white/65">
                {t.wrWizardConflictsHint}
              </p>
              {nodes.map((node, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 rounded-full bg-ice-soft px-3 py-1.5 text-center text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                    {nodeTypeLabel(node.type)}
                  </span>
                  <input
                    aria-label={`${nodeTypeLabel(node.type)} — ${t.wrWizardNodeTitle}`}
                    placeholder={t.wrWizardNodeTitle}
                    value={node.title}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n, j) =>
                          j === i ? { ...n, title: e.target.value } : n,
                        ),
                      )
                    }
                    className={`${fieldClass} mt-0 flex-1`}
                  />
                  {nodes.length > 1 && (
                    <button
                      type="button"
                      aria-label={t.wrRemoveBlock}
                      onClick={() =>
                        setNodes((prev) => prev.filter((_, j) => j !== i))
                      }
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-danger/35 font-bold text-danger transition hover:bg-danger-soft dark:border-danger-bright/35 dark:text-danger-bright dark:hover:bg-danger/10"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["conflict", t.wrWizardAddConflict],
                    ["clue", t.wrWizardAddClue],
                    ["revelation", t.wrWizardAddRevelation],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      setNodes((prev) => [...prev, { type, title: "" }])
                    }
                    className={ghostButton}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <label className={labelClass}>
              {t.wrOutlineEnding}
              <textarea
                value={ending}
                rows={5}
                onChange={(e) => setEnding(e.target.value)}
                className={`${fieldClass}`}
              />
              <span className="mt-1 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                {t.wrOutlineEndingHint}
              </span>
            </label>
          )}
        </div>

        </div>
        {/* Sticky footer exits, one hierarchy: Lanjut primary,
            Lewati secondary, Batal ghost. Skip-all / blank outline
            used to be a second full row of exits competing with
            these; they now live behind one small "Cara lain" link. */}
        <div className="shrink-0 border-t border-ice-deep/10 bg-white px-4 py-3 sm:px-6 [padding-bottom:calc(0.75rem+env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-graphite [@media(max-height:600px)]:px-4 [@media(max-height:600px)]:py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={onCancel} className={ghostButton}>
            {t.wrNewPageCancel}
          </button>
          {step > 0 && (
            <button type="button" disabled={busy} onClick={() => setStep(step - 1)} className={ghostButton}>
              ← {t.wrWizardBack}
            </button>
          )}
          <span className="flex-1" />
          {step < steps.length - 1 ? (
            <>
              <button type="button" disabled={busy} onClick={() => setStep(step + 1)} className={secondaryButton}>
                {t.wrWizardSkip}
              </button>
              <button type="button" disabled={busy} onClick={() => setStep(step + 1)} className={primaryButton}>
                {`${t.wrWizardNext} →`}
              </button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={finish} className={primaryButton}>
              {t.wrWizardFinish}
            </button>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {moreOpen && (
            <>
              <button type="button" disabled={busy} onClick={finish} className="inline-flex min-h-[36px] items-center text-[13px] font-bold text-ink/60 underline decoration-ice-deep/30 underline-offset-4 transition hover:text-ice-deep disabled:opacity-60 dark:text-white/60 dark:hover:text-ice-bright">
                {t.wrWizardSkipAll}
              </button>
              <button type="button" disabled={busy} onClick={onDirect} className="inline-flex min-h-[36px] items-center text-[13px] font-bold text-ink/60 underline decoration-ice-deep/30 underline-offset-4 transition hover:text-ice-deep disabled:opacity-60 dark:text-white/60 dark:hover:text-ice-bright">
                {t.wrWizardDirect}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
            className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-bold text-ink/50 transition hover:text-ice-deep disabled:opacity-60 dark:text-white/50 dark:hover:text-ice-bright"
          >
            {/* No i18n key for this yet; infer from the Next label. */}
            {`${t.wrWizardNext === "Lanjut" ? "Cara lain" : "Other ways"} `}
            <span aria-hidden="true">{moreOpen ? "▴" : "▾"}</span>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
