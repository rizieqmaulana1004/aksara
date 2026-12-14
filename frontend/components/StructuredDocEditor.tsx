"use client";

// Structured outline / novel-structure forms (Maulana, 2026-12-13):
// choosing Outline or Struktur Novel in the new-page popup creates a
// page with this special format instead of blank text. Data shape and
// JSON storage live in lib/documentFormats.ts; labels are bilingual
// via lib/i18n.tsx. Every change flows up through onChange, which
// marks the page dirty for the same autosave as chapters/notes.

import type { Dict } from "@/lib/i18n";
import {
  emptyOutlineChapterBeat,
  emptyOutlineCharacter,
  emptyOutlineVolume,
  type OutlineDoc,
  type StructuredDoc,
} from "@/lib/documentFormats";
import { ConflictGraphEditor } from "@/components/ConflictGraphEditor";

interface Props {
  doc: StructuredDoc;
  t: Dict;
  onChange: (next: StructuredDoc) => void;
}

const fieldClass =
  "mt-1.5 w-full rounded-xl border border-ice-deep/25 bg-white px-3.5 py-2.5 text-base leading-relaxed text-ink outline-none transition placeholder:text-ink/35 focus:border-ice focus:ring-4 focus:ring-ice/20 dark:border-white/15 dark:bg-graphite dark:text-white dark:placeholder:text-white/35";
const labelClass = "block text-sm font-extrabold tracking-wide text-navy dark:text-white";
const hintClass = "mt-0.5 text-[13px] font-medium text-ink/55 dark:text-white/55";
const sectionClass =
  "rounded-3xl border border-ice-deep/15 p-4 dark:border-white/10 sm:p-5";
const sectionTitleClass =
  "font-display text-lg font-extrabold tracking-tight text-navy dark:text-white";
const addButtonClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-full border border-ice-deep/25 px-4 text-sm font-extrabold text-ice-deep transition hover:border-ice hover:bg-ice-soft active:scale-[0.98] dark:border-white/20 dark:text-ice-bright dark:hover:bg-ice/10";
const removeButtonClass =
  "inline-flex min-h-[44px] items-center rounded-full px-3 text-[13px] font-bold text-red-600 transition hover:bg-red-50 active:scale-95 dark:text-red-300 dark:hover:bg-red-500/10";

function AutoBadge({ t }: { t: Dict }) {
  return (
    <span className="ml-2 inline-flex items-center rounded-full bg-ice-soft px-2 py-0.5 align-middle text-[11px] font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
      ✦ {t.wrAutoFilled}
    </span>
  );
}

function Field({
  label,
  hint,
  value,
  rows = 2,
  auto = false,
  t,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  rows?: number;
  auto?: boolean;
  t?: Dict;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className={labelClass}>
        {label}
        {auto && t && " "}
        {auto && t && <AutoBadge t={t} />}
        <textarea
          value={value}
          rows={rows}
          onChange={(e) => onChange(e.target.value)}
          className={fieldClass}
        />
      </label>
      {hint && <p className={hintClass}>{hint}</p>}
    </div>
  );
}

function OutlineForm({
  doc,
  t,
  onChange,
}: {
  doc: OutlineDoc;
  t: Dict;
  onChange: (next: OutlineDoc) => void;
}) {
  const set = (patch: Partial<OutlineDoc>) => onChange({ ...doc, ...patch });
  const auto = (key: string) => (doc.autoFilled ?? []).includes(key);
  return (
    <div className="space-y-5">
      <section className={`${sectionClass} space-y-4`}>
        <Field
          auto={auto("logline")}
          t={t}
          label={t.wrOutlineLogline}
          hint={t.wrOutlineLoglineHint}
          value={doc.logline}
          rows={2}
          onChange={(logline) => set({ logline })}
        />
        <Field
          auto={auto("premise")}
          t={t}
          label={t.wrOutlinePremise}
          value={doc.premise}
          rows={4}
          onChange={(premise) => set({ premise })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            auto={auto("theme")}
            t={t}
            label={t.wrOutlineTheme}
            value={doc.theme}
            onChange={(theme) => set({ theme })}
          />
          <Field
            auto={auto("genrePromise")}
            t={t}
            label={t.wrOutlineGenrePromise}
            hint={t.wrOutlineGenrePromiseHint}
            value={doc.genrePromise}
            onChange={(genrePromise) => set({ genrePromise })}
          />
        </div>
        <Field
          auto={auto("ending")}
          t={t}
          label={t.wrOutlineEnding}
          hint={t.wrOutlineEndingHint}
          value={doc.ending}
          rows={3}
          onChange={(ending) => set({ ending })}
        />
      </section>

      <section className={`${sectionClass} space-y-4`}>
        <h3 className={sectionTitleClass}>{t.wrOutlineCharacters}{auto("characters") && <AutoBadge t={t} />}</h3>
        {doc.characters.map((character, i) => {
          const update = (patch: Partial<typeof character>) =>
            set({
              characters: doc.characters.map((c, j) =>
                j === i ? { ...c, ...patch } : c,
              ),
            });
          return (
            <div
              key={i}
              className="space-y-3 rounded-2xl bg-ice-soft/50 p-4 dark:bg-ice/5"
            >
              <div className="flex items-center gap-2">
                <input
                  aria-label={t.wrOutlineCharName}
                  placeholder={t.wrOutlineCharName}
                  value={character.name}
                  onChange={(e) => update({ name: e.target.value })}
                  className={`${fieldClass} mt-0 flex-1 font-bold`}
                />
                {doc.characters.length > 1 && (
                  <button
                    type="button"
                    aria-label={t.wrRemoveBlock}
                    title={t.wrRemoveBlock}
                    onClick={() =>
                      set({
                        characters: doc.characters.filter((_, j) => j !== i),
                      })
                    }
                    className={removeButtonClass}
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.wrOutlineWant} value={character.want} onChange={(want) => update({ want })} />
                <Field label={t.wrOutlineNeed} value={character.need} onChange={(need) => update({ need })} />
                <Field label={t.wrOutlineWound} value={character.wound} onChange={(wound) => update({ wound })} />
                <Field label={t.wrOutlineArc} value={character.arc} onChange={(arc) => update({ arc })} />
              </div>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            set({ characters: [...doc.characters, emptyOutlineCharacter()] })
          }
          className={addButtonClass}
        >
          {t.wrOutlineAddCharacter}
        </button>
      </section>

      <section className={`${sectionClass} space-y-4`}>
        <h3 className={sectionTitleClass}>{t.wrOutlineStructure}{auto("structure") && <AutoBadge t={t} />}</h3>
        {doc.volumes.map((volume, i) => {
          const update = (patch: Partial<typeof volume>) =>
            set({
              volumes: doc.volumes.map((v, j) =>
                j === i ? { ...v, ...patch } : v,
              ),
            });
          return (
            <div
              key={i}
              className="space-y-3 rounded-2xl bg-ice-soft/50 p-4 dark:bg-ice/5"
            >
              <div className="flex items-center gap-2">
                <input
                  aria-label={t.wrOutlineVolumeTitle}
                  placeholder={`${t.wrOutlineVolumeTitle} ${i + 1}`}
                  value={volume.title}
                  onChange={(e) => update({ title: e.target.value })}
                  className={`${fieldClass} mt-0 flex-1 font-bold`}
                />
                {doc.volumes.length > 1 && (
                  <button
                    type="button"
                    aria-label={t.wrRemoveBlock}
                    title={t.wrRemoveBlock}
                    onClick={() =>
                      set({ volumes: doc.volumes.filter((_, j) => j !== i) })
                    }
                    className={removeButtonClass}
                  >
                    ✕
                  </button>
                )}
              </div>
              <Field label={t.wrOutlineAct1} value={volume.act1Inciting} onChange={(act1Inciting) => update({ act1Inciting })} />
              <Field label={t.wrOutlineTurning1} value={volume.turningPoint1} onChange={(turningPoint1) => update({ turningPoint1 })} />
              <Field label={t.wrOutlineAct2} value={volume.act2RaisingStakes} rows={3} onChange={(act2RaisingStakes) => update({ act2RaisingStakes })} />
              <Field label={t.wrOutlineLowest} value={volume.lowestPoint} onChange={(lowestPoint) => update({ lowestPoint })} />
              <Field label={t.wrOutlineClimax} value={volume.climax} rows={3} onChange={(climax) => update({ climax })} />
              <Field label={t.wrOutlineResolution} value={volume.resolution} onChange={(resolution) => update({ resolution })} />
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => set({ volumes: [...doc.volumes, emptyOutlineVolume()] })}
          className={addButtonClass}
        >
          {t.wrOutlineAddVolume}
        </button>
      </section>

      <section className={`${sectionClass} space-y-4`}>
        <h3 className={sectionTitleClass}>{t.wrOutlineChapterBeats}{auto("chapterBeats") && <AutoBadge t={t} />}</h3>
        {doc.chapterBeats.map((beat, i) => {
          const update = (patch: Partial<typeof beat>) =>
            set({
              chapterBeats: doc.chapterBeats.map((b, j) =>
                j === i ? { ...b, ...patch } : b,
              ),
            });
          return (
            <div
              key={i}
              className="space-y-3 rounded-2xl bg-ice-soft/50 p-4 dark:bg-ice/5"
            >
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-sm font-extrabold text-navy dark:text-white">
                  {t.wrBeatChapter}
                  <input
                    aria-label={t.wrBeatChapter}
                    inputMode="numeric"
                    value={beat.chapter}
                    onChange={(e) => update({ chapter: e.target.value })}
                    className={`${fieldClass} mt-0 w-20 text-center font-bold`}
                  />
                </label>
                <span className="flex-1" />
                {doc.chapterBeats.length > 1 && (
                  <button
                    type="button"
                    aria-label={t.wrRemoveBlock}
                    title={t.wrRemoveBlock}
                    onClick={() =>
                      set({
                        chapterBeats: doc.chapterBeats.filter((_, j) => j !== i),
                      })
                    }
                    className={removeButtonClass}
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.wrBeatGoal} value={beat.goal} onChange={(goal) => update({ goal })} />
                <Field label={t.wrBeatConflict} value={beat.conflict} onChange={(conflict) => update({ conflict })} />
                <Field label={t.wrBeatChange} value={beat.change} onChange={(change) => update({ change })} />
                <Field label={t.wrBeatHook} value={beat.closingHook} onChange={(closingHook) => update({ closingHook })} />
              </div>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            set({
              chapterBeats: [
                ...doc.chapterBeats,
                emptyOutlineChapterBeat(String(doc.chapterBeats.length + 1)),
              ],
            })
          }
          className={addButtonClass}
        >
          {t.wrOutlineAddBeat}
        </button>
      </section>
    </div>
  );
}

export function StructuredDocEditor({ doc, t, onChange }: Props) {
  // Outline = structured form; Struktur Konflik = node graph canvas.
  return doc.format === "outline-v1" ? (
    <OutlineForm doc={doc} t={t} onChange={onChange} />
  ) : (
    <ConflictGraphEditor
      graph={doc.graph}
      t={t}
      onChange={(graph) => onChange({ format: "structure-v1", graph })}
    />
  );
}
