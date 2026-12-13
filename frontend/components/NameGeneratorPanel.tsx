"use client";

// Name generator panel for Tokoh creation: pick origin/gender/genre,
// generate, copy, or insert straight as a Tokoh via callback.

import { useState } from "react";
import {
  generateNames,
  NAME_GENDERS,
  NAME_GENRES,
  NAME_ORIGINS,
  type GeneratedName,
  type NameGender,
  type NameGenre,
  type NameOrigin,
} from "@/lib/nameGenerator";
import { useStudio2Text } from "./StudioEmptyState";

export interface NameGeneratorPanelProps {
  /** Insert-as-Tokoh: parent creates the bible entry. Button hidden when absent. */
  onInsertCharacter?: (name: GeneratedName) => void;
  /** Existing Tokoh names to avoid generating again. */
  excludeNames?: string[];
  initialOrigin?: NameOrigin;
  initialGender?: NameGender;
  initialGenre?: NameGenre;
  count?: number;
  className?: string;
}

const selectClass =
  "min-h-[44px] w-full rounded-xl border border-ice-deep/25 bg-white px-3 py-2 text-base font-semibold text-ink dark:border-white/15 dark:bg-graphite dark:text-white";

export function NameGeneratorPanel({
  onInsertCharacter,
  excludeNames,
  initialOrigin = "indonesian",
  initialGender = "neutral",
  initialGenre = "modern",
  count = 8,
  className = "",
}: NameGeneratorPanelProps) {
  const s2 = useStudio2Text();
  const [origin, setOrigin] = useState<NameOrigin>(initialOrigin);
  const [gender, setGender] = useState<NameGender>(initialGender);
  const [genre, setGenre] = useState<NameGenre>(initialGenre);
  const [names, setNames] = useState<GeneratedName[]>(() =>
    generateNames({ count, origin: initialOrigin, gender: initialGender, genre: initialGenre, exclude: excludeNames }),
  );
  const [copied, setCopied] = useState<string | null>(null);

  const regenerate = (o: NameOrigin, g: NameGender, gr: NameGenre) => {
    setNames(generateNames({ count, origin: o, gender: g, genre: gr, exclude: excludeNames }));
    setCopied(null);
  };

  const copy = async (name: GeneratedName) => {
    try {
      await navigator.clipboard.writeText(name.full);
      setCopied(name.full);
    } catch {
      setCopied(null);
    }
  };

  const originLabel = (o: NameOrigin) =>
    o === "indonesian"
      ? s2("nameGenOriginId", "Indonesia", "Indonesian")
      : o === "international"
        ? s2("nameGenOriginIntl", "Internasional", "International")
        : s2("nameGenOriginMixed", "Campuran", "Mixed");
  const genderLabel = (g: NameGender) =>
    g === "male"
      ? s2("nameGenMale", "Laki-laki", "Male")
      : g === "female"
        ? s2("nameGenFemale", "Perempuan", "Female")
        : s2("nameGenNeutral", "Netral", "Neutral");
  const genreLabel = (g: NameGenre) =>
    g === "modern"
      ? s2("nameGenModern", "Modern", "Modern")
      : g === "fantasy"
        ? s2("nameGenFantasy", "Fantasi", "Fantasy")
        : g === "romance"
          ? s2("nameGenRomance", "Romansa", "Romance")
          : s2("nameGenMystery", "Misteri", "Mystery");

  return (
    <section className={`aks-card p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-navy dark:text-white">
          {s2("nameGenTitle", "Generator Nama Tokoh", "Character Name Generator")}
        </h3>
        <button
          type="button"
          className="aks-btn-primary min-h-[44px]"
          onClick={() => regenerate(origin, gender, genre)}
        >
          {s2("nameGenGenerate", "Buat Nama", "Generate")}
        </button>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="aks-label">{s2("nameGenOrigin", "Asal nama", "Origin")}</span>
          <select
            className={selectClass}
            value={origin}
            onChange={(e) => {
              const v = e.target.value as NameOrigin;
              setOrigin(v);
              regenerate(v, gender, genre);
            }}
          >
            {NAME_ORIGINS.map((o) => (
              <option key={o} value={o}>{originLabel(o)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="aks-label">{s2("nameGenGender", "Gender", "Gender")}</span>
          <select
            className={selectClass}
            value={gender}
            onChange={(e) => {
              const v = e.target.value as NameGender;
              setGender(v);
              regenerate(origin, v, genre);
            }}
          >
            {NAME_GENDERS.map((g) => (
              <option key={g} value={g}>{genderLabel(g)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="aks-label">{s2("nameGenGenre", "Rasa genre", "Genre flavor")}</span>
          <select
            className={selectClass}
            value={genre}
            onChange={(e) => {
              const v = e.target.value as NameGenre;
              setGenre(v);
              regenerate(origin, gender, v);
            }}
          >
            {NAME_GENRES.map((g) => (
              <option key={g} value={g}>{genreLabel(g)}</option>
            ))}
          </select>
        </label>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {names.map((name) => (
          <li
            key={name.full}
            className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-ice-deep/15 bg-ice-soft/40 px-3 py-2 dark:border-white/10 dark:bg-white/5"
          >
            <span className="min-w-0 truncate font-semibold text-navy dark:text-white">{name.full}</span>
            <span className="flex shrink-0 gap-1">
              <button
                type="button"
                className="min-h-[44px] rounded-full px-3 text-sm font-bold text-ice-deep hover:bg-white dark:text-ice-bright dark:hover:bg-white/10"
                onClick={() => void copy(name)}
              >
                {copied === name.full
                  ? s2("nameGenCopied", "Tersalin", "Copied")
                  : s2("nameGenCopy", "Salin", "Copy")}
              </button>
              {onInsertCharacter && (
                <button
                  type="button"
                  className="min-h-[44px] rounded-full bg-ice px-3 text-sm font-bold text-navy-deeper hover:bg-ice-bright"
                  onClick={() => onInsertCharacter(name)}
                >
                  {s2("nameGenInsert", "Jadikan Tokoh", "Add as Character")}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
