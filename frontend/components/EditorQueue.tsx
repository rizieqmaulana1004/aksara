"use client";

// Antrean kerja editor/translator: satu daftar lintas kontrak —
// revisi dulu, lalu lewat tenggat, deadline terdekat, saran pending
// terbanyak. Status, deadline (kontrak atau lokal), dan alasan
// penolakan terstruktur tampil di baris yang sama.

import { formatCount, useI18n } from "@/lib/i18n";
import type { QueueBook, QueueChapter, QueueItem } from "@/lib/editorQueue";
import { PendingLink } from "./PendingLink";
import { EmptyState, formatDate, primaryButtonClass, secondaryButtonClass } from "./StudioUi";

export function EditorQueue({
  items,
  openingId,
  onOpen,
  onSelectBook,
}: {
  items: QueueItem[];
  openingId: string | null;
  onOpen: (book: QueueBook, chapter: QueueChapter) => void;
  onSelectBook: (contractId: string) => void;
}) {
  const { t, lang } = useI18n();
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
    <ul className="divide-y divide-ice-deep/10 dark:divide-white/10">
      {items.slice(0, 40).map((item) => (
        <li
          key={`${item.book.contractId}-${item.chapter.id}`}
          className="flex flex-wrap items-center gap-3 py-3"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-navy dark:text-white">
              {item.book.novel.title} · {item.chapter.number}. {item.chapter.title}
            </p>
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] font-medium text-ink/65 dark:text-white/65">
              <span
                className={
                  item.state === "revision"
                    ? "font-extrabold text-red-700 dark:text-red-300"
                    : "font-bold text-ice-deep dark:text-ice-bright"
                }
              >
                {stateLabel(item)}
              </span>
              <span>
                {item.book.role === "translator"
                  ? t["estudio.roleTranslator"]
                  : t["estudio.roleEditor"]}
              </span>
              <span>
                {formatCount(item.chapter.wordCount, lang)} {t["estudio.words"]}
              </span>
              {item.chapter.pendingSuggestions > 0 && (
                <span>
                  {item.chapter.pendingSuggestions} {t["estudio.pendingSuggestions"]}
                </span>
              )}
              {item.deadlineAt && (
                <span className={item.overdue ? "font-extrabold text-red-700 dark:text-red-300" : ""}>
                  {t["estudio.deadline"]} {formatDate(item.deadlineAt, lang)}
                  {item.deadlineSource === "local" ? ` (${t["estudio.deadlineLocal"]})` : ""}
                  {item.overdue
                    ? ` · ${t["estudio.overdue"]}`
                    : item.dueInDays !== null
                      ? ` · ${item.dueInDays} ${t["estudio.daysLeft"]}`
                      : ""}
                </span>
              )}
              <span>
                {t["estudio.revisions"]} {item.book.revisionsUsed}/{item.book.revisionsIncluded}
              </span>
            </p>
            {item.state === "revision" && item.milestone && (
              <p className="mt-1 text-[13px] leading-relaxed text-ink/75 dark:text-white/75" role="note">
                <strong>{t["estudio.rejectReason"]}:</strong>{" "}
                {item.milestone.rejectCategory
                  ? `[${item.milestone.rejectCategory}] `
                  : ""}
                {item.milestone.rejectReason || t["estudio.rejectNoReason"]}
              </p>
            )}
          </div>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => onSelectBook(item.book.contractId)}
          >
            {t["estudio.queueBook"]}
          </button>
          <button
            type="button"
            className={`${primaryButtonClass} min-h-[44px]`}
            disabled={openingId === item.chapter.id}
            onClick={() => onOpen(item.book, item.chapter)}
          >
            {openingId === item.chapter.id
              ? t["estudio.opening"]
              : t["estudio.queueOpen"]}
          </button>
        </li>
      ))}
    </ul>
  );
}
