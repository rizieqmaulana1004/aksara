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
  | "schedule"
  | "work-analysis"
  | "performance";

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
  // Fanshub moved to Chat (2026-12-18); legacy comment links
  // redirect there via legacyFanshubChatUrl, this is only the
  // fallback landing if that redirect is skipped.
  if (viewParam === "comments") return { tab: "works", part: "schedule" };
  if (viewParam === "dashboard") return { tab: "works", part: "manage" };
  if (viewParam === "earnings") return { tab: "stats", part: "income" };
  // Profil & Portofolio removed 2026-12-18; Performa novel now lives
  // on tab Karya, so old profile links land there.
  if (partParam === "profile" || partParam === "performance")
    return { tab: "works", part: "performance" };
  if (tabParam && (TABS as string[]).includes(tabParam)) {
    return {
      tab: tabParam as WriterTab,
      part: isWriterPart(partParam) ? partParam : null,
    };
  }
  switch (sectionParam) {
    case "queue":
      return { tab: "works", part: "schedule" };
    case "workspace":
      return { tab: "works", part: "manage" };
    case "jobs":
      return { tab: "works", part: "manage" };
    case "profile":
      return { tab: "works", part: "performance" };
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
    value === "schedule" ||
    value === "work-analysis" ||
    value === "performance"
  );
}

/**
 * Legacy Fanshub deep links (section=queue, view=comments,
 * part=fanshub). Fanshub left Pesan (Rizieq, 2026-12-20), so
 * they land on the plain inbox. Returns the chat URL, or null
 * when the params are not a Fanshub link.
 */
export function legacyFanshubChatUrl(
  partParam: string | null,
  sectionParam: string | null,
  viewParam: string | null,
): string | null {
  if (
    partParam === "fanshub" ||
    sectionParam === "queue" ||
    viewParam === "comments"
  ) {
    return "/chat";
  }
  return null;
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
