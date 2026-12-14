"use client";

// Server-side manuscript checker for the author's own novels.

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import {
  fetchManuscriptCheck,
  type ManuscriptFinding,
} from "@/lib/marketplace";
import { fetchMyNovels, type StudioNovel } from "@/lib/studio";
import { StudioSection } from "./StudioUi";

export function ManuscriptCheck() {
  const { t } = useI18n();
  const [novels, setNovels] = useState<StudioNovel[]>([]);
  const [slug, setSlug] = useState("");
  const [result, setResult] = useState<{
    chaptersChecked: number;
    findings: ManuscriptFinding[];
  } | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    fetchMyNovels()
      .then((list) => {
        setNovels(list);
        if (list.length > 0) setSlug(list[0].slug);
      })
      .catch(() => undefined);
  }, []);

  if (novels.length === 0) return null;

  const kindLabel = (kind: string) =>
    ({
      repeated_word: t.checkRepeatedWord,
      double_space: t.checkDoubleSpace,
      missing_space_after_punctuation: t.checkMissingSpace,
      unbalanced_quotes: t.checkUnbalancedQuotes,
      very_long_paragraph: t.checkLongParagraph,
      lowercase_sentence_start: t.checkLowercaseStart,
    })[kind] ?? kind;

  return (
    <StudioSection title={t.checkTitle}>
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          aria-label={t.checkTitle}
          className="min-h-[48px] rounded-xl border border-ice-deep/25 bg-white px-3 font-bold text-ink dark:border-white/20 dark:bg-graphite dark:text-white"
        >
          {novels.map((novel) => (
            <option key={novel.slug} value={novel.slug}>
              {novel.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={running || !slug}
          onClick={async () => {
            setRunning(true);
            try {
              setResult(await fetchManuscriptCheck(slug));
            } finally {
              setRunning(false);
            }
          }}
          className="inline-flex min-h-[48px] items-center rounded-full bg-ice-deep px-5 font-bold text-white transition hover:bg-ice-deep/90 disabled:opacity-60"
        >
          {t.checkRun}
        </button>
        {result && (
          <p className="text-sm font-bold text-ink/70 dark:text-white/70">
            {`${result.chaptersChecked} ${t.checkChapters} · ${result.findings.length} ${t.checkFindings}`}
          </p>
        )}
      </div>
      {result && result.findings.length === 0 && (
        <p className="mt-4 text-sm font-semibold text-ink/70 dark:text-white/70">
          {t.checkClean}
        </p>
      )}
      {result && result.findings.length > 0 && (
        <ul className="mt-4 space-y-2">
          {result.findings.slice(0, 100).map((finding, index) => (
            <li
              key={`${finding.chapterNumber}-${finding.kind}-${index}`}
              className="rounded-2xl bg-ice-soft/70 px-4 py-3 text-sm dark:bg-white/5"
            >
              <span className="font-extrabold text-ice-deep dark:text-ice-bright">
                {`${t.ctChapterNumber} ${finding.chapterNumber} · ${kindLabel(finding.kind)}`}
              </span>
              <span className="mt-0.5 block text-ink/70 dark:text-white/70">
                {finding.excerpt}
              </span>
            </li>
          ))}
        </ul>
      )}
    </StudioSection>
  );
}
