// Writer studio tabs (Maulana, 2026-12-17): Beranda | Karya |
// Statistik, replacing the five-section StudioShell taxonomy for
// the writer only. Legacy ?section= links map onto the new tabs so
// old bookmarks still land somewhere sensible.

export type WriterTab = "home" | "works" | "stats";

export type WriterPart =
  | "readers"
  | "reader-analysis"
  | "manage"
  | "income"
  | "analysis"
  | "queue"
  | "comments"
  | "workspace"
  | "jobs"
  | "profile";

export interface WriterLocation {
  tab: WriterTab;
  part: WriterPart | null;
}

const TABS: WriterTab[] = ["home", "works", "stats"];

/** Resolve tab/part from URL params, incl. legacy section/view. */
export function resolveWriterLocation(
  tabParam: string | null,
  partParam: string | null,
  sectionParam: string | null,
  viewParam: string | null,
): WriterLocation {
  if (viewParam === "comments") return { tab: "works", part: "comments" };
  if (viewParam === "dashboard") return { tab: "works", part: "workspace" };
  if (viewParam === "earnings") return { tab: "stats", part: "income" };
  if (tabParam && (TABS as string[]).includes(tabParam)) {
    return {
      tab: tabParam as WriterTab,
      part: isWriterPart(partParam) ? partParam : null,
    };
  }
  switch (sectionParam) {
    case "queue":
      return { tab: "works", part: "queue" };
    case "workspace":
      return { tab: "works", part: "workspace" };
    case "jobs":
      return { tab: "works", part: "jobs" };
    case "profile":
      return { tab: "stats", part: "profile" };
    case "earnings":
      return { tab: "stats", part: "income" };
    default:
      return { tab: "home", part: null };
  }
}

function isWriterPart(value: string | null): value is WriterPart {
  return (
    value === "readers" ||
    value === "reader-analysis" ||
    value === "manage" ||
    value === "income" ||
    value === "analysis" ||
    value === "queue" ||
    value === "comments" ||
    value === "workspace" ||
    value === "jobs" ||
    value === "profile"
  );
}

export function writerLocationUrl(loc: WriterLocation): string {
  const params = new URLSearchParams({ tab: loc.tab });
  if (loc.part) params.set("part", loc.part);
  return `/studio/writer?${params.toString()}`;
}

/** Kelola Karya table: 10 rows per page (Maulana, 2026-12-17). */
export const WORKS_PAGE_SIZE = 10;

export function pageCount(total: number, pageSize = WORKS_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, total: number, pageSize = WORKS_PAGE_SIZE): number {
  return Math.min(Math.max(1, page), pageCount(total, pageSize));
}

export function pageSlice<T>(rows: readonly T[], page: number, pageSize = WORKS_PAGE_SIZE): T[] {
  const current = clampPage(page, rows.length, pageSize);
  return rows.slice((current - 1) * pageSize, current * pageSize);
}

/**
 * Page-number window for << < 1 2 3 4 > >>: up to `size` numbers,
 * centered on the current page, clamped to [1, totalPages].
 */
export function paginationWindow(
  current: number,
  totalPages: number,
  size = 4,
): number[] {
  if (totalPages <= size) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  let start = current - Math.floor(size / 2);
  start = Math.max(1, Math.min(start, totalPages - size + 1));
  return Array.from({ length: size }, (_, i) => start + i);
}

/** Word count for the 200-word synopsis limit (whitespace split). */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

export const SYNOPSIS_MAX_WORDS = 200;
export const TITLE_MAX_WORDS = 15;
