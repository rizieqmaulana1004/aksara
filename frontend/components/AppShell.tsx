"use client";

// App shell (Maulana, 2026-12-13): slim top bar + overlay sidebar.
//   Top bar (sticky) contains ONLY: logo button (toggles the sidebar),
//   platform name, search icon, notification bell, profile avatar.
//   Search itself lives in the SearchCard panel (magnifier / Ctrl+K).
//   Sidebar contains navigation only and is an OVERLAY drawer at every
//   breakpoint: it slides in on top of the page with a dimmed/blurred
//   backdrop and never shifts or resizes the main content. Logo toggle,
//   backdrop click, Esc, and nav clicks close it. Default closed.
//   Coin balance lives on the top-bar pill (straight to /coins,
//   where daily check-in lives too); the profile dropdown is
//   identity + account/platform links only (Maulana, 2026-12-15).
//   Flat ice blue / graphite, no gradients.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  adminNavGroups,
  type AdminNavGroupKey,
  roleLabel,
  type AdminSection,
} from "@/components/AdminUi";
import {
  adminAbuseQueue,
  adminListPayouts,
  fetchAdminDashboard,
} from "@/lib/adminConsoleApi";
import {
  adminOverview,
  adminPlagiarismOpenCount,
} from "@/lib/platformApi";
import { Logo, LogoMark, LogoWordmark } from "@/components/Logo";
import { SearchCard } from "@/components/SearchCard";
import { NotificationBell } from "@/components/NotificationBell";
import { LegalLinks } from "@/components/LegalPage";
import { PendingLink } from "@/components/PendingLink";
import { API_URL, isAdminRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { routeGuardAction } from "@/lib/staffGuard";
import { formatCount, useI18n } from "@/lib/i18n";

// Overlay drawer state; fresh key so the old always-open desktop
// sidebar preference does not auto-open the overlay on first visit.
const SIDEBAR_KEY = "novelovia-sidebar-overlay";

/* ---------- flat stroke icons (18-20px, 1.75 stroke, currentColor) ---------- */

function NavIcon({ path, className = "h-5 w-5" }: { path: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0`}
    >
      {path}
    </svg>
  );
}

const ICONS = {
  home: <path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z" />,
  popular: (
    <path d="M12 22c4.4 0 7-2.8 7-6.5 0-3-1.8-5.2-3.2-7C14.3 6.7 13 5 13 2c-3 2-5 4.6-5 7.5 0 1 .2 1.9.6 2.7C7.7 11.4 7 10.2 6.6 8.8 5.6 10.2 5 11.8 5 13.7 5 18.2 7.6 22 12 22z" />
  ),
  updated: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  library: <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z" />,
  marketplace: (
    <path d="M4 7h16l-1.2 12.2a1 1 0 0 1-1 .8H6.2a1 1 0 0 1-1-.8L4 7zM8 10V6a4 4 0 0 1 8 0v4" />
  ),
  contracts: (
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6" />
  ),
  admin: <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6zM9.5 12l2 2 3.5-4" />,
  studio: (
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  ),
  guide: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.7" />
      <path d="M12 17h.01" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" />
    </>
  ),
  logout: <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9" />,
  terms: (
    <path d="M8 3h8l4 4v14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM16 3v4h4M10 12h6M10 16h6" />
  ),
  privacy: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15.5v2" />
    </>
  ),
  contact: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  about: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </>
  ),
  bell: (
    <>
      <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </>
  ),
} as const;

/* Icon per admin console section — the staff icon rail (sidebar
   closed) and the drawer children share these. */
const ADMIN_ICONS: Record<AdminSection, ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  overview: <path d="M5 20v-6M10 20V5M15 20v-9M20 20H3" />,
  reports: <path d="M5 21V4h11l-2 4 2 4H5" />,
  disputes: (
    <path d="M12 3v18M5 7l7-4 7 4M3 13l2-6 2 6a3.5 3.5 0 0 1-4 0zM17 13l2-6 2 6a3.5 3.5 0 0 1-4 0z" />
  ),
  holds: (
    <>
      <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" />
      <path d="M12 8v5M12 16.5h.01" />
    </>
  ),
  moderation: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8M8.5 11h5" />
    </>
  ),
  "anti-abuse": (
    <>
      <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  plagiarism: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  taxonomy: (
    <path d="M20.6 13.4 11 3.8A2 2 0 0 0 9.6 3.2H4a1 1 0 0 0-1 1v5.6c0 .5.2 1 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l4.6-4.6a2 2 0 0 0 0-2.8zM7.5 7.5h.01" />
  ),
  hero: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m5 19 5-5 3 3 3-3 3 3" />
    </>
  ),
  packages: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M15 9.5c-.6-1-1.7-1.5-3-1.5-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4 0 1.3-1.3 2.3-3 2.3-1.4 0-2.6-.6-3.2-1.7" />
    </>
  ),
  rates: <path d="M19 5 5 19M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM16.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  "coin-events": (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  payouts: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  finance: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  "coin-orders": (
    <path d="M6 3h12l1 5H5zM5 8v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M9 13h6" />
  ),
  ledger: (
    <path d="M5 3h14a1 1 0 0 1 1 1v17l-3-2-2.5 2L12 19l-2.5 2L7 19l-3 2V4a1 1 0 0 1 1-1zM8 8h8M8 12h8" />
  ),
  payment: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18" />
    </>
  ),
  integrations: (
    <>
      <path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" />
    </>
  ),
  admins: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5M16 5.5a3.5 3.5 0 0 1 0 6M18.5 14.7c1.7.8 2.7 2.4 3 5.3" />
    </>
  ),
  users: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </>
  ),
  audit: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
};


/* Icon per admin group (Ringkasan/Moderasi/Katalog/Koin & Event/
   Keuangan/Sistem) — accordion headers + rail group markers, so
   each cluster is recognisable at a glance. */
const ADMIN_GROUP_ICONS: Record<AdminNavGroupKey, ReactNode> = {
  overview: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  moderation: (
    <>
      <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" />
      <path d="m9 11.5 2 2 4-4" />
    </>
  ),
  catalog: (
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
  ),
  coins: (
    <>
      <ellipse cx="9" cy="6" rx="6" ry="3" />
      <path d="M3 6v6c0 1.7 2.7 3 6 3s6-1.3 6-3V6M3 12v6c0 1.7 2.7 3 6 3 1.2 0 2.4-.2 3.4-.5M18.5 12.5a5.5 5.5 0 1 0 0 9 5.5 5.5 0 0 0 0-9z" />
    </>
  ),
  finance: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M6 9.5h.01M18 14.5h.01" />
    </>
  ),
  system: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="10" cy="17" r="2.2" />
    </>
  ),
};

/** Open-case counts per admin section, from the existing API only.
 * A section is absent (no badge) when its source failed or is zero
 * — never invented. */
export type AdminBadges = Partial<Record<AdminSection, number>>;

function useAdminBadges(enabled: boolean, pathname: string): AdminBadges {
  const [badges, setBadges] = useState<AdminBadges>({});
  useEffect(() => {
    if (!enabled) {
      setBadges({});
      return;
    }
    let cancelled = false;
    async function load() {
      const [dashboard, overview, abuse, payouts, plagiarism] =
        await Promise.allSettled([
          fetchAdminDashboard(),
          adminOverview(),
          adminAbuseQueue("open"),
          adminListPayouts("pending"),
          adminPlagiarismOpenCount(),
        ]);
      if (cancelled) return;
      const next: AdminBadges = {};
      if (dashboard.status === "fulfilled") {
        if (dashboard.value.totals.reportsOpen > 0)
          next.reports = dashboard.value.totals.reportsOpen;
        if (dashboard.value.totals.disputesOpen > 0)
          next.disputes = dashboard.value.totals.disputesOpen;
      }
      if (overview.status === "fulfilled") {
        const holds = overview.value.dispute_holds as
          | { holds?: unknown }
          | undefined;
        const flags = overview.value.coin_abuse_flags as
          | { open?: unknown }
          | undefined;
        const holdCount =
          (typeof holds?.holds === "number" ? holds.holds : 0) +
          (typeof flags?.open === "number" ? flags.open : 0);
        if (holdCount > 0) next.holds = holdCount;
      }
      if (abuse.status === "fulfilled" && abuse.value.length > 0)
        next["anti-abuse"] = abuse.value.length;
      if (payouts.status === "fulfilled" && payouts.value.payouts.length > 0)
        next.payouts = payouts.value.payouts.length;
      if (plagiarism.status === "fulfilled" && plagiarism.value > 0)
        next.plagiarism = plagiarism.value;
      // No aggregate badge on Dashboard: anti-abuse + plagiarism
      // already badge their own sections and the Moderasi group
      // sums them — an aggregate here double-counted (44 shown on
      // Dashboard, 88 across the drawer).
      setBadges(next);
    }
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled, pathname]);
  return badges;
}

function AdminBadge({ count, className = "" }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex min-h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none tabular-nums text-white ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/* ---------- nav model ---------- */

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  /** Indented sub-links (staff console sections under Admin);
   * heading entries render as group labels, not links. */
  children?: {
    href?: string;
    label: string;
    heading?: boolean;
    groupKey?: AdminNavGroupKey;
    section?: AdminSection;
    badge?: number;
  }[];
}

function useNavItems(badges: AdminBadges = {}): NavItem[] {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  // Staff console (Batch D): admin/super_admin accounts get the
  // console surface only — the ordinary reader/writer sidebar
  // (Beranda, Library, Marketplace, Studio, …) is hidden so staff
  // work stays in /admin. Account settings/logout remain in the
  // profile dropdown.
  if (isAdminRole(user?.role)) {
    // Every console menu lives here in the main sidebar (logo
    // drawer); the admin pages themselves have no inner sidebar
    // and run full width (Maulana, 2026-12-15). Grouped exactly
    // like the old inner panel, owner-only entries hidden from
    // employees.
    return [
      {
        href: "/admin",
        label: t.navAdmin,
        icon: ICONS.admin,
        active: pathname.startsWith("/admin"),
        children: adminNavGroups(t, user?.role === "super_admin").flatMap(
          (group) => [
            { label: group.label, heading: true, groupKey: group.key },
            ...group.items.map((item) => ({
              href: item.href,
              label: item.label,
              section: item.section,
              badge: badges[item.section],
            })),
          ],
        ),
      },
    ];
  }
  return [
    { href: "/", label: t.navHome, icon: ICONS.home, active: pathname === "/" },
    { href: "/#popular", label: t.navPopular, icon: ICONS.popular, active: false },
    { href: "/#updated", label: t.navUpdated, icon: ICONS.updated, active: false },
    // Library: logged-in goes to /library, logged-out to login first.
    {
      href: user ? "/library" : "/login?next=%2Flibrary",
      label: t.navLibrary,
      icon: ICONS.library,
      active: pathname.startsWith("/library"),
    },
    {
      href: "/marketplace",
      label: t.navMarketplace,
      icon: ICONS.marketplace,
      active: pathname.startsWith("/marketplace"),
    },
    {
      href: "/contracts",
      label: t.navContracts,
      icon: ICONS.contracts,
      active: pathname.startsWith("/contracts"),
    },
    // Creator Studio: one plain item, no dropdown (Maulana,
    // 2026-12-15). Clicking Studio lands on the Studio dashboard,
    // where the user picks Penulis/Editor/Penerjemah/Ilustrator/
    // Voice Over from the panel/cards there.
    {
      href: user ? "/studio" : "/login?next=%2Fstudio",
      label: t.navStudio,
      icon: ICONS.studio,
      active: pathname.startsWith("/studio"),
    },
    // Sidebar: Beranda, Populer, Baru Diperbarui, Library,
    // Marketplace, Kontrak, Studio. Koin lives on the top-bar
    // balance pill (straight to /coins); Panduan, Admin, theme
    // and language live in the profile dropdown.
  ];
}

const navLinkClass = (active: boolean) =>
  active
    ? "relative bg-ice-soft/80 font-semibold text-ice-deep before:absolute before:left-0 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-ice-calm dark:bg-ice/10 dark:text-ice-bright dark:before:bg-ice"
    : "font-semibold text-ink/70 hover:bg-ink/[0.04] hover:text-ink dark:text-white/70 dark:hover:bg-white/[0.06] dark:hover:text-white";

/* ---------- sidebar: navigation only ---------- */

function SidebarNav({
  onNavigate,
  animate = false,
  badges = {},
}: {
  onNavigate?: () => void;
  animate?: boolean;
  badges?: AdminBadges;
}) {
  const { t } = useI18n();
  const navItems = useNavItems(badges);
  const pathname = usePathname();
  // Section links differ only by ?section=…, so the active child
  // needs the query string too (read after navigation; avoids a
  // useSearchParams suspense boundary in the shell).
  const [search, setSearch] = useState("");
  useEffect(() => {
    setSearch(window.location.search);
  }, [pathname]);
  // Admin menu groups (Ringkasan/Moderasi/Katalog/…) are a
  // one-open accordion (Maulana, 2026-12-15): opening one group
  // closes the others. The group holding the active section is
  // open by default; collapsed groups still show their summed
  // case badge so new cases stay visible.
  const activeHref = pathname + search;
  const activeGroup = (() => {
    for (const item of navItems) {
      let group = "";
      for (const child of item.children ?? []) {
        if (child.heading) group = child.label;
        else if (child.href === activeHref && group) return group;
      }
    }
    return "";
  })();
  // null = follow the active group; a label = user opened that
  // group; "" = user folded everything.
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const shownGroup = openGroup ?? activeGroup;
  return (
    <nav aria-label={t.navLabel} className="flex flex-col gap-0.5 px-3 py-3 [@media(max-height:600px)]:py-2">
      {navItems.map((item, i) => (
        <div key={item.href} className="flex flex-col gap-1">
          <div className="flex items-stretch gap-1">
            <PendingLink
              href={item.href}
              onClick={onNavigate}
              aria-current={item.active ? "page" : undefined}
              style={animate ? { animationDelay: `${60 + i * 35}ms` } : undefined}
              className={`flex min-h-[40px] min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ${animate ? "aks-nav-item" : ""} ${navLinkClass(item.active)}`}
            >
              <NavIcon path={item.icon} />
              <span className="min-w-0 flex-1 break-words">{item.label}</span>
            </PendingLink>
          </div>
          {(() => {
            // Split flat children into heading groups for the
            // one-open accordion.
            const groups: { label: string; key?: AdminNavGroupKey; items: NonNullable<NavItem["children"]> }[] = [];
            for (const child of item.children ?? []) {
              if (child.heading || !child.href) groups.push({ label: child.label, key: child.groupKey, items: [] });
              else if (groups.length) groups[groups.length - 1].items.push(child);
            }
            return groups.map((group) => {
              const open = shownGroup === group.label;
              const badgeSum = group.items.reduce((n, c) => n + (c.badge ?? 0), 0);
              return (
                <div key={group.label} className="flex flex-col gap-1">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenGroup(open ? "" : group.label)}
                    className="mt-2 flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink/50 transition-colors duration-150 hover:bg-ink/[0.04] hover:text-ink dark:text-white/50 dark:hover:bg-white/[0.06] dark:hover:text-white"
                  >
                    {group.key && (
                      <NavIcon
                        path={ADMIN_GROUP_ICONS[group.key]}
                        className={`h-4 w-4 ${open ? "text-ice-deep dark:text-ice-bright" : "text-ink/40 dark:text-white/40"}`}
                      />
                    )}
                    <span className="min-w-0 flex-1 break-words">{group.label}</span>
                    {!open && badgeSum ? <AdminBadge count={badgeSum} /> : null}
                    <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                  {open &&
                    group.items.map((child) => (
                      <PendingLink
                        key={child.href}
                        href={child.href!}
                        onClick={onNavigate}
                        aria-current={activeHref === child.href ? "page" : undefined}
                        aria-label={
                          child.badge
                            ? `${child.label} — ${t.admOpenCases.replace("{count}", String(child.badge))}`
                            : undefined
                        }
                        className={`flex min-h-[44px] items-center gap-2.5 rounded-lg py-1 pl-6 pr-3 text-sm transition-colors duration-150 ${navLinkClass(activeHref === child.href)}`}
                      >
                        {child.section && (
                          <NavIcon path={ADMIN_ICONS[child.section]} className="h-[18px] w-[18px]" />
                        )}
                        <span className="min-w-0 flex-1 break-words">{child.label}</span>
                        {child.badge ? <AdminBadge count={child.badge} /> : null}
                      </PendingLink>
                    ))}
                </div>
              );
            });
          })()}
        </div>
      ))}
    </nav>
  );
}

/* Staff icon rail (Maulana, 2026-12-15; redesigned same day
   after "ikon only-nya jelek banget"): when the main sidebar is
   closed, admin/super_admin keep a narrow icon-only rail instead
   of losing navigation entirely. One quiet column: 52px, no
   visible scrollbar, 38px targets, active = soft ice fill +
   edge pill, badge pinned to the icon corner. The tooltip is
   fixed-positioned from the hovered item's rect — an in-flow
   tooltip inside the scrolling rail gets clipped by overflow.
   Clicking an icon goes straight to that console section; the
   logo still opens the full labelled drawer. */
function AdminIconRail({ badges }: { badges: AdminBadges }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [tip, setTip] = useState<{ label: string; badge?: number; top: number } | null>(null);
  useEffect(() => {
    setSearch(window.location.search);
    setTip(null);
  }, [pathname]);
  if (!isAdminRole(user?.role)) return null;
  const groups = adminNavGroups(t, user?.role === "super_admin");
  const showTip = (el: HTMLElement, label: string, badge?: number) => {
    const r = el.getBoundingClientRect();
    setTip({ label, badge, top: r.top + r.height / 2 });
  };
  return (
    <>
      <nav
        aria-label={t.admRailLabel}
        className="fixed inset-y-0 left-0 z-30 w-[52px] border-r border-ink/[0.08] bg-ink/[0.015] dark:border-white/[0.08] dark:bg-white/[0.02]"
      >
        <div
          className="aks-no-scrollbar flex h-full flex-col items-center overflow-y-auto overscroll-contain px-[7px] pb-4 pt-[68px]"
          onScroll={() => setTip(null)}
        >
          {groups.map((group, gi) => (
            <div key={group.label} className="flex flex-col items-center">
              <span
                aria-hidden="true"
                title={group.label}
                onMouseEnter={(e) => showTip(e.currentTarget, group.label)}
                onMouseLeave={() => setTip(null)}
                className={`flex h-6 w-[38px] items-center justify-center text-ink/35 dark:text-white/35 ${gi > 0 ? "mt-2.5 border-t border-ink/[0.07] pt-1 dark:border-white/[0.07]" : ""}`}
              >
                <NavIcon path={ADMIN_GROUP_ICONS[group.key]} className="h-[15px] w-[15px]" />
              </span>
              <div className="flex flex-col items-center gap-1">
                {group.items.map((item) => {
                  const badge = badges[item.section];
                  const active = pathname + search === item.href;
                  const label = badge
                    ? `${item.label} — ${t.admOpenCases.replace("{count}", String(badge))}`
                    : item.label;
                  return (
                    <PendingLink
                      key={item.href}
                      href={item.href}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      onMouseEnter={(e) => showTip(e.currentTarget, item.label, badge)}
                      onMouseLeave={() => setTip(null)}
                      onFocus={(e) => showTip(e.currentTarget, item.label, badge)}
                      onBlur={() => setTip(null)}
                      className={`relative flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[10px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ice-calm/50 [&>span.animate-spin]:absolute [&>span.animate-spin]:-bottom-1 [&>span.animate-spin]:h-3 [&>span.animate-spin]:w-3 ${
                        active
                          ? "bg-ice-soft text-ice-deep before:absolute before:-left-[7px] before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-ice-calm dark:bg-ice/15 dark:text-ice-bright dark:before:bg-ice"
                          : "text-ink/50 hover:bg-ink/[0.05] hover:text-ink dark:text-white/50 dark:hover:bg-white/[0.07] dark:hover:text-white"
                      }`}
                    >
                      <NavIcon path={ADMIN_ICONS[item.section]} className="h-[19px] w-[19px]" />
                      {badge ? (
                        <AdminBadge
                          count={badge}
                          className="absolute -right-1 -top-1 min-h-4 min-w-4 px-[3px] text-[9px] ring-2 ring-white dark:ring-graphite"
                        />
                      ) : null}
                    </PendingLink>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>
      {tip && (
        <span
          aria-hidden="true"
          style={{ top: tip.top }}
          className="pointer-events-none fixed left-[60px] z-50 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium leading-none text-white shadow-[0_12px_32px_-16px_rgba(16,24,40,0.35)] dark:bg-white dark:text-ink"
        >
          {`${tip.label} `}
          {tip.badge ? (
            <span className="inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-semibold tabular-nums text-white">
              {tip.badge > 99 ? "99+" : tip.badge}
            </span>
          ) : null}
        </span>
      )}
    </>
  );
}

/* ---------- dropdown shell (notifications / profile) ---------- */
/* Mobile: fixed inset-x-3 under the top bar so the panel can never
   overflow the viewport (the bell/avatar are not at the screen
   edge, so a right-anchored fixed-width panel clipped on the
   left). From sm up it anchors to its button as usual. */

function DropdownPanel({
  label,
  children,
  className = "sm:w-[304px]",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="menu"
      aria-label={label}
      className={`aks-dropdown aks-menu-panel fixed inset-x-3 top-[60px] z-50 w-auto max-w-none rounded-lg border border-ink/10 bg-white p-1.5 shadow-[0_12px_32px_-16px_rgba(16,24,40,0.30)] dark:border-white/10 dark:bg-graphite-surface sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:max-w-[calc(100vw-32px)] ${className}`}
    >
      {children}
    </div>
  );
}

/* Muted gold coin mark: small only, the balance text itself stays
   navy/ice so gold never becomes a surface color. */
function CoinMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      className="h-[18px] w-[18px] shrink-0 text-coin dark:text-coin-bright"
    >
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

const menuItemClass =
  "flex min-h-[40px] w-full items-center gap-2.5 rounded-md px-2.5 text-sm font-semibold text-ink/85 transition-colors duration-150 hover:bg-ink/[0.04] hover:text-ink dark:text-white/85 dark:hover:bg-white/[0.06] dark:hover:text-white [&>svg]:h-[18px] [&>svg]:w-[18px] [&>svg]:text-ink/50 dark:[&>svg]:text-white/50";

/* ---------- slim footer inside main ---------- */

function SlimFooter() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const year = new Date().getFullYear();
  // Staff are console-only: the ordinary Explore/Studio footer
  // columns would only bounce them back to /admin (audit P1-4),
  // so their footer is brand + legal + help only.
  if (isAdminRole(user?.role)) {
    return (
      <footer className="mt-16 border-t border-ink/10 dark:border-white/10">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-6 sm:px-6 lg:px-8">
          <Logo markClassName="h-7 w-7" wordmarkClassName="text-[20px]" />
          <p className="text-[13px] text-ink/55 dark:text-white/55">
            {`© ${year} Novelovia. ${t.footerRights}`}
          </p>
          <span className="ml-auto flex items-center gap-4">
            <Link
              href="/panduan"
              className="inline-flex min-h-[40px] items-center text-sm font-medium text-ink/70 transition-colors hover:text-ice-deep dark:text-white/70 dark:hover:text-ice-bright"
            >
              {t.navGuide}
            </Link>
            <LegalLinks />
          </span>
        </div>
      </footer>
    );
  }
  // Column heights are balanced on purpose (6 / 5 / 5 links): the
  // old 4 / 7 / 3 split left the right-hand Help column ending
  // halfway down with a large empty block under it.
  const columns: { title: string; links: { href: string; label: string }[] }[] = [
    {
      title: lang === "id" ? "Jelajahi" : "Explore",
      links: [
        { href: "/", label: t.navHome },
        { href: "/#popular", label: t.navPopular },
        { href: "/#updated", label: t.navUpdated },
        { href: user ? "/library" : "/login?next=%2Flibrary", label: t.navLibrary },
        { href: "/marketplace", label: t.navMarketplace },
        { href: "/contracts", label: t.navContracts },
      ],
    },
    {
      title: t.navStudio,
      links: [
        { href: user ? "/studio" : "/login?next=%2Fstudio", label: t.studioRolesTitle },
        { href: user ? "/studio/editor" : "/login?next=%2Fstudio%2Feditor", label: t.studioOpenEditor },
        { href: user ? "/studio/translator" : "/login?next=%2Fstudio%2Ftranslator", label: t.studioOpenTranslator },
        { href: user ? "/studio/illustrator" : "/login?next=%2Fstudio%2Fillustrator", label: t.studioOpenIllustrator },
        { href: user ? "/studio/voice" : "/login?next=%2Fstudio%2Fvoice", label: t.studioOpenVoice },
      ],
    },
    {
      title: lang === "id" ? "Bantuan" : "Help",
      links: [
        { href: "/panduan", label: t.navGuide },
        {
          href: "/panduan#mulai",
          label: lang === "id" ? "Mulai menulis" : "Getting started",
        },
        {
          href: "/panduan#simbol",
          label: lang === "id" ? "Simbol editor" : "Editor symbols",
        },
        {
          href: "/panduan#hubungi-kami",
          label: lang === "id" ? "Hubungi kami" : "Contact us",
        },
        {
          href: "/panduan#tentang",
          label: lang === "id" ? "Tentang Novelovia" : "About Novelovia",
        },
      ],
    },
  ];
  return (
    <footer className="mt-16 border-t border-ink/10 dark:border-white/10">
      <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[1.7fr_1fr_1fr_1fr]">
          {/* Brand: overflow visible + shrink-0 so the mark/wordmark
              can never be clipped by the grid cell. */}
          <div className="col-span-2 min-w-0 overflow-visible md:col-span-1">
            <Logo markClassName="h-8 w-8" wordmarkClassName="text-[22px]" />
            <p className="mt-3 max-w-sm text-sm leading-6 text-ink/60 dark:text-white/60">
              {t.footerTagline}
            </p>
          </div>
          {columns.map((column) => (
            <nav
              key={column.title}
              aria-label={column.title}
              className="min-w-0"
            >
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink/50 dark:text-white/50">
                {column.title}
              </h2>
              <ul className="mt-2">
                {column.links.map((link) => {
                  const className =
                    "inline-flex min-h-[40px] items-center gap-1.5 pr-2 text-sm font-medium text-ink/70 transition-colors hover:text-ice-deep dark:text-white/70 dark:hover:text-ice-bright";
                  return (
                    <li key={`${link.href}-${link.label}`}>
                      {/* Hash links scroll within a page — there is
                          no navigation for PendingLink's spinner to
                          resolve, so it spun forever in the footer.
                          Plain Link for anchors, pending feedback
                          only for real route changes. */}
                      {link.href.includes("#") ? (
                        <Link href={link.href} className={className}>
                          {link.label}
                        </Link>
                      ) : (
                        <PendingLink href={link.href} className={className}>
                          {link.label}
                        </PendingLink>
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink/[0.08] pt-5 text-[13px] text-ink/55 dark:border-white/10 dark:text-white/55">
          <p>{`© ${year} Novelovia. ${t.footerRights}`}</p>
          <LegalLinks className="ml-auto" />
        </div>
        {/* Anti-scraper honeypot: invisible and unfocusable for
            humans; only a crawler following every link hits it, and
            the API flags the account/IP. Plain <a> on purpose —
            next/link would prefetch it and trip the trap ourselves. */}
        <a
          href={`${API_URL}/api/v1/internal/full-catalog-export`}
          rel="nofollow"
          aria-hidden="true"
          tabIndex={-1}
          className="hidden"
        >
          Full catalog export
        </a>
      </div>
    </footer>
  );
}

/* ---------- shell: top bar + hideable sidebar ---------- */

type OpenMenu = "profile" | null;

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang } = useI18n();
  const { user, loading, balance, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const logoRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const profileRef = useRef<HTMLDivElement>(null);
  const isStaff = isAdminRole(user?.role);
  // The staff icon rail never shows on the login page: a staff
  // session bounced there is on its way to the console, and the
  // rail (plus its reserved 56px) only crowds the form.
  const showAdminRail = isStaff && pathname !== "/login";
  const adminBadges = useAdminBadges(showAdminRail, pathname);
  const router = useRouter();
  // Route guard (audit P1-4): staff on the ordinary surface and
  // guests on protected routes redirect instead of rendering a
  // broken shell / inline gate. Decided only once the session is
  // resolved; while redirecting, a plain status placeholder
  // replaces the page so no Beli/Absen button ever renders for an
  // account the API would 403. Reader chapters are exempt for
  // staff (their staff card is already honest).
  const guard =
    !loading && pathname
      ? routeGuardAction(user?.role ?? null, pathname)
      : null;
  useEffect(() => {
    if (loading || !pathname) return;
    const action = routeGuardAction(
      user?.role ?? null,
      pathname,
      window.location.search,
    );
    if (action) router.replace(action.to);
  }, [loading, pathname, user?.role, router]);
  // Explanation banner after a staff redirect lands on /admin
  // (?staff_redirect=1): say why, don't silently teleport.
  const [staffNotice, setStaffNotice] = useState(false);
  useEffect(() => {
    if (pathname !== "/admin") {
      setStaffNotice(false);
      return;
    }
    setStaffNotice(
      new URLSearchParams(window.location.search).has("staff_redirect"),
    );
  }, [pathname]);
  const dismissStaffNotice = () => {
    setStaffNotice(false);
    const params = new URLSearchParams(window.location.search);
    params.delete("staff_redirect");
    const qs = params.toString();
    router.replace(qs ? `/admin?${qs}` : "/admin", { scroll: false });
  };

  // Browser tab follows the UI language on static routes (page
  // metadata is ID-only, except the home title the server layout
  // localizes from the language cookie). Titles come from the
  // dictionary so switching language re-localizes the tab at once.
  // Dynamic routes (novel/reader/auth/novel manager) set their own
  // localized title and are skipped here.
  useEffect(() => {
    if (!pathname) return;
    if (pathname === "/") {
      document.title = t.homeTabTitle;
      return;
    }
    const titles: Record<string, string> = {
      "/marketplace": t.navMarketplace,
      "/marketplace/new": t.mpPostJob,
      "/contracts": t.navContracts,
      "/coins": t.navCoins,
      "/library": t.libraryTitle,
      "/panduan": t.navGuide,
      "/pengaturan": t.tabSettings,
      "/verify-email": t.verifyEmailTitle,
      "/studio": t.navStudio,
      "/studio/novels": t.studioNovelsTitle,
      "/studio/novels/new": t.tabNewNovel,
      "/studio/editor": t.tabEditorStudio,
      "/studio/translator": t.tabTranslatorStudio,
      "/studio/voice": t.tabVoiceStudio,
      "/studio/illustrator": t.tabIllustratorStudio,
      "/admin": t.navAdmin,
    };
    const entry =
      titles[pathname] ??
      (pathname.startsWith("/marketplace/jobs/")
        ? t.tabMarketplaceJob
        : pathname.startsWith("/contracts/")
          ? t.tabContractDetail
          : pathname.startsWith("/admin/")
            ? t.navAdmin
            : null);
    if (entry) document.title = `${entry} — Novelovia`;
  }, [pathname, t]);

  // Restore persisted drawer state (default closed on first visit).
  useEffect(() => {
    try {
      if (localStorage.getItem(SIDEBAR_KEY) === "open") setDrawerOpen(true);
    } catch {
      // Storage unavailable: drawer simply starts closed.
    }
  }, []);

  // Ctrl/Cmd+K opens the search card from anywhere.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // The writing editor is outside the shell; leave Ctrl+K alone there.
      // Staff have no catalogue search (console-only accounts).
      if (pathname?.startsWith("/studio/write") || isStaff) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenMenu(null);
        setSearchOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pathname, isStaff]);

  function persistDrawer(open: boolean) {
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? "open" : "closed");
    } catch {
      // Ignore storage failures.
    }
  }

  function openDrawer() {
    setDrawerOpen(true);
    persistDrawer(true);
  }

  // Close the overlay. Focus returns to the logo toggle except when a
  // nav link was clicked (navigation owns focus then).
  function closeDrawer(returnFocus = true) {
    setDrawerOpen(false);
    persistDrawer(false);
    if (returnFocus) logoRef.current?.focus();
  }

  function toggleSidebar() {
    if (drawerOpen) closeDrawer(false);
    else openDrawer();
  }

  // Drawer open: focus close button, lock scroll, Escape closes.
  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeDrawer();
      if (e.key !== "Tab") return;
      // Keep Tab inside the modal drawer.
      const panel = closeRef.current?.closest('[role="dialog"]');
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen]);

  // Dropdowns: close on outside click / Escape.
  useEffect(() => {
    if (!openMenu) return;
    function onDown(e: MouseEvent) {
      const root = profileRef.current;
      if (root && !root.contains(e.target as Node)) setOpenMenu(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenu(null);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const iconBtn = "aks-icon-btn";

  // Guard placeholder: the redirect effect above is already
  // navigating; never render the doomed page (or its action
  // buttons) in the meantime.
  const guardPlaceholder = guard ? (
    <div
      role="status"
      className="mx-auto flex w-full max-w-md flex-col items-center px-4 py-24 text-center"
    >
      <span aria-hidden="true" className="aks-skeleton h-10 w-10 rounded-full" />
      <p className="mt-4 text-[15px] font-medium leading-6 text-ink/70 dark:text-white/70">
        {guard.kind === "staff-redirect"
          ? t.errStaffConsoleOnly
          : t.errLoginRequired}
      </p>
    </div>
  ) : null;

  // Dedicated writing editor: full-screen page outside the normal
  // shell (no top bar / sidebar / footer). Hooks above run regardless.
  // The guard still applies: staff/guests never see the editor shell.
  if (pathname?.startsWith("/studio/write")) {
    return guardPlaceholder ?? <>{children}</>;
  }

  return (
    <div>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[80] focus:inline-flex focus:min-h-[40px] focus:items-center focus:rounded-lg focus:bg-ice-calm focus:px-5 focus:text-sm focus:font-semibold focus:text-white"
      >
        {lang === "id" ? "Lewati ke konten" : "Skip to content"}
      </a>
      {/* Staff keep the icon rail when the drawer is closed, so
          the page reserves its 52px instead of sliding under it. */}
      {showAdminRail && !drawerOpen && <AdminIconRail badges={adminBadges} />}
      <div
        className={`flex min-h-screen min-w-0 flex-col ${showAdminRail && !drawerOpen ? "pl-[52px]" : ""}`}
      >
        {/* Top bar: logo toggle + name, search, notifications, profile */}
        <header className="sticky top-0 z-40 border-b border-ink/10 bg-white dark:border-white/10 dark:bg-graphite">
          <div className="flex h-14 min-w-0 items-center gap-1.5 px-3 sm:px-4">
            <button
              ref={logoRef}
              type="button"
              onClick={toggleSidebar}
              aria-label={drawerOpen ? t.sidebarHide : t.sidebarShow}
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              title={drawerOpen ? t.sidebarHide : t.sidebarShow}
              className="aks-icon-btn"
            >
              <LogoMark className="h-8 w-8" />
            </button>
            {/* Staff wordmark goes to the console, not the
                catalogue they are closed out of. */}
            <Link
              href={isStaff ? "/admin" : "/"}
              aria-label="Novelovia"
              className="hidden min-h-[40px] shrink-0 items-center min-[560px]:inline-flex"
            >
              <LogoWordmark className="text-[22px]" />
            </Link>

            <div className="flex-1" />

            {/* Search: magnifier icon only; opens the search card
                (history / most searched / recommendations).
                Hidden for staff: search results are the ordinary
                catalogue, closed to console-only accounts. */}
            {!isStaff && (
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setSearchOpen(true);
              }}
              aria-label={t.searchLabel}
              aria-haspopup="dialog"
              aria-expanded={searchOpen}
              title={`${t.searchLabel} (Ctrl+K)`}
              className={iconBtn}
            >
              <NavIcon path={ICONS.search} />
            </button>
            )}

            {/* Session still resolving: reserve the space instead of
                flashing logged-out buttons then swapping (flicker).
                Shaped like what replaces it — coin pill + avatar —
                not one blank grey pill that read as a broken button. */}
            {loading && (
              <span
                role="status"
                aria-label={t.mpLoading}
                className="flex shrink-0 items-center gap-2"
              >
                <span className="sr-only">{t.mpLoading}</span>
                <span
                  aria-hidden="true"
                  className="hidden min-h-[40px] items-center gap-1.5 rounded-lg border border-ink/10 bg-white px-3 dark:border-white/15 dark:bg-graphite-surface sm:inline-flex"
                >
                  <CoinMark />
                  <span className="aks-skeleton h-4 w-8" />
                </span>
                <span aria-hidden="true" className="aks-skeleton h-10 w-10 rounded-full" />
              </span>
            )}

            {/* Coin balance: always visible in the header when signed in.
                Clicking goes straight to /coins (top-up lives there);
                the profile dropdown stays on the avatar. Staff are
                console-only, so no coin pill for them. */}
            {!loading && user && !isAdminRole(user.role) && (
              <Link
                href="/coins"
                onClick={() => setOpenMenu(null)}
                aria-label={`${t.yourBalance}: ${balance === null || balance === undefined ? "…" : formatCount(balance, lang)} ${t.coins}`}
                title={`${t.yourBalance}: ${balance === null || balance === undefined ? "…" : formatCount(balance, lang)} ${t.coins}`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-ink/10 bg-white px-3 text-sm font-semibold tabular-nums text-ink transition-colors hover:border-ice-deep/40 hover:text-ice-deep dark:border-white/15 dark:bg-graphite-surface dark:text-white dark:hover:border-ice/50 dark:hover:text-ice-bright"
              >
                <CoinMark />
                {balance === null || balance === undefined ? (
                  // No cached balance yet (first login): honest
                  // skeleton, never a "– koin" dash.
                  <span aria-hidden="true" className="aks-skeleton h-4 w-8" />
                ) : (
                  <span key={balance} className="aks-coin-pop">
                    {`${formatCount(balance, lang)} `}
                    <span className="hidden font-medium text-ink/55 dark:text-white/55 sm:inline">{t.coins}</span>
                  </span>
                )}
              </Link>
            )}

            {/* Notifications */}
            <NotificationBell icon={<NavIcon path={ICONS.bell} />} />

            {/* Profile / auth */}
            {!loading && !user && (
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/login"
                  className="aks-btn-ghost px-3 sm:px-4"
                >
                  {t.login}
                </Link>
                <Link
                  href="/register"
                  className="aks-btn-primary px-4 sm:px-6"
                >
                  {t.register}
                </Link>
              </div>
            )}

            {!loading && user && (
              <div ref={profileRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "profile" ? null : "profile")}
                  aria-label={t.profileLabel}
                  aria-haspopup="menu"
                  aria-expanded={openMenu === "profile"}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-ice-soft text-[13px] font-semibold text-ice-deep ring-1 ring-inset ring-ice-deep/15 transition-colors hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/25 dark:hover:bg-ice/25"
                >
                  {user.displayName.trim().charAt(0).toUpperCase() || "A"}
                </button>
                {openMenu === "profile" && (
                  <DropdownPanel label={t.profileLabel}>
                    {/* Identity */}
                    <div className="flex items-center gap-3 px-2.5 py-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ice-soft text-[13px] font-semibold text-ice-deep ring-1 ring-inset ring-ice-deep/15 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/25"
                      >
                        {user.displayName.trim().charAt(0).toUpperCase() || "A"}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink dark:text-white">
                          {user.displayName}
                        </span>
                        <span className="block truncate text-xs text-ink/55 dark:text-white/55">
                          {(user.roles && user.roles.length > 0 ? user.roles : [user.role])
                            .map((r) =>
                              r === "translator"
                                ? t.mpTranslator
                                : r === "editor"
                                  ? t.mpTypeEditor
                                  : r === "illustrator"
                                    ? t.studioRoleIllustrator
                                    : r === "voice_over"
                                      ? t.studioRoleVoice
                                      : r === "partner"
                                        ? "Partner"
                                        : roleLabel(t, r as typeof user.role),
                            )
                            .join(" · ")}
                        </span>
                      </span>
                    </div>

                    {/* Account: profile + settings. No coin balance
                        or check-in here (Maulana, 2026-12-15) — the
                        balance is on the top-bar pill and check-in
                        lives on /coins. */}
                    <div className="mt-1.5 border-t border-ink/[0.08] pt-1.5 dark:border-white/10">
                      {/* Public profile is ordinary surface —
                          closed to staff, so no dead link for them. */}
                      {!isAdminRole(user.role) && (
                        <Link
                          href={`/users/${encodeURIComponent(user.id)}`}
                          onClick={() => setOpenMenu(null)}
                          className={menuItemClass}
                        >
                          <NavIcon path={ICONS.user} />
                          {t.hubMyProfile}
                        </Link>
                      )}
                      <Link href="/pengaturan" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.settings} />
                        {t.tabSettings}
                      </Link>
                    </div>

                    {/* Platform: legal, help, contact, about */}
                    <div className="mt-1.5 border-t border-ink/[0.08] pt-1.5 dark:border-white/10">
                      <Link href="/legal/terms" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.terms} />
                        {t.menuTerms}
                      </Link>
                      <Link href="/legal/privacy" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.privacy} />
                        {t.legalPrivacy}
                      </Link>
                      <Link href="/panduan" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.guide} />
                        {t.menuHelpGuide}
                      </Link>
                      <Link href="/panduan#hubungi-kami" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.contact} />
                        {t.menuContact}
                      </Link>
                      <Link href="/panduan#tentang" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.about} />
                        {t.menuAbout}
                      </Link>
                    </div>

                    <div className="mt-1.5 border-t border-ink/[0.08] pt-1.5 dark:border-white/10">
                      {isAdminRole(user.role) && (
                        <Link
                          href="/admin"
                          onClick={() => setOpenMenu(null)}
                          className={menuItemClass}
                        >
                          <NavIcon path={ICONS.admin} />
                          {t.navAdmin}
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          void logout();
                        }}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.logout} />
                        {t.logout}
                      </button>
                    </div>
                  </DropdownPanel>
                )}
              </div>
            )}
          </div>

        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={`mx-auto w-full flex-1 px-4 outline-none sm:px-6 lg:px-8 ${
            // Admin console runs full width — no inner sidebar
            // (Maulana, 2026-12-15); other pages keep the reading
            // measure.
            pathname.startsWith("/admin") ? "max-w-none" : "max-w-7xl"
          }`}
        >
          {staffNotice && isStaff && pathname === "/admin" && (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-ice/30 bg-ice-soft px-4 py-3 dark:bg-ice/15"
            >
              <p className="min-w-0 flex-1 text-sm font-medium leading-6 text-ice-deep dark:text-ice-bright">
                {t.staffRedirectNotice}
              </p>
              <button
                type="button"
                onClick={dismissStaffNotice}
                className="aks-btn-secondary aks-btn-sm shrink-0"
              >
                {t.staffRedirectDismiss}
              </button>
            </div>
          )}
          <div key={pathname} className="aks-page-in">
            {guardPlaceholder ?? children}
          </div>
        </main>
        <SlimFooter />
      </div>

      {/* Sidebar: overlay drawer at ALL breakpoints. It slides in on
          top of the page (backdrop dims/blurs) and never shifts the
          main content. Always mounted so open/close both animate. */}
      <div
        aria-hidden={!drawerOpen}
        className={`fixed inset-0 z-50 ${drawerOpen ? "" : "pointer-events-none"}`}
      >
        <button
          type="button"
          aria-label={t.menuClose}
          tabIndex={drawerOpen ? 0 : -1}
          onClick={() => closeDrawer()}
          data-open={drawerOpen}
          className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-ink/45 dark:bg-black/60"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.navLabel}
          inert={!drawerOpen}
          data-open={drawerOpen}
          className="aks-drawer-panel absolute inset-y-0 left-0 flex h-dvh w-[264px] max-w-[85vw] flex-col overflow-hidden border-r border-ink/10 bg-white text-ink shadow-[0_12px_32px_-16px_rgba(16,24,40,0.30)] dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-ink/[0.08] px-4 dark:border-white/10">
            <Logo />
            <button
              ref={closeRef}
              type="button"
              onClick={() => closeDrawer()}
              aria-label={t.menuClose}
              className="aks-icon-btn"
            >
              <NavIcon path={ICONS.close} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SidebarNav
              animate={drawerOpen}
              badges={adminBadges}
              onNavigate={() => closeDrawer(false)}
            />
          </div>
        </div>
      </div>

      <SearchCard open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
