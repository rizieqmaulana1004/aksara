"use client";

// Role-studio extra panels, added as sections to the existing studio
// pages: editor queue + notes + stats, translator glossary + stats,
// illustrator portfolio + stats, voice session log + pronunciation
// guide + stats. Audit #7: each panel's sub-sections sit behind tabs
// so only one shows at a time (the page no longer stacks everything),
// which also leaves one primary action per visible panel (audit #6).
// Each panel loads independently and shows honest loading / empty /
// error states.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { formatCount, useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { humanizeKey } from "@/lib/apiShape";
import {
  ErrorBox,
  StatusBadge,
  SuccessBox,
  ghostButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/MarketplaceUi";
import { StudioSection, formatDate } from "@/components/StudioUi";
import {
  createEditorNote,
  createGlossaryEntry,
  createPortfolioItem,
  createPronunciationEntry,
  createVoiceSession,
  deleteGlossaryEntry,
  deletePortfolioItem,
  deletePronunciationEntry,
  fetchEditorNotes,
  fetchEditorQueue,
  fetchEditorStats,
  fetchIllustratorPortfolio,
  fetchIllustratorStats,
  fetchPronunciation,
  fetchTranslatorGlossary,
  fetchTranslatorStats,
  fetchVoiceSessions,
  fetchVoiceStats,
  type EditorNote,
  type EditorQueueItem,
  type GlossaryEntry,
  type PortfolioItem,
  type PronunciationEntry,
  type StatPairs,
  type VoiceSession,
} from "@/lib/studioRoleApi";

const STAT_LABEL_KEYS: Record<string, keyof Dict> = {
  coins_earned: "srole.statCoinsEarned",
  total_earned: "srole.statCoinsEarned",
  earnings_coins: "srole.statCoinsEarned",
  contracts: "srole.statContracts",
  total_contracts: "srole.statContracts",
  active_contracts: "srole.statActive",
  active: "srole.statActive",
  completed: "srole.statCompleted",
  completed_contracts: "srole.statCompleted",
  chapters: "srole.statChapters",
  chapters_done: "srole.statChapters",
  words: "srole.statWords",
  words_translated: "srole.statWords",
  sessions: "srole.statSessions",
  total_sessions: "srole.statSessions",
  minutes: "srole.statMinutes",
  total_minutes: "srole.statMinutes",
  items: "srole.statItems",
  portfolio_items: "srole.statItems",
  rating: "srole.statRating",
  average_rating: "srole.statRating",
  pending: "srole.statPending",
  notes: "srole.statNotes",
  total_notes: "srole.statNotes",
  warmup_minutes: "srole.statWarmupMinutes",
  recorded_minutes: "srole.statRecordedMinutes",
  total_recorded_minutes: "srole.statRecordedMinutes",
  projects: "srole.statProjects",
  total_projects: "srole.statProjects",
  jobs: "srole.statJobs",
  bids: "srole.statBids",
  reviews: "srole.statReviews",
  suggestions: "srole.statSuggestions",
  glossary_terms: "srole.statGlossary",
  portfolio_pieces: "srole.statPortfolio",
  coins_held: "srole.statHeld",
  held_coins: "srole.statHeld",
  coins_released: "srole.statReleased",
  released_coins: "srole.statReleased",
  followers: "srole.statFollowers",
  hours: "srole.statHours",
  total_hours: "srole.statHours",
  days: "srole.statDays",
  recording_minutes: "srole.statRecordedMinutes",
  projects_active: "srole.statProjectsActive",
  projects_completed: "srole.statProjectsCompleted",
  deliveries_accepted: "srole.statDeliveriesAccepted",
  deliveries_pending: "srole.statDeliveriesPending",
  deliveries_revision: "srole.statDeliveriesRevision",
  pronunciation_count: "srole.statPronunciation",
  // Editor stats (backend editorStats) — without these the raw keys
  // humanized to "Saran created / orphaned / acceptance rate percent".
  suggestions_created: "srole.statSuggestionsCreated",
  suggestions_accepted: "srole.statSuggestionsAccepted",
  suggestions_rejected: "srole.statSuggestionsRejected",
  suggestions_pending: "srole.statSuggestionsPending",
  suggestions_orphaned: "srole.statSuggestionsOrphaned",
  comments_created: "srole.statCommentsCreated",
  acceptance_rate_percent: "srole.statAcceptanceRate",
  contracts_active: "srole.statActive",
  // Translator stats (backend translatorStats).
  words_accepted: "srole.statWordsAccepted",
  words_delivered: "srole.statWordsDelivered",
  draft_words: "srole.statDraftWords",
  drafts: "srole.statDrafts",
  milestones_accepted: "srole.statMilestonesAccepted",
  milestones_delivered: "srole.statMilestonesDelivered",
  milestones_rejected: "srole.statMilestonesRejected",
  glossary_entries: "srole.statGlossaryEntries",
  termbase_entries: "srole.statTermbaseEntries",
  termbase_terms_used: "srole.statTermbaseTermsUsed",
  termbase_consistency_percent: "srole.statTermbaseConsistency",
  // Illustrator stats (backend illustratorStats).
  jobs_accepted: "srole.statJobsAccepted",
  jobs_active: "srole.statJobsActive",
  jobs_completed: "srole.statJobsCompleted",
  jobs_cancelled: "srole.statJobsCancelled",
  jobs_disputed: "srole.statJobsDisputed",
  bids_pending: "srole.statBidsPending",
  portfolio_count: "srole.statPortfolioCount",
};

/** Raw queue status -> localized label (never leak "in_review"). */
function queueStatusLabel(t: Dict, lang: UiLanguage, status: string): string {
  const keys: Record<string, keyof Dict> = {
    open: "admx.queueStatusOpen",
    pending: "admx.queueStatusPending",
    in_review: "admx.queueStatusInReview",
    reviewing: "admx.queueStatusInReview",
    resolved: "admx.queueStatusResolved",
    completed: "admx.queueStatusResolved",
    rejected: "admx.queueStatusRejected",
    escalated: "admx.queueStatusEscalated",
    closed: "admx.queueStatusClosed",
  };
  const key = keys[status.toLowerCase()];
  return key ? t[key] : humanizeKey(status, lang);
}

function StatsGrid({ stats }: { stats: StatPairs | null }) {
  const { t, lang } = useI18n();
  if (stats === null) {
    return (
      <div aria-busy="true" className="grid gap-3 sm:grid-cols-3">
        <div className="aks-skeleton h-20" />
        <div className="aks-skeleton h-20" />
        <div className="aks-skeleton h-20" />
      </div>
    );
  }
  if (stats.length === 0) return <EmptyNote text={t["srole.statsEmpty"]} />;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y aks-divider py-4 sm:grid-cols-3">
      {stats.map(([key, value]) => {
        const labelKey = STAT_LABEL_KEYS[key];
        return (
          <div key={key}>
            <dt className="aks-stat-label">
              {labelKey ? t[labelKey] : humanizeKey(key, lang)}
            </dt>
            <dd className="aks-stat-num mt-1">
              {formatCount(value, lang)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="aks-empty !py-5">
      <p className="aks-empty-sub !mt-0 italic">{text}</p>
    </div>
  );
}

/** The tab label already names the section visually; keep the
 *  heading for screen-reader outline only. */
function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="sr-only">{children}</h3>;
}

/**
 * Underline sub-tabs shared by the role studios (audit #7): one
 * section visible at a time instead of every block stacked down a
 * very long page. Panels stay mounted (hidden) so half-filled forms
 * survive a tab switch. Arrow keys move between tabs.
 */
export function StudioSubTabs<T extends string>({
  idPrefix,
  label,
  tabs,
  active,
  onChange,
}: {
  idPrefix: string;
  label: string;
  tabs: readonly { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
}) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(tabs[next].key);
    buttonRefs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className="mt-4 flex gap-1 overflow-x-auto border-b aks-divider"
    >
      {tabs.map((tab, index) => {
        const isActive = tab.key === active;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.key}`}
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel-${tab.key}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`-mb-px min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-3.5 text-sm transition ${
              isActive
                ? "border-ice-calm font-semibold text-ice-deep dark:border-ice dark:text-ice-bright"
                : "border-transparent font-semibold text-ink/60 hover:border-ink/25 hover:text-ink dark:text-white/60 dark:hover:border-white/25 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Tab panel wrapper: mounted but hidden while another tab is active. */
export function StudioTabPanel({
  idPrefix,
  tabKey,
  active,
  children,
}: {
  idPrefix: string;
  tabKey: string;
  active: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${tabKey}`}
      aria-labelledby={`${idPrefix}-tab-${tabKey}`}
      hidden={active !== tabKey}
      className="pt-4"
    >
      {children}
    </div>
  );
}

function PanelNotices({
  error,
  notice,
  onRetry,
}: {
  error: boolean;
  notice: string | null;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {notice && <SuccessBox message={notice} />}
      {error && <ErrorBox message={t["srole.loadError"]} onRetry={onRetry} />}
    </>
  );
}

function dateLabel(iso: string, lang: UiLanguage): string {
  return iso ? formatDate(iso, lang) : "";
}

// ---------------------------------------------------------------------------
// Editor: queue + notes + stats
// ---------------------------------------------------------------------------

export function EditorRolePanel({ className }: { className?: string } = {}) {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<"queue" | "notes" | "stats">("queue");
  const [queue, setQueue] = useState<EditorQueueItem[] | null>(null);
  const [notes, setNotes] = useState<EditorNote[] | null>(null);
  const [stats, setStats] = useState<StatPairs | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [queueResult, notesResult, statsResult] = await Promise.allSettled([
      fetchEditorQueue(),
      fetchEditorNotes(),
      fetchEditorStats(),
    ]);
    let failed = false;
    if (queueResult.status === "fulfilled") setQueue(queueResult.value);
    else failed = true;
    if (notesResult.status === "fulfilled") setNotes(notesResult.value);
    else failed = true;
    if (statsResult.status === "fulfilled") setStats(statsResult.value);
    else failed = true;
    setError(failed);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAddNote(e: FormEvent) {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await createEditorNote({ title: noteTitle.trim(), body: noteBody.trim() });
      setNoteTitle("");
      setNoteBody("");
      setNotice(t["srole.saved"]);
      await load();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <StudioSection
      title={t["srole.editorTitle"]}
      subtitle={t["srole.editorSubtitle"]}
    className={className}>
      <PanelNotices error={error} notice={notice} onRetry={() => void load()} />
      <StudioSubTabs
        idPrefix="editor-panel"
        label={t["srole.editorTitle"]}
        tabs={[
          { key: "queue", label: t["srole.queue"] },
          { key: "notes", label: t["srole.notes"] },
          { key: "stats", label: t["srole.stats"] },
        ]}
        active={tab}
        onChange={setTab}
      />

      <StudioTabPanel idPrefix="editor-panel" tabKey="queue" active={tab}>
      <SubHeading>{t["srole.queue"]}</SubHeading>
      {queue === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-20" />
      ) : queue.length === 0 ? (
        <EmptyNote text={t["srole.queueEmpty"]} />
      ) : (
        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
          {queue.map((item) => (
            <li
              key={item.id || item.title}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <span className="block font-reader text-[16px] font-semibold text-ink dark:text-white">
                  {item.title}
                </span>
                {(item.detail || item.dueAt) && (
                  <span className="block aks-meta">
                    {item.detail}
                    {item.detail && item.dueAt && " · "}
                    {item.dueAt &&
                      t["srole.due"].replace("{date}", dateLabel(item.dueAt, lang))}
                  </span>
                )}
              </span>
              {item.status && (
                <StatusBadge
                  label={queueStatusLabel(t, lang, item.status)}
                  tone="ice"
                />
              )}
            </li>
          ))}
        </ul>
      )}
      </StudioTabPanel>

      <StudioTabPanel idPrefix="editor-panel" tabKey="notes" active={tab}>
      <SubHeading>{t["srole.notes"]}</SubHeading>
      {notes === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-20" />
      ) : notes.length === 0 ? (
        <EmptyNote text={t["srole.notesEmpty"]} />
      ) : (
        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
          {notes.map((note) => (
            <li key={note.id || `${note.title}-${note.createdAt}`} className="py-3">
              {note.title && (
                <p className="font-reader text-[16px] font-semibold text-ink dark:text-white">{note.title}</p>
              )}
              <p className="whitespace-pre-wrap font-reader text-[16px] leading-relaxed text-ink/85 dark:text-white/85">
                {note.body}
              </p>
              {note.createdAt && (
                <p className="mt-0.5 aks-meta">
                  {dateLabel(note.createdAt, lang)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onAddNote} className="mt-4 grid gap-3">
        <div>
          <label className={labelClass} htmlFor="editor-note-title">
            {t["srole.noteTitle"]}
          </label>
          <input
            id="editor-note-title"
            className={inputClass}
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="editor-note-body">
            {t["srole.noteBody"]}
          </label>
          <textarea
            id="editor-note-body"
            required
            className={`${inputClass} min-h-[80px] resize-y`}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? t.submitting : t["srole.noteAdd"]}
          </button>
        </div>
      </form>
      </StudioTabPanel>

      <StudioTabPanel idPrefix="editor-panel" tabKey="stats" active={tab}>
        <SubHeading>{t["srole.stats"]}</SubHeading>
        <StatsGrid stats={stats} />
      </StudioTabPanel>
    </StudioSection>
  );
}

// ---------------------------------------------------------------------------
// Translator: glossary + stats
// ---------------------------------------------------------------------------

export function TranslatorRolePanel({ className }: { className?: string } = {}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"glossary" | "stats">("glossary");
  const [stats, setStats] = useState<StatPairs | null>(null);
  const [entries, setEntries] = useState<GlossaryEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sourceTerm, setSourceTerm] = useState("");
  const [targetTerm, setTargetTerm] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [statsResult, glossaryResult] = await Promise.allSettled([
      fetchTranslatorStats(),
      fetchTranslatorGlossary(),
    ]);
    let failed = false;
    if (statsResult.status === "fulfilled") setStats(statsResult.value);
    else failed = true;
    if (glossaryResult.status === "fulfilled") setEntries(glossaryResult.value);
    else failed = true;
    setError(failed);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!sourceTerm.trim() || !targetTerm.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await createGlossaryEntry({
        sourceTerm: sourceTerm.trim(),
        targetTerm: targetTerm.trim(),
        note: note.trim(),
      });
      setSourceTerm("");
      setTargetTerm("");
      setNote("");
      setNotice(t["srole.saved"]);
      await load();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(entry: GlossaryEntry) {
    setBusyId(entry.id);
    setNotice(null);
    try {
      await deleteGlossaryEntry(entry.id);
      setEntries((prev) => (prev ?? []).filter((row) => row.id !== entry.id));
      setNotice(t["srole.deleted"]);
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <StudioSection
      title={t["srole.translatorTitle"]}
      subtitle={t["srole.translatorSubtitle"]}
    className={className}>
      <PanelNotices error={error} notice={notice} onRetry={() => void load()} />
      <StudioSubTabs
        idPrefix="translator-panel"
        label={t["srole.translatorTitle"]}
        tabs={[
          { key: "glossary", label: t["srole.glossary"] },
          { key: "stats", label: t["srole.stats"] },
        ]}
        active={tab}
        onChange={setTab}
      />

      <StudioTabPanel idPrefix="translator-panel" tabKey="glossary" active={tab}>
      <SubHeading>{t["srole.glossary"]}</SubHeading>
      {entries === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-20" />
      ) : entries.length === 0 ? (
        <EmptyNote text={t["srole.glossaryEmpty"]} />
      ) : (
        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
          {entries.map((entry) => (
            <li
              key={entry.id || `${entry.sourceTerm}-${entry.targetTerm}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <span className="font-reader text-[16px] font-semibold text-ink dark:text-white">
                  {`${entry.sourceTerm} → ${entry.targetTerm}`}
                </span>
                {entry.note && (
                  <span className="block aks-meta">
                    {entry.note}
                  </span>
                )}
              </span>
              {entry.id && (
                <button
                  type="button"
                  disabled={busyId === entry.id}
                  onClick={() => void onDelete(entry)}
                  className={`${ghostButtonClass} aks-btn-sm`}
                >
                  {busyId === entry.id ? t.submitting : t["srole.delete"]}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onAdd} className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="glossary-source">
            {t["srole.sourceTerm"]}
          </label>
          <input
            id="glossary-source"
            required
            className={inputClass}
            value={sourceTerm}
            onChange={(e) => setSourceTerm(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="glossary-target">
            {t["srole.targetTerm"]}
          </label>
          <input
            id="glossary-target"
            required
            className={inputClass}
            value={targetTerm}
            onChange={(e) => setTargetTerm(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="glossary-note">
            {t["srole.note"]}
          </label>
          <input
            id="glossary-note"
            className={inputClass}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? t.submitting : t["srole.add"]}
          </button>
        </div>
      </form>
      </StudioTabPanel>

      <StudioTabPanel idPrefix="translator-panel" tabKey="stats" active={tab}>
        <SubHeading>{t["srole.stats"]}</SubHeading>
        <StatsGrid stats={stats} />
      </StudioTabPanel>
    </StudioSection>
  );
}

// ---------------------------------------------------------------------------
// Illustrator: portfolio + stats
// ---------------------------------------------------------------------------

export function IllustratorRolePanel({ className }: { className?: string } = {}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"portfolio" | "stats">("portfolio");
  const [items, setItems] = useState<PortfolioItem[] | null>(null);
  const [stats, setStats] = useState<StatPairs | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [portfolioResult, statsResult] = await Promise.allSettled([
      fetchIllustratorPortfolio(),
      fetchIllustratorStats(),
    ]);
    let failed = false;
    if (portfolioResult.status === "fulfilled") setItems(portfolioResult.value);
    else failed = true;
    if (statsResult.status === "fulfilled") setStats(statsResult.value);
    else failed = true;
    setError(failed);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !imageUrl.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await createPortfolioItem({
        title: title.trim(),
        imageUrl: imageUrl.trim(),
        description: description.trim(),
      });
      setTitle("");
      setImageUrl("");
      setDescription("");
      setNotice(t["srole.saved"]);
      await load();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(item: PortfolioItem) {
    setBusyId(item.id);
    setNotice(null);
    try {
      await deletePortfolioItem(item.id);
      setItems((prev) => (prev ?? []).filter((row) => row.id !== item.id));
      setNotice(t["srole.deleted"]);
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <StudioSection
      title={t["srole.illustratorTitle"]}
      subtitle={t["srole.illustratorSubtitle"]}
    className={className}>
      <PanelNotices error={error} notice={notice} onRetry={() => void load()} />
      <StudioSubTabs
        idPrefix="illustrator-panel"
        label={t["srole.illustratorTitle"]}
        tabs={[
          { key: "portfolio", label: t["srole.portfolio"] },
          { key: "stats", label: t["srole.stats"] },
        ]}
        active={tab}
        onChange={setTab}
      />

      <StudioTabPanel idPrefix="illustrator-panel" tabKey="portfolio" active={tab}>
      <SubHeading>{t["srole.portfolio"]}</SubHeading>
      {items === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-24" />
      ) : items.length === 0 ? (
        <EmptyNote text={t["srole.portfolioEmpty"]} />
      ) : (
        <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li
              key={item.id || item.imageUrl}
              className="min-w-0"
            >
              {item.imageUrl && (
                // Portfolio images are author-supplied URLs; plain img
                // keeps arbitrary hosts working without next/image config.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-lg object-cover"
                />
              )}
              <div className="pt-3">
                <p className="font-reader text-[16px] font-semibold text-ink dark:text-white">{item.title}</p>
                {item.description && (
                  <p className="aks-meta mt-1">
                    {item.description}
                  </p>
                )}
                {item.id && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void onDelete(item)}
                    className={`${ghostButtonClass} aks-btn-sm mt-3`}
                  >
                    {busyId === item.id ? t.submitting : t["srole.delete"]}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onAdd} className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="portfolio-title">
            {t["srole.portfolioTitleField"]}
          </label>
          <input
            id="portfolio-title"
            required
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="portfolio-url">
            {t["srole.portfolioUrl"]}
          </label>
          <input
            id="portfolio-url"
            required
            type="url"
            placeholder="https://…"
            className={inputClass}
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="portfolio-desc">
            {t["srole.portfolioDesc"]}
          </label>
          <textarea
            id="portfolio-desc"
            className={`${inputClass} min-h-[72px] resize-y`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? t.submitting : t["srole.add"]}
          </button>
        </div>
      </form>
      </StudioTabPanel>

      <StudioTabPanel idPrefix="illustrator-panel" tabKey="stats" active={tab}>
        <SubHeading>{t["srole.stats"]}</SubHeading>
        <StatsGrid stats={stats} />
      </StudioTabPanel>
    </StudioSection>
  );
}

// ---------------------------------------------------------------------------
// Voice: session log + pronunciation + stats
// ---------------------------------------------------------------------------

export function VoiceRolePanel({ className }: { className?: string } = {}) {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<"sessions" | "pronunciation" | "stats">(
    "sessions",
  );
  const [sessions, setSessions] = useState<VoiceSession[] | null>(null);
  const [stats, setStats] = useState<StatPairs | null>(null);
  const [entries, setEntries] = useState<PronunciationEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [minutes, setMinutes] = useState("");
  const [sessionNote, setSessionNote] = useState("");
  const [word, setWord] = useState("");
  const [pronunciation, setPronunciation] = useState("");
  const [pronNote, setPronNote] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [sessionsResult, statsResult, pronResult] = await Promise.allSettled([
      fetchVoiceSessions(),
      fetchVoiceStats(),
      fetchPronunciation(),
    ]);
    let failed = false;
    if (sessionsResult.status === "fulfilled") setSessions(sessionsResult.value);
    else failed = true;
    if (statsResult.status === "fulfilled") setStats(statsResult.value);
    else failed = true;
    if (pronResult.status === "fulfilled") setEntries(pronResult.value);
    else failed = true;
    setError(failed);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onLogSession(e: FormEvent) {
    e.preventDefault();
    const parsed = Number(minutes);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSavingKey("session");
    setNotice(null);
    try {
      await createVoiceSession({ minutes: parsed, note: sessionNote.trim() });
      setMinutes("");
      setSessionNote("");
      setNotice(t["srole.saved"]);
      await load();
    } catch {
      setError(true);
    } finally {
      setSavingKey(null);
    }
  }

  async function onAddPronunciation(e: FormEvent) {
    e.preventDefault();
    if (!word.trim() || !pronunciation.trim()) return;
    setSavingKey("pronunciation");
    setNotice(null);
    try {
      await createPronunciationEntry({
        word: word.trim(),
        pronunciation: pronunciation.trim(),
        note: pronNote.trim(),
      });
      setWord("");
      setPronunciation("");
      setPronNote("");
      setNotice(t["srole.saved"]);
      await load();
    } catch {
      setError(true);
    } finally {
      setSavingKey(null);
    }
  }

  async function onDelete(entry: PronunciationEntry) {
    setBusyId(entry.id);
    setNotice(null);
    try {
      await deletePronunciationEntry(entry.id);
      setEntries((prev) => (prev ?? []).filter((row) => row.id !== entry.id));
      setNotice(t["srole.deleted"]);
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <StudioSection
      title={t["srole.voiceTitle"]}
      subtitle={t["srole.voiceSubtitle"]}
    className={className}>
      <PanelNotices error={error} notice={notice} onRetry={() => void load()} />
      <StudioSubTabs
        idPrefix="voice-panel"
        label={t["srole.voiceTitle"]}
        tabs={[
          { key: "sessions", label: t["srole.sessions"] },
          { key: "pronunciation", label: t["srole.pronunciation"] },
          { key: "stats", label: t["srole.stats"] },
        ]}
        active={tab}
        onChange={setTab}
      />

      <StudioTabPanel idPrefix="voice-panel" tabKey="sessions" active={tab}>
      <SubHeading>{t["srole.sessions"]}</SubHeading>
      {sessions === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-20" />
      ) : sessions.length === 0 ? (
        <EmptyNote text={t["srole.sessionsEmpty"]} />
      ) : (
        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
          {sessions.map((session) => (
            <li
              key={session.id || `${session.createdAt}-${session.minutes}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <span className="block font-reader text-[16px] font-semibold text-ink dark:text-white">
                  {session.title ||
                    t["srole.minutes"].replace(
                      "{count}",
                      formatCount(session.minutes, lang),
                    )}
                </span>
                <span className="block aks-meta">
                  {dateLabel(session.createdAt, lang)}
                  {session.note && ` · ${session.note}`}
                </span>
              </span>
              {session.title && session.minutes > 0 && (
                <StatusBadge
                  label={t["srole.minutes"].replace(
                    "{count}",
                    formatCount(session.minutes, lang),
                  )}
                  tone="ice"
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onLogSession} className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="voice-session-minutes">
            {t["srole.sessionMinutes"]}
          </label>
          <input
            id="voice-session-minutes"
            required
            type="number"
            min={1}
            className={inputClass}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="voice-session-note">
            {t["srole.sessionNote"]}
          </label>
          <input
            id="voice-session-note"
            className={inputClass}
            value={sessionNote}
            onChange={(e) => setSessionNote(e.target.value)}
          />
        </div>
        <div>
          <button
            type="submit"
            disabled={savingKey !== null}
            className={primaryButtonClass}
          >
            {savingKey === "session" ? t.submitting : t["srole.sessionLog"]}
          </button>
        </div>
      </form>
      </StudioTabPanel>

      <StudioTabPanel idPrefix="voice-panel" tabKey="pronunciation" active={tab}>
      <SubHeading>{t["srole.pronunciation"]}</SubHeading>
      {entries === null ? (
        <div aria-busy="true" className="aks-skeleton mt-3 h-20" />
      ) : entries.length === 0 ? (
        <EmptyNote text={t["srole.pronunciationEmpty"]} />
      ) : (
        <ul className="mt-2 divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
          {entries.map((entry) => (
            <li
              key={entry.id || entry.word}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <span className="font-reader text-[16px] font-semibold text-ink dark:text-white">
                  {`${entry.word} `}
                </span>
                <span className="font-reader italic text-ice-deep dark:text-ice-bright">
                  {entry.pronunciation}
                </span>
                {entry.note && (
                  <span className="block aks-meta">
                    {entry.note}
                  </span>
                )}
              </span>
              {entry.id && (
                <button
                  type="button"
                  disabled={busyId === entry.id}
                  onClick={() => void onDelete(entry)}
                  className={`${ghostButtonClass} aks-btn-sm`}
                >
                  {busyId === entry.id ? t.submitting : t["srole.delete"]}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={onAddPronunciation}
        className="mt-4 grid gap-3 sm:grid-cols-3"
      >
        <div>
          <label className={labelClass} htmlFor="pron-word">
            {t["srole.word"]}
          </label>
          <input
            id="pron-word"
            required
            className={inputClass}
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="pron-value">
            {t["srole.pronunciationField"]}
          </label>
          <input
            id="pron-value"
            required
            className={inputClass}
            value={pronunciation}
            onChange={(e) => setPronunciation(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="pron-note">
            {t["srole.note"]}
          </label>
          <input
            id="pron-note"
            className={inputClass}
            value={pronNote}
            onChange={(e) => setPronNote(e.target.value)}
          />
        </div>
        <div>
          <button
            type="submit"
            disabled={savingKey !== null}
            className={primaryButtonClass}
          >
            {savingKey === "pronunciation" ? t.submitting : t["srole.add"]}
          </button>
        </div>
      </form>
      </StudioTabPanel>

      <StudioTabPanel idPrefix="voice-panel" tabKey="stats" active={tab}>
        <SubHeading>{t["srole.stats"]}</SubHeading>
        <StatsGrid stats={stats} />
      </StudioTabPanel>
    </StudioSection>
  );
}
