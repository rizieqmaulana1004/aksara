"use client";

// Antrean kerja editor/translator: table ringkas lintas kontrak.
// Klik baris langsung buka review; status, tenggat, revisi cukup
// satu baris per bab, tanpa kartu dan tombol bertumpuk.

import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { submitEditorReview } from "@/lib/roleWorkflows";
import { marketplaceErrorMessage, rejectCategoryLabel } from "./MarketplaceUi";
import type { QueueBook, QueueChapter, QueueItem } from "@/lib/editorQueue";
import { PendingLink } from "./PendingLink";
import { EmptyState, primaryButtonClass, secondaryButtonClass } from "./StudioUi";

export function EditorQueue({
  items,
  openingId,
  onOpen,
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

  const shortDate = (iso: string | null): string => {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
      day: "numeric",
      month: "short",
    }).format(date);
  };

  return (
    <>
      {handoverError && (
        <p role="alert" className="aks-popover mb-3 rounded-full border border-danger/25 bg-danger-soft/80 px-4 py-2.5 text-sm font-semibold text-danger backdrop-blur dark:border-danger-bright/30 dark:bg-danger/10 dark:text-danger-bright">
          {handoverError}
        </p>
      )}
      <div className="aks-page-in overflow-hidden rounded-2xl border aks-divider bg-white/60 backdrop-blur dark:bg-white/[0.03]">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b aks-divider text-[11px] font-bold uppercase tracking-wide text-ink/50 dark:text-white/50">
              <th scope="col" className="w-[42%] px-3 py-2.5 sm:px-4">{L("Bab", "Chapter")}</th>
              <th scope="col" className="w-[25%] px-2 py-2.5">{L("Status", "Status")}</th>
              <th scope="col" className="w-[21%] px-2 py-2.5">{L("Tenggat", "Deadline")}</th>
              <th scope="col" className="w-[12%] px-3 py-2.5 text-right sm:px-4">{L("Revisi", "Rev.")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/[0.07] dark:divide-white/[0.07]">
            {visibleItems.map((item) => {
              const review = item.book.editorReviews.find(
                (r) => r.chapterNumber === item.chapter.number,
              );
              const handoverKey = `${item.book.contractId}-${item.chapter.number}`;
              const reviewStatus = handoverDone.has(handoverKey) ? "submitted" : review?.status;
              const opening = openingId === item.chapter.id;
              const novelTitle = item.book.sourceNovel?.title ?? item.book.novel.title;
              const open = () => {
                if (!opening) onOpen(item.book, item.chapter);
              };
              return (
                <tr
                  key={`${item.book.contractId}-${item.chapter.id}`}
                  tabIndex={0}
                  aria-label={`${L("Buka review", "Open review")} ${novelTitle} ${item.chapter.number}. ${item.chapter.title}`}
                  onClick={open}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      open();
                    }
                  }}
                  className="cursor-pointer align-top transition-colors duration-200 hover:bg-ice-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ice dark:hover:bg-white/[0.05]"
                >
                  <td className="min-w-0 px-3 py-3 sm:px-4">
                    <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-ink dark:text-white sm:text-sm">
                      {item.chapter.number}. {item.chapter.title || L("Bab kontrak", "Contract chapter")}
                    </p>
                    <p className="mt-0.5 line-clamp-1 break-words text-[11px] leading-snug text-ink/55 dark:text-white/55">
                      {novelTitle}
                    </p>
                    {item.state === "revision" && item.milestone && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-danger dark:text-danger-bright" role="note">
                        {item.milestone.rejectCategory
                          ? `[${rejectCategoryLabel(t, item.milestone.rejectCategory)}] `
                          : ""}
                        {item.milestone.rejectReason || t["estudio.rejectNoReason"]}
                      </p>
                    )}
                  </td>
                  <td className="min-w-0 px-2 py-3">
                    <p
                      className={`break-words text-[12px] font-semibold leading-snug sm:text-[13px] ${
                        item.state === "revision"
                          ? "text-danger dark:text-danger-bright"
                          : "text-ice-deep dark:text-ice-bright"
                      }`}
                    >
                      {opening ? t["estudio.opening"] : stateLabel(item)}
                    </p>
                    {item.chapter.pendingSuggestions > 0 && (
                      <p className="mt-0.5 text-[11px] leading-snug text-ink/55 dark:text-white/55">
                        {item.chapter.pendingSuggestions} {t["estudio.pendingSuggestions"]}
                      </p>
                    )}
                    {item.book.role === "editor" && reviewStatus !== "accepted" && (
                      <button
                        type="button"
                        disabled={handoverBusy === handoverKey || reviewStatus === "submitted"}
                        onClick={async (event) => {
                          event.stopPropagation();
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
                        className="mt-1.5 rounded-full border border-ice/40 px-2.5 py-1 text-[11px] font-bold leading-none text-ice-deep transition hover:bg-ice-soft disabled:cursor-default disabled:opacity-60 dark:text-ice-bright dark:hover:bg-white/10"
                      >
                        {handoverBusy === handoverKey
                          ? t.submitting
                          : reviewStatus === "submitted"
                            ? L("Menunggu penulis", "Awaiting writer")
                            : reviewStatus === "revision"
                              ? L("Kirim ulang", "Resubmit")
                              : L("Selesai", "Done")}
                      </button>
                    )}
                  </td>
                  <td className="min-w-0 px-2 py-3">
                    <p className={`whitespace-nowrap text-[12px] font-semibold leading-snug sm:text-[13px] ${item.overdue ? "text-danger dark:text-danger-bright" : "text-ink dark:text-white"}`}>
                      {shortDate(item.deadlineAt)}
                    </p>
                    {item.deadlineAt && (
                      <p className={`mt-0.5 break-words text-[11px] leading-snug ${item.overdue ? "font-semibold text-danger dark:text-danger-bright" : "text-ink/55 dark:text-white/55"}`}>
                        {item.overdue
                          ? t["estudio.overdue"]
                          : item.dueInDays === 0
                            ? L("hari ini", "today")
                            : item.dueInDays !== null && item.dueInDays > 0
                              ? `${item.dueInDays} ${t["estudio.daysLeft"]}`
                              : ""}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right text-[12px] font-semibold tabular-nums text-ink dark:text-white sm:px-4 sm:text-[13px]">
                    {item.book.revisionsUsed}/{item.book.revisionsIncluded}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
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
            {showAll ? L("Tampilkan Lebih Sedikit", "Show Fewer") : L("Tampilkan Semua", "Show All")}
          </button>
        </div>
      )}
    </>
  );
}
