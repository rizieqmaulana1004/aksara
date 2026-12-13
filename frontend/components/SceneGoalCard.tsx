"use client";

// Scene goal card: tujuan / konflik / hook + checklist, fully
// controlled — parent owns persistence (e.g. per-chapter document).

import { useState } from "react";
import {
  sceneGoalCompletion,
  toggleSceneChecklistItem,
  type SceneGoal,
} from "@/lib/authorHelpers";
import { useStudio2Text } from "./StudioEmptyState";

export interface SceneGoalCardProps {
  value: SceneGoal;
  onChange: (next: SceneGoal) => void;
  readOnly?: boolean;
  className?: string;
}

let seq = 0;
function itemId(): string {
  seq += 1;
  return `scene-${Date.now().toString(36)}-${seq.toString(36)}`;
}

const fieldClass =
  "mt-1.5 min-h-[44px] w-full rounded-xl border border-ice-deep/25 bg-white px-3.5 py-2.5 text-base text-ink shadow-sm transition placeholder:text-ink/40 hover:border-ice-deep/40 focus:border-ice focus:outline-none focus:ring-4 focus:ring-ice/20 disabled:opacity-60 dark:border-white/15 dark:bg-graphite dark:text-white dark:placeholder:text-white/40";

export function SceneGoalCard({
  value,
  onChange,
  readOnly = false,
  className = "",
}: SceneGoalCardProps) {
  const s2 = useStudio2Text();
  const [draft, setDraft] = useState("");
  const completion = sceneGoalCompletion(value);

  const fields: {
    key: "goal" | "conflict" | "hook";
    label: string;
    placeholder: string;
  }[] = [
    {
      key: "goal",
      label: s2("sceneGoalGoal", "Tujuan adegan", "Scene goal"),
      placeholder: s2("sceneGoalGoalHint", "Apa yang harus berubah di akhir adegan ini?", "What must change by the end of this scene?"),
    },
    {
      key: "conflict",
      label: s2("sceneGoalConflict", "Konflik", "Conflict"),
      placeholder: s2("sceneGoalConflictHint", "Apa yang menghalangi tujuan itu?", "What stands in the way?"),
    },
    {
      key: "hook",
      label: s2("sceneGoalHook", "Hook penutup", "Closing hook"),
      placeholder: s2("sceneGoalHookHint", "Apa yang menarik pembaca ke adegan/bab berikutnya?", "What pulls the reader into the next scene/chapter?"),
    },
  ];

  const addItem = () => {
    const label = draft.trim();
    if (!label || readOnly) return;
    onChange({
      ...value,
      checklist: [...value.checklist, { id: itemId(), label, done: false }],
    });
    setDraft("");
  };

  return (
    <section className={`aks-card p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-navy dark:text-white">
          {s2("sceneGoalTitle", "Tujuan Adegan", "Scene Goal")}
        </h3>
        <span
          className={`rounded-full px-3 py-1 text-xs font-extrabold ${
            completion.isComplete
              ? "bg-ice text-navy-deeper"
              : "bg-ice-soft text-ice-deep dark:bg-white/10 dark:text-ice-bright"
          }`}
        >
          {completion.isComplete
            ? s2("sceneGoalComplete", "Lengkap", "Complete")
            : s2("sceneGoalPercent", "{percent}% terisi", "{percent}% filled", { percent: completion.percent })}
        </span>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-ice-soft dark:bg-white/10"
        role="progressbar"
        aria-valuenow={completion.percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-ice transition-all" style={{ width: `${completion.percent}%` }} />
      </div>
      <div className="mt-4 space-y-4">
        {fields.map((field) => (
          <label key={field.key} className="block">
            <span className="aks-label">{field.label}</span>
            <textarea
              className={fieldClass}
              rows={2}
              value={value[field.key]}
              placeholder={field.placeholder}
              disabled={readOnly}
              onChange={(e) => onChange({ ...value, [field.key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p className="aks-label mt-5">
        {s2("sceneGoalChecklist", "Checklist adegan", "Scene checklist")}
        {completion.checklistTotal > 0 &&
          ` (${completion.checklistDone}/${completion.checklistTotal})`}
      </p>
      <ul className="mt-2 space-y-1">
        {value.checklist.map((item) => (
          <li key={item.id} className="flex min-h-[44px] items-center gap-2">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-ice-deep"
              checked={item.done}
              disabled={readOnly}
              onChange={() => onChange(toggleSceneChecklistItem(value, item.id))}
              aria-label={item.label}
            />
            <span className={`min-w-0 flex-1 text-sm ${item.done ? "text-ink/45 line-through dark:text-white/45" : "text-ink dark:text-white"}`}>
              {item.label}
            </span>
            {!readOnly && (
              <button
                type="button"
                className="min-h-[44px] shrink-0 rounded-full px-3 text-sm font-bold text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-white/10"
                onClick={() =>
                  onChange({ ...value, checklist: value.checklist.filter((i) => i.id !== item.id) })
                }
                aria-label={s2("sceneGoalRemove", "Hapus {label}", "Remove {label}", { label: item.label })}
              >
                {s2("sceneGoalRemoveShort", "Hapus", "Remove")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className="mt-2 flex gap-2">
          <input
            className={`${fieldClass} mt-0 flex-1`}
            value={draft}
            placeholder={s2("sceneGoalAddHint", "Tambah poin checklist…", "Add a checklist item…")}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItem();
              }
            }}
          />
          <button type="button" className="aks-btn-secondary min-h-[44px] shrink-0" onClick={addItem} disabled={!draft.trim()}>
            {s2("sceneGoalAdd", "Tambah", "Add")}
          </button>
        </div>
      )}
    </section>
  );
}
