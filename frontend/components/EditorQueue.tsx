"use client";

// Antrean kerja editor/translator: satu daftar lintas kontrak —
// revisi dulu, lalu lewat tenggat, tenggat terdekat, saran menunggu
// terbanyak. Status, deadline (kontrak atau lokal), dan alasan
// penolakan terstruktur tampil di baris yang sama.

import { useState } from "react";
import { formatCount, useI18n } from "@/lib/i18n";
import { submitEditorReview } from "@/lib/roleWorkflows";
import { marketplaceErrorMessage } from "./MarketplaceUi";
import type { QueueBook, QueueChapter, QueueItem } from "@/lib/editorQueue";
import { rejectCategoryLabel } from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import { EmptyState, formatDate, primaryButtonClass, secondaryButtonClass } from "./StudioUi";

export function EditorQueue({
  items,
  openingId,
  onOpen,
  onSelectBook,
  onHandoverChanged,
}: {
  items: QueueItem[];
  openingId: string | null;
  onOpen: (book: QueueBook, chapter: QueueChapter) => void;
  onSelectBook: (contractId: string) => void;
  onHandoverChanged?: () => void;
}) {
  const { t, lang } = useI18n();
  const L = (id: string, en: string) => (lang === "id" ? id : en);
  const [handoverBusy, setHandoverBusy] = useState<string | null>(null);
  const [handoverError, setHandoverError] = useState("");
  const [handoverDone, setHandoverDone] = useState<ReadonlySet<string>>(new Set());
  // Long queues used to truncate silently at 40 rows — chapters
  // past the cut were unreachable from the queue with no sign.
  const [showAll, setShowAll] = useState(false);
  const visibleItems = showAll ? items : items.slice(0, 40);
  if (items.length === 0) {
    return (
      <EmptyState
        title={t["estudio.queueEmptyTitle"]}
        hint={t["estudio.queueEmptyHint"]}
        action={
          <PendingLink href="/marketplace" className={primaryButtonClass}>
            {t["estudio.queueEmptyAction"]}
          </PendingLink>
        }
      />
    );
  }
  const stateLabel = (item: QueueItem): string => {
    switch (item.state) {
      case "revision":
        return t["estudio.stateRevision"];
      case "delivered":
        return t["estudio.stateDelivered"];
      case "accepted":
        return t["estudio.stateAccepted"];
      case "pending-suggestions":
        return t["estudio.statePending"];
      default:
        return t["estudio.stateOpen"];
    }
  };
  return (
    <>
    {handoverError && (
      <p role="alert" className="aks-popover mb-3 rounded-full border border-danger/25 bg-danger-soft/80 px-4 py-2.5 text-sm font-semibold text-danger backdrop-blur dark:border-danger-bright/30 dark:bg-danger/10 dark:text-danger-bright">{handoverError}</p>
    )}
    <ul className="aks-stagger aks-stagger-in divide-y divide-ink/10 border-y aks-divider dark:divide-white/10">
      {visibleItems.map((item) => {
        const review = item.book.editorReviews.find(
          (r) => r.chapterNumber === item.chapter.number,
        );
        const handoverKey = `${item.book.contractId}-${item.chapter.number}`;
        const reviewStatus = handoverDone.has(handoverKey)
          ? "submitted"
          : review?.status;
        return (
        <li
          key={`${item.book.contractId}-${item.chapter.id}`}
          className="flex flex-col gap-3 py-3 sm:flex-row sm:flex-wrap sm:items-center"
        >
          {/* Phone: title/meta own the full width (buttons used to
              squeeze this column to "N…" with vertical meta); the
              actions move to their own tappable row below. */}
          <div className="min-w-0 w-full sm:w-auto sm:flex-1">
            <p className="line-clamp-2 break-words font-reader text-[16px] font-semibold leading-snug text-ink dark:text-white sm:line-clamp-1">
              {`${item.book.sourceNovel?.title ?? item.book.novel.title} · ${item.chapter.number}. ${item.chapter.title || L("Bab kontrak", "Contract chapter")}`}
            </p>
            <p className="aks-meta mt-0.5 flex flex-wrap gap-x-2">
              <span
                className={
                  item.state === "revision"
                    ? "font-semibold text-danger dark:text-danger-bright"
                    : "font-semibold text-ice-deep dark:text-ice-bright"
                }
              >
                {`${stateLabel(item)} `}
              </span>
              <span>
                {`${item.book.role === "translator" ? t["estudio.roleTranslator"] : t["estudio.roleEditor"]} `}
              </span>
              <span>
                {`${formatCount(item.chapter.wordCount, lang)} ${t["estudio.words"]} `}
              </span>
              {item.chapter.pendingSuggestions > 0 && (
                <span>
                  {`${item.chapter.pendingSuggestions} ${t["estudio.pendingSuggestions"]} `}
                </span>
              )}
              {item.deadlineAt && (
                <span className={item.overdue ? "font-semibold text-danger dark:text-danger-bright" : ""}>
                  {`${t["estudio.deadline"]} ${formatDate(item.deadlineAt, lang)}${item.deadlineSource === "local" ? ` (${t["estudio.deadlineLocal"]})` : ""}${item.overdue ? ` · ${t["estudio.overdue"]}` : item.dueInDays === 0 ? ` · ${L("tenggat hari ini", "due today")}` : item.dueInDays !== null && item.dueInDays > 0 ? ` · ${item.dueInDays} ${t["estudio.daysLeft"]}` : ""}`}
                </span>
              )}
              <span>
                {`${t["estudio.revisions"]} ${item.book.revisionsUsed}/${item.book.revisionsIncluded}`}
              </span>
            </p>
            {item.state === "revision" && item.milestone && (
              <p className="aks-meta mt-1.5 border-l-2 border-danger pl-3 dark:border-danger-bright" role="note">
                <strong>{`${t["estudio.rejectReason"]}: `}</strong>
                {item.milestone.rejectCategory
                  ? `[${rejectCategoryLabel(t, item.milestone.rejectCategory)}] `
                  : ""}
                {item.milestone.rejectReason || t["estudio.rejectNoReason"]}
              </p>
            )}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <button
            type="button"
            className={`${secondaryButtonClass} min-h-[44px] whitespace-normal text-center leading-tight`}
            onClick={() => onSelectBook(item.book.contractId)}
          >
            {t["estudio.queueBook"]}
          </button>
          {item.book.role === "editor" && reviewStatus !== "accepted" && (
            <button
              type="button"
              className={`${secondaryButtonClass} min-h-[44px] whitespace-normal text-center leading-tight`}
              disabled={handoverBusy === handoverKey || reviewStatus === "submitted"}
              onClick={async () => {
                setHandoverBusy(handoverKey);
                setHandoverError("");
                try {
                  await submitEditorReview(item.book.contractId, item.chapter.number);
                  setHandoverDone((prev) => new Set(prev).add(handoverKey));
                  onHandoverChanged?.();
                } catch (err) {
                  setHandoverError(marketplaceErrorMessage(t, err));
                } finally {
                  setHandoverBusy(null);
                }
              }}
            >
              {handoverBusy === handoverKey
                ? t.submitting
                : reviewStatus === "submitted"
                  ? L("Menunggu penulis", "Awaiting writer")
                  : reviewStatus === "revision"
                    ? L("Kirim ulang review", "Resubmit review")
                    : L("Selesai direview", "Mark review done")}
            </button>
          )}
          <button
            type="button"
            className={`${primaryButtonClass} col-span-2 min-h-[44px] whitespace-normal text-center leading-tight sm:col-span-1`}
            disabled={openingId === item.chapter.id}
            onClick={() => onOpen(item.book, item.chapter)}
          >
            {openingId === item.chapter.id
              ? t["estudio.opening"]
              : t["estudio.queueOpen"]}
          </button>
          </div>
          {review && (
            <p className="aks-meta w-full">
              <span className="font-semibold text-ice-deep dark:text-ice-bright">
                {reviewStatus === "accepted"
                  ? L("Review diterima penulis", "Review accepted by writer")
                  : reviewStatus === "revision"
                    ? L("Penulis meminta revisi review", "Writer requested review revision")
                    : L("Review terkirim, menunggu penulis", "Review submitted, awaiting writer")}
              </span>
              {review.revisionCount > 0
                ? ` · ${L("revisi", "revisions")} ${review.revisionCount}`
                : ""}
              {reviewStatus === "revision" && review.revisionReason
                ? ` — ${review.revisionReason}`
                : ""}
              {review.note ? ` · ${review.note}` : ""}
            </p>
          )}
        </li>
        );
      })}
    </ul>
    {items.length > 40 && (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="aks-meta font-semibold tabular-nums">
          {L(
            `Menampilkan ${visibleItems.length} dari ${items.length} bab antrean.`,
            `Showing ${visibleItems.length} of ${items.length} queued chapters.`,
          )}
        </p>
        <button
          type="button"
          className={secondaryButtonClass}
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll
            ? L("Tampilkan Lebih Sedikit", "Show Fewer")
            : L("Tampilkan Semua", "Show All")}
        </button>
      </div>
    )}
    </>
  );
}
