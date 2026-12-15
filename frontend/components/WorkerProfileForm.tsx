"use client";

// Public editor/translator profile editor (000032): headline,
// specialties, languages, rate note, availability, turnaround, and
// one before/after sample. Shown on the public user profile.

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import {
  fetchMyWorkerProfile,
  saveWorkerProfile,
  type WorkerProfile,
} from "@/lib/marketplace";
import { inputClass, labelClass, primaryButtonClass } from "./MarketplaceUi";
import { TalentPackagesEditor } from "./TalentPackagesEditor";

export function WorkerProfileForm({
  capability,
}: {
  capability: "editor" | "translator";
}) {
  const { t, lang } = useI18n();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const [form, setForm] = useState<Omit<WorkerProfile, "capability">>({
    headline: "",
    specialties: "",
    languages: "",
    rateNote: "",
    acceptingJobs: true,
    turnaroundDays: null,
    samples: [],
    packages: [],
    availableFrom: null,
    weeklyHours: null,
  });
  const [sample, setSample] = useState({ title: "", before: "", after: "" });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetchMyWorkerProfile(capability)
      .then((profile) => {
        if (!profile) return;
        setForm(profile);
        if (profile.samples[0]) setSample(profile.samples[0]);
      })
      .catch(() => setLoadError(true));
  }, [capability]);

  async function onSave() {
    setBusy(true);
    setSaved(false);
    setSaveError(false);
    try {
      const samples =
        sample.before.trim() || sample.after.trim() ? [sample] : [];
      await saveWorkerProfile(capability, { ...form, samples });
      setSaved(true);
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  const field = (
    label: string,
    key: "headline" | "specialties" | "languages" | "rateNote",
  ) => (
    <div>
      <label htmlFor={`wp-${capability}-${key}`} className={labelClass}>
        {label}
      </label>
      <input
        id={`wp-${capability}-${key}`}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className={inputClass}
      />
    </div>
  );

  return (
    <section className="aks-card aks-card-pad">
      <h2 className="aks-h2">
        {L("Profil Publik", "Public Profile")}
      </h2>
      <p className="aks-meta mt-1">
        {L(
          "Tampil di profil publikmu dan membantu penulis memilihmu.",
          "Shown on your public profile to help writers choose you.",
        )}
      </p>
      {loadError && (
        <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-semibold text-danger dark:border-danger-bright/30 dark:bg-danger-soft0/10 dark:text-danger-bright">
          {t.hubProfileLoadError}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {field(L("Judul Profil", "Headline"), "headline")}
        {field(L("Spesialisasi", "Specialties"), "specialties")}
        {field(
          capability === "translator"
            ? L("Pasangan bahasa", "Language pairs")
            : L("Bahasa", "Languages"),
          "languages",
        )}
        {field(L("Catatan tarif", "Rate note"), "rateNote")}
        <div>
          <label htmlFor={`wp-${capability}-turnaround`} className={labelClass}>
            {L("Estimasi pengerjaan (hari)", "Turnaround (days)")}
          </label>
          <input
            id={`wp-${capability}-turnaround`}
            type="number"
            min={1}
            max={365}
            value={form.turnaroundDays ?? ""}
            onChange={(e) =>
              setForm({
                ...form,
                turnaroundDays: e.target.value ? Number(e.target.value) : null,
              })
            }
            className={inputClass}
          />
        </div>
        <label className="flex min-h-[40px] items-center gap-3 font-semibold text-ink/80 dark:text-white/80">
          <input
            type="checkbox"
            checked={form.acceptingJobs}
            onChange={(e) =>
              setForm({ ...form, acceptingJobs: e.target.checked })
            }
            className="h-5 w-5 accent-[#0369a1]"
          />
          {L("Sedang menerima pekerjaan", "Accepting jobs")}
        </label>
      </div>
      <div className="mt-4">
        <label htmlFor={`wp-${capability}-sample-title`} className={labelClass}>
          {L("Judul contoh", "Sample title")}
        </label>
        <input
          id={`wp-${capability}-sample-title`}
          value={sample.title}
          onChange={(e) => setSample({ ...sample, title: e.target.value })}
          className={inputClass}
        />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`wp-${capability}-before`} className={labelClass}>
            {capability === "translator"
              ? L("Contoh: teks sumber", "Sample: source text")
              : L("Contoh: sebelum edit", "Sample: before edit")}
          </label>
          <textarea
            id={`wp-${capability}-before`}
            value={sample.before}
            onChange={(e) => setSample({ ...sample, before: e.target.value })}
            rows={4}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`wp-${capability}-after`} className={labelClass}>
            {capability === "translator"
              ? L("Contoh: hasil terjemahan", "Sample: translation")
              : L("Contoh: sesudah edit", "Sample: after edit")}
          </label>
          <textarea
            id={`wp-${capability}-after`}
            value={sample.after}
            onChange={(e) => setSample({ ...sample, after: e.target.value })}
            rows={4}
            className={inputClass}
          />
        </div>
      </div>
      <div className="mt-5 border-t border-ink/10 pt-5 dark:border-white/10">
        <TalentPackagesEditor
          idPrefix={`wp-${capability}`}
          packages={form.packages}
          onPackagesChange={(packages) => setForm({ ...form, packages })}
          availability={{
            availableFrom: form.availableFrom ?? "",
            weeklyHours: form.weeklyHours?.toString() ?? "",
          }}
          onAvailabilityChange={(next) =>
            setForm({
              ...form,
              availableFrom: next.availableFrom || null,
              weeklyHours: next.weeklyHours ? Number(next.weeklyHours) : null,
            })
          }
        />
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onSave()}
          className={primaryButtonClass}
        >
          {busy ? t.submitting : t.studioSaveChanges}
        </button>
        {saved && (
          <p className="text-sm font-semibold text-ice-deep dark:text-ice-bright" role="status">
            {t.studioSaved}
          </p>
        )}
        {saveError && (
          <p className="text-sm font-semibold text-danger dark:text-danger-bright" role="alert">
            {t.hubProfileSaveError}
          </p>
        )}
      </div>
    </section>
  );
}
