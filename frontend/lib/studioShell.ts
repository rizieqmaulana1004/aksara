// One config for every role studio (UI consistency audit,
// 2026-12-16): five roles, one shell, one section taxonomy in one
// order — Antrean · Ruang Kerja · Lowongan · Profil & Portofolio ·
// Penghasilan. Role-specific features live as sub-tabs/blocks inside
// these sections, never as extra top-level sections. Legacy
// ?section= values from the old per-role taxonomies resolve onto the
// canonical section so old links/bookmarks keep landing somewhere
// sensible.

export type StudioRole =
  | "writer"
  | "editor"
  | "translator"
  | "illustrator"
  | "voice";

export type StudioSectionKey =
  | "queue"
  | "workspace"
  | "jobs"
  | "profile"
  | "earnings";

export interface StudioSectionConfig {
  key: StudioSectionKey;
  labelId: string;
  labelEn: string;
}

/** The canonical taxonomy — same keys, same order, every role. */
export const STUDIO_SECTIONS: StudioSectionConfig[] = [
  { key: "queue", labelId: "Antrean", labelEn: "Queue" },
  { key: "workspace", labelId: "Ruang Kerja", labelEn: "Workspace" },
  { key: "jobs", labelId: "Lowongan", labelEn: "Jobs" },
  {
    key: "profile",
    labelId: "Profil & Portofolio",
    labelEn: "Profile & Portfolio",
  },
  { key: "earnings", labelId: "Penghasilan", labelEn: "Earnings" },
];

/**
 * The dedicated writing editor (/studio/write/[slug]/[chapter])
 * renders full-screen outside the AppShell. Segment-exact on
 * purpose: a bare startsWith("/studio/write") also matches the
 * Writer Studio (/studio/writer), which then lost the top header,
 * nav, and page container padding entirely (Maulana, 2026-12-17).
 */
export function isWritingEditorPath(
  pathname: string | null | undefined,
): boolean {
  return pathname === "/studio/write" || !!pathname?.startsWith("/studio/write/");
}

export const STUDIO_ROLE_HREFS: Record<StudioRole, string> = {
  writer: "/studio/writer",
  editor: "/studio/editor",
  translator: "/studio/translator",
  illustrator: "/studio/illustrator",
  voice: "/studio/voice",
};

/** Old per-role ?section= values → canonical section. */
const LEGACY_SECTIONS: Record<StudioRole, Record<string, StudioSectionKey>> = {
  writer: {
    summary: "queue",
    writer: "workspace",
    dashboard: "workspace",
    comments: "queue",
  },
  editor: {
    tools: "workspace",
    panel: "workspace",
    portfolio: "profile",
  },
  translator: {
    tools: "workspace",
    panel: "workspace",
    portfolio: "profile",
  },
  illustrator: {
    portfolio: "profile",
    myjobs: "jobs",
    panel: "workspace",
  },
  voice: {
    room: "workspace",
    projects: "queue",
    post: "jobs",
    myjobs: "jobs",
    panel: "workspace",
  },
};

/**
 * Resolve a ?section= param for a role studio. Canonical keys pass
 * through, legacy keys map onto their canonical home, anything else
 * (including null) falls back to Antrean — the first section.
 */
export function resolveStudioSection(
  role: StudioRole,
  param: string | null | undefined,
): StudioSectionKey {
  if (!param) return "queue";
  if (STUDIO_SECTIONS.some((section) => section.key === param)) {
    return param as StudioSectionKey;
  }
  return LEGACY_SECTIONS[role][param] ?? "queue";
}

/**
 * The Hub (/studio) is Ringkasan murni now: old hub section links
 * (?section=writer|editor|…) redirect to that role's own studio.
 * Returns null when the hub itself should render (summary/earnings).
 */
export function hubLegacyRedirect(
  section: string | null | undefined,
  view: string | null | undefined,
): string | null {
  if (view === "comments") return "/studio/writer?section=queue&view=comments";
  if (view === "dashboard") return "/studio/writer?section=workspace";
  if (!section || section === "summary" || section === "earnings") return null;
  if (section in STUDIO_ROLE_HREFS) {
    return STUDIO_ROLE_HREFS[section as StudioRole];
  }
  return null;
}
