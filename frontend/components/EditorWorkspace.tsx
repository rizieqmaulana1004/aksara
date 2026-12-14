"use client";

// Ruang sunting editor untuk satu bab terkontrak. Teks penulis tidak
// pernah ditimpa dari sini: editor bekerja di salinan kerja, lalu
// paragraf yang berubah dikirim sebagai SARAN (sistem suggestion yang
// sama) untuk diterima/ditolak penulis. Komentar per paragraf memakai
// suggestion kind='comment' yang terjangkar paragraf — party-only di
// server (penulis atau editor/translator aktif), bukan komentar
// pembaca publik. Kirim milestone = saran terkirim + pesan kontrak
// ringkasan ke penulis; escrow/uang tidak disentuh dari sini.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createSuggestion,
  fetchSuggestions,
  replyToSuggestion,
  type ChapterSuggestion,
} from "@/lib/api";
import { formatCount, useI18n } from "@/lib/i18n";
import {
  changedParagraphs,
  countWords,
  fetchChapterVersionBody,
  fetchChapterVersions,
  findReplaceLiteral,
  splitParagraphs,
  termConsistency,
  type ChapterVersionMeta,
  type QueueBook,
  type QueueChapter,
} from "@/lib/editorQueue";
import { sendContractMessage, type TermbaseEntry } from "@/lib/marketplace";
import {
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./StudioUi";

const MAX_SUGGESTIONS_PER_SUBMIT = 50;
const MAX_ANCHOR_RUNES = 10000;

export function EditorWorkspace({
  book,
  chapter,
  body,
  terms,
  onSubmitted,
  onOpenSuggestionMode,
}: {
  book: QueueBook;
  chapter: QueueChapter;
  body: string;
  terms: TermbaseEntry[];
  onSubmitted: () => void;
  onOpenSuggestionMode: () => void;
}) {
  const { t, lang } = useI18n();
  const slug = book.novel.slug;
  const [working, setWorking] = useState(body);
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [wholeWord, setWholeWord] = useState(false);
  const [comments, setComments] = useState<ChapterSuggestion[]>([]);
  const [commentDraft, setCommentDraft] = useState<Record<number, string>>({});
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<ChapterVersionMeta[] | null>(null);
  const [versionBody, setVersionBody] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setWorking(body), [body, chapter.id]);

  const loadComments = useCallback(async () => {
    try {
      const { suggestions } = await fetchSuggestions(slug, chapter.id, {
        kind: "comment",
      });
      setComments(suggestions);
    } catch {
      setComments([]);
    }
  }, [slug, chapter.id]);

  useEffect(() => {
    void loadComments();
    setVersions(null);
    setVersionBody(null);
    fetchChapterVersions(slug, chapter.id)
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [loadComments, slug, chapter.id]);

  const paragraphs = useMemo(() => splitParagraphs(body), [body]);
  const diff = useMemo(() => changedParagraphs(body, working), [body, working]);
  const replacePreview = useMemo(
    () => findReplaceLiteral(working, find, replace, { wholeWord }),
    [working, find, replace, wholeWord],
  );
  const termIssues = useMemo(
    () => termConsistency([{ number: chapter.number, body: working }], terms),
    [working, terms, chapter.number],
  );
  const commentsByParagraph = useMemo(() => {
    const map = new Map<number, ChapterSuggestion[]>();
    for (const comment of comments) {
      const rows = map.get(comment.paragraphIndex) ?? [];
      rows.push(comment);
      map.set(comment.paragraphIndex, rows);
    }
    return map;
  }, [comments]);

  async function postParagraphComment(paragraphIndex: number) {
    const text = (commentDraft[paragraphIndex] ?? "").trim();
    const paragraph = paragraphs[paragraphIndex];
    if (!text || !paragraph) return;
    setBusy(`comment-${paragraphIndex}`);
    setError(null);
    try {
      const quoted = Array.from(paragraph).slice(0, 120).join("");
      await createSuggestion(slug, chapter.id, {
        kind: "comment",
        paragraphIndex,
        startOffset: 0,
        endOffset: Array.from(quoted).length,
        quotedText: quoted,
        comment: text,
      });
      setCommentDraft((prev) => ({ ...prev, [paragraphIndex]: "" }));
      await loadComments();
    } catch {
      setError(t["estudio.wsCommentError"]);
    } finally {
      setBusy(null);
    }
  }

  async function submitMilestone() {
    if (!diff.aligned || diff.changed.length === 0) return;
    const batch = diff.changed.slice(0, MAX_SUGGESTIONS_PER_SUBMIT);
    const tooLong = batch.some(
      (row) =>
        Array.from(row.original).length > MAX_ANCHOR_RUNES ||
        Array.from(row.replacement).length > MAX_ANCHOR_RUNES,
    );
    if (tooLong) {
      setError(t["estudio.wsParagraphTooLong"]);
      return;
    }
    setBusy("submit");
    setError(null);
    let sent = 0;
    try {
      for (const row of batch) {
        await createSuggestion(slug, chapter.id, {
          kind: "suggestion",
          paragraphIndex: row.paragraphIndex,
          startOffset: 0,
          endOffset: Array.from(row.original).length,
          quotedText: row.original,
          originalText: row.original,
          replacementText: row.replacement,
        });
        sent += 1;
      }
      // Milestone summary to the writer in the contract thread
      // (best effort — the suggestions themselves are the delivery).
      await sendContractMessage(
        book.contractId,
        `${t["estudio.wsMilestoneMessage"]} ${chapter.number}. ${chapter.title} — ${sent} ${t["estudio.wsSuggestionsSent"]}`,
      ).catch(() => undefined);
      setNotice(
        `${sent} ${t["estudio.wsSuggestionsSent"]}` +
          (diff.changed.length > sent
            ? ` (${diff.changed.length - sent} ${t["estudio.wsSuggestionsLeft"]})`
            : ""),
      );
      onSubmitted();
    } catch {
      setError(
        sent > 0
          ? `${sent} ${t["estudio.wsSuggestionsSent"]} — ${t["estudio.wsSubmitError"]}`
          : t["estudio.wsSubmitError"],
      );
      if (sent > 0) onSubmitted();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm font-medium text-ink/70 dark:text-white/70">
          {t["estudio.wsHint"]}{" "}
          <strong className="text-navy dark:text-white">
            {formatCount(countWords(body), lang)} →{" "}
            {formatCount(countWords(working), lang)} {t["estudio.words"]}
          </strong>
        </p>
        <button type="button" className={secondaryButtonClass} onClick={onOpenSuggestionMode}>
          {t["estudio.wsSuggestionMode"]}
        </button>
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-ice-soft px-4 py-3 text-sm font-bold text-ice-deep dark:bg-ice/10 dark:text-ice-bright">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Working copy + find/replace */}
      <div>
        <label htmlFor="editor-working" className={labelClass}>
          {t["estudio.wsWorkingCopy"]}
        </label>
        <textarea
          id="editor-working"
          value={working}
          onChange={(e) => setWorking(e.target.value)}
          rows={16}
          className={`${inputClass} font-serif leading-relaxed`}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="editor-find" className={labelClass}>
              {t["estudio.wsFind"]}
            </label>
            <input id="editor-find" value={find} onChange={(e) => setFind(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="editor-replace" className={labelClass}>
              {t["estudio.wsReplace"]}
            </label>
            <input id="editor-replace" value={replace} onChange={(e) => setReplace(e.target.value)} className={inputClass} />
          </div>
          <button
            type="button"
            className={`${secondaryButtonClass} min-h-[44px]`}
            disabled={!find || replacePreview.count === 0}
            onClick={() => setWorking(replacePreview.result)}
          >
            {t["estudio.wsReplaceAll"]} ({replacePreview.count})
          </button>
        </div>
        <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-ink/75 dark:text-white/75">
          <input
            type="checkbox"
            checked={wholeWord}
            onChange={(e) => setWholeWord(e.target.checked)}
            className="h-5 w-5 accent-[#0284c7]"
          />
          {t["estudio.wsWholeWord"]}
        </label>
        {!diff.aligned && working !== body && (
          <p role="note" className="mt-1 text-sm font-semibold text-ink/70 dark:text-white/70">
            {t["estudio.wsNotAligned"]}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={`${primaryButtonClass} min-h-[44px]`}
            disabled={busy !== null || !diff.aligned || diff.changed.length === 0}
            onClick={() => void submitMilestone()}
          >
            {busy === "submit"
              ? t["estudio.wsSubmitting"]
              : `${t["estudio.wsSubmitMilestone"]} (${diff.changed.length})`}
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={working === body}
            onClick={() => setWorking(body)}
          >
            {t["estudio.wsReset"]}
          </button>
        </div>
      </div>

      {/* Termbase consistency on the working copy */}
      <div>
        <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
          {t["estudio.wsTermConsistency"]} ({termIssues.length})
        </h3>
        {terms.length === 0 ? (
          <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t["estudio.wsTermEmpty"]}</p>
        ) : termIssues.length === 0 ? (
          <p className="mt-1 text-sm font-semibold text-ink/65 dark:text-white/65">{t["estudio.wsTermClean"]}</p>
        ) : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {termIssues.map((issue) => (
              <li key={`${issue.found}-${issue.preferred}`} className="rounded-xl bg-ice-soft/60 px-3 py-2 font-medium text-ink/85 dark:bg-white/5 dark:text-white/85">
                “{issue.found}” → <strong>{issue.preferred}</strong> · {issue.count}×
                <button
                  type="button"
                  className="ml-2 min-h-[44px] font-bold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
                  onClick={() =>
                    setWorking(
                      findReplaceLiteral(working, issue.found, issue.preferred, {
                        wholeWord: true,
                        caseSensitive: true,
                      }).result,
                    )
                  }
                >
                  {t["estudio.wsTermFix"]}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Paragraph comments (party-only) */}
      <div>
        <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
          {t["estudio.wsParagraphComments"]}
        </h3>
        <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t["estudio.wsParagraphHint"]}</p>
        <ol className="mt-3 space-y-3">
          {paragraphs.map((paragraph, index) => {
            const rows = commentsByParagraph.get(index) ?? [];
            return (
              <li key={index} className="rounded-2xl border border-ice-deep/12 p-3 dark:border-white/10">
                <p className="font-serif text-[15px] leading-relaxed text-ink/90 dark:text-white/90">
                  <span className="mr-2 text-xs font-extrabold text-ice-deep dark:text-ice-bright">¶{index + 1}</span>
                  {paragraph}
                </p>
                {rows.map((comment) => (
                  <div key={comment.id} className="mt-2 rounded-xl bg-ice-soft/60 px-3 py-2 text-sm dark:bg-white/5">
                    <p className="font-bold text-navy dark:text-white">
                      {comment.authorName}{" "}
                      <span className="font-semibold text-ink/55 dark:text-white/55">
                        · {comment.status} · {formatDate(comment.createdAt, lang)}
                      </span>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-ink/85 dark:text-white/85">{comment.comment}</p>
                    {comment.replies.map((reply) => (
                      <p key={reply.id} className="mt-1.5 border-l-2 border-ice pl-2 text-ink/80 dark:text-white/80">
                        <strong>{reply.authorName}:</strong> {reply.body}
                      </p>
                    ))}
                    <div className="mt-2 flex gap-2">
                      <input
                        value={replyDraft[comment.id] ?? ""}
                        onChange={(e) => setReplyDraft((prev) => ({ ...prev, [comment.id]: e.target.value }))}
                        placeholder={t["estudio.wsReplyPlaceholder"]}
                        aria-label={t["estudio.wsReplyPlaceholder"]}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        className={`${secondaryButtonClass} min-h-[44px] shrink-0`}
                        disabled={!(replyDraft[comment.id] ?? "").trim() || busy !== null}
                        onClick={async () => {
                          setBusy(`reply-${comment.id}`);
                          try {
                            await replyToSuggestion(comment.id, (replyDraft[comment.id] ?? "").trim());
                            setReplyDraft((prev) => ({ ...prev, [comment.id]: "" }));
                            await loadComments();
                          } catch {
                            setError(t["estudio.wsCommentError"]);
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        {t["estudio.wsReply"]}
                      </button>
                    </div>
                  </div>
                ))}
                <div className="mt-2 flex gap-2">
                  <input
                    value={commentDraft[index] ?? ""}
                    onChange={(e) => setCommentDraft((prev) => ({ ...prev, [index]: e.target.value }))}
                    placeholder={t["estudio.wsCommentPlaceholder"]}
                    aria-label={`${t["estudio.wsCommentPlaceholder"]} ¶${index + 1}`}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    className={`${secondaryButtonClass} min-h-[44px] shrink-0`}
                    disabled={!(commentDraft[index] ?? "").trim() || busy !== null}
                    onClick={() => void postParagraphComment(index)}
                  >
                    {t["estudio.wsCommentPost"]}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Version history (read-only for the contracted editor) */}
      <div>
        <h3 className="font-display text-base font-extrabold text-navy dark:text-white">
          {t["estudio.wsVersions"]}
        </h3>
        {versions === null ? (
          <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t["estudio.loading"]}</p>
        ) : versions.length === 0 ? (
          <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{t["estudio.wsVersionsEmpty"]}</p>
        ) : (
          <ul className="mt-2 divide-y divide-ice-deep/10 dark:divide-white/10">
            {versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 font-medium text-ink/80 dark:text-white/80">
                  {formatDate(version.createdAt, lang)} · {version.source} ·{" "}
                  {formatCount(version.wordCount, lang)} {t["estudio.words"]}
                  {version.title ? ` · ${version.title}` : ""}
                </span>
                <button
                  type="button"
                  className={`${secondaryButtonClass} min-h-[44px]`}
                  onClick={async () => {
                    try {
                      const full = await fetchChapterVersionBody(slug, chapter.id, version.id);
                      setVersionBody(full.body);
                    } catch {
                      setError(t["estudio.wsVersionError"]);
                    }
                  }}
                >
                  {t["estudio.wsVersionView"]}
                </button>
              </li>
            ))}
          </ul>
        )}
        {versionBody !== null && (
          <div className="mt-3">
            <p className="text-sm font-bold text-navy dark:text-white">
              {t["estudio.wsVersionReadOnly"]} · {formatCount(countWords(versionBody), lang)}{" "}
              {t["estudio.words"]}
            </p>
            <pre className="mt-2 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ice-soft/60 p-4 font-serif text-[15px] leading-relaxed text-ink/85 dark:bg-white/5 dark:text-white/85">
              {versionBody}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
