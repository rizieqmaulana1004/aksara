"use client";

// App shell (Maulana, 2026-12-13): slim top bar + overlay sidebar.
//   Top bar (sticky) contains ONLY: logo button (toggles the sidebar),
//   platform name, search icon, notification bell, profile avatar.
//   Search itself lives in the SearchCard panel (magnifier / Ctrl+K).
//   Sidebar contains navigation only and is an OVERLAY drawer at every
//   breakpoint: it slides in on top of the page with a dimmed/blurred
//   backdrop and never shifts or resizes the main content. Logo toggle,
//   backdrop click, Esc, and nav clicks close it. Default closed.
//   Coins/check-in, theme, language, account settings live in the
//   profile dropdown. Flat ice blue / graphite, no gradients.

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { roleLabel } from "@/components/AdminUi";
import { Logo, LogoMark, LogoWordmark } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SearchCard } from "@/components/SearchCard";
import { NotificationBell } from "@/components/NotificationBell";
import { LegalLinks } from "@/components/LegalPage";
import { PendingLink } from "@/components/PendingLink";
import { isAdminRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCount, useI18n } from "@/lib/i18n";
import { checkInToast } from "@/lib/checkInToast";
import type { Language } from "@/lib/mock";

// Overlay drawer state; fresh key so the old always-open desktop
// sidebar preference does not auto-open the overlay on first visit.
const SIDEBAR_KEY = "novelovia-sidebar-overlay";

/* ---------- flat stroke icons (20px, currentColor) ---------- */

function NavIcon({ path, className = "h-5 w-5" }: { path: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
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
  coins: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M15 9.2c-.6-.8-1.7-1.2-3-1.2-1.7 0-3 .9-3 2s1.2 1.8 3 2 3 .9 3 2-1.3 2-3 2c-1.3 0-2.4-.4-3-1.2" />
    </>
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
  checkIn: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18M9 16l2 2 4-4" />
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

/* ---------- nav model ---------- */

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  /** Indented sub-links (role studios under Studio). */
  children?: { href: string; label: string }[];
}

function useNavItems(): NavItem[] {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  // Staff console (Batch D): admin/super_admin accounts get the
  // console surface only — the ordinary reader/writer sidebar
  // (Beranda, Library, Marketplace, Studio, …) is hidden so staff
  // work stays in /admin. Account settings/logout remain in the
  // profile dropdown.
  if (isAdminRole(user?.role)) {
    return [
      {
        href: "/admin",
        label: t.navAdmin,
        icon: ICONS.admin,
        active: pathname.startsWith("/admin"),
        children: [
          { href: "/admin/operations?section=overview", label: t.admOverview },
          { href: "/admin?section=moderation", label: t["admx.navModeration"] },
          { href: "/admin?section=packages", label: t["admx.navPackages"] },
          { href: "/admin?section=rates", label: t["admx.navRates"] },
          { href: "/admin?section=payment", label: t["admx.navPayment"] },
          ...(user?.role === "super_admin"
            ? [
                { href: "/admin?section=finance", label: t["admx.navFinance"] },
                { href: "/admin?section=coin-orders", label: t["admx.navOrders"] },
                { href: "/admin/users", label: t.adminUsersCardTitle },
              ]
            : []),
        ],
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
    // Coins hub: balance, packages, events, streak, invites.
    {
      href: user ? "/coins" : "/login?next=%2Fcoins",
      label: t.navCoins,
      icon: ICONS.coins,
      active: pathname.startsWith("/coins"),
    },
    // Creator Studio: logged-in goes to the /studio hub (never the
    // editor or create-novel form), logged-out to login first.
    // Role studios hang under it as sub-links so editor/translator/
    // illustrator/voice are reachable without the Marketplace.
    {
      href: user ? "/studio" : "/login?next=%2Fstudio",
      label: t.navStudio,
      icon: ICONS.studio,
      active: pathname.startsWith("/studio"),
      children: user
        ? [
            { href: "/studio/editor", label: t.studioOpenEditor },
            { href: "/studio/translator", label: t.studioOpenTranslator },
            { href: "/studio/illustrator", label: t.studioOpenIllustrator },
            { href: "/studio/voice", label: t.studioOpenVoice },
          ]
        : undefined,
    },
    // Sidebar: Beranda, Populer, Baru Diperbarui, Library,
    // Marketplace, Kontrak, Koin, Studio (+ role studios). Panduan,
    // Admin, theme and language live in the profile dropdown.
  ];
}

const navLinkClass = (active: boolean) =>
  active
    ? "bg-ice-soft font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
    : "font-semibold text-ink/75 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright";

/* ---------- sidebar: navigation only ---------- */

function SidebarNav({
  onNavigate,
  animate = false,
}: {
  onNavigate?: () => void;
  animate?: boolean;
}) {
  const { t } = useI18n();
  const navItems = useNavItems();
  const pathname = usePathname();
  // Role studios stay folded away (Maulana, 2026-12-15: the sidebar
  // got crowded) — the chevron beside Studio expands them, and
  // they auto-open while inside the Studio area.
  const inStudio =
    pathname.startsWith("/studio") || pathname.startsWith("/admin");
  const [studioOpen, setStudioOpen] = useState(inStudio);
  useEffect(() => {
    if (inStudio) setStudioOpen(true);
  }, [inStudio]);
  return (
    <nav aria-label={t.navLabel} className="flex flex-col gap-1 px-3 py-4 [@media(max-height:600px)]:gap-0.5 [@media(max-height:600px)]:py-2">
      {navItems.map((item, i) => (
        <div key={item.href} className="flex flex-col gap-1">
          <div className="flex items-stretch gap-1">
            <PendingLink
              href={item.href}
              onClick={onNavigate}
              aria-current={item.active ? "page" : undefined}
              style={animate ? { animationDelay: `${60 + i * 35}ms` } : undefined}
              className={`flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-[15px] transition duration-200 hover:translate-x-0.5 active:scale-[0.99] [@media(max-height:600px)]:min-h-[40px] ${animate ? "aks-nav-item" : ""} ${navLinkClass(item.active)}`}
            >
              <NavIcon path={item.icon} />
              <span className="min-w-0 flex-1 break-words">{item.label}</span>
            </PendingLink>
            {item.children && item.children.length > 0 && (
              <button
                type="button"
                onClick={() => setStudioOpen((open) => !open)}
                aria-expanded={studioOpen}
                aria-label={studioOpen ? t.navStudioCollapse : t.navStudioExpand}
                title={studioOpen ? t.navStudioCollapse : t.navStudioExpand}
                className="grid w-11 shrink-0 place-items-center rounded-lg text-ink/60 transition hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`h-4 w-4 transition-transform duration-200 ${studioOpen ? "rotate-180" : ""}`}
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            )}
          </div>
          {studioOpen &&
            item.children?.map((child) => (
            <PendingLink
              key={child.href}
              href={child.href}
              onClick={onNavigate}
              aria-current={pathname === child.href ? "page" : undefined}
              className={`flex min-h-[44px] items-center rounded-lg py-1 pl-11 pr-3 text-sm transition duration-200 hover:translate-x-0.5 [@media(max-height:600px)]:min-h-[40px] ${navLinkClass(pathname === child.href)}`}
            >
              <span className="min-w-0 flex-1 break-words">{child.label}</span>
            </PendingLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

/* ---------- dropdown shell (notifications / profile) ---------- */

function DropdownPanel({
  label,
  children,
  className = "w-[320px]",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="menu"
      aria-label={label}
      className={`aks-dropdown aks-menu-panel absolute right-0 top-[calc(100%+8px)] z-50 max-w-[calc(100vw-32px)] rounded-[10px] bg-white p-2 shadow-card ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15 ${className}`}
    >
      {children}
    </div>
  );
}

/* Muted gold coin mark: small only, the balance text itself stays
   navy/ice so gold never becomes a surface color. */
function CoinMark() {
  return (
    <span
      aria-hidden="true"
      className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-coin-soft text-[8px] font-extrabold leading-none text-coin ring-1 ring-coin/45 dark:bg-coin/15 dark:text-coin-bright dark:ring-coin-bright/40"
    >
      ◉
    </span>
  );
}

const menuItemClass =
  "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-[15px] font-semibold text-ink/85 transition duration-200 hover:translate-x-0.5 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright";

/* ---------- slim footer inside main ---------- */

function SlimFooter() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const year = new Date().getFullYear();
  const columns: { title: string; links: { href: string; label: string }[] }[] = [
    {
      title: lang === "id" ? "Jelajahi" : "Explore",
      links: [
        { href: "/", label: t.navHome },
        { href: "/#popular", label: t.navPopular },
        { href: "/#updated", label: t.navUpdated },
        { href: user ? "/library" : "/login?next=%2Flibrary", label: t.navLibrary },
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
        { href: "/marketplace", label: t.navMarketplace },
        { href: "/contracts", label: t.navContracts },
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
          href: lang === "id" ? "/panduan#simbol" : "/panduan#symbol",
          label: lang === "id" ? "Simbol editor" : "Editor symbols",
        },
      ],
    },
  ];
  return (
    <footer className="mt-20 border-t border-ice-deep/15 dark:border-white/10">
      <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[1.7fr_1fr_1fr_1fr]">
          {/* Brand: overflow visible + shrink-0 so the mark/wordmark
              can never be clipped by the grid cell. */}
          <div className="col-span-2 min-w-0 overflow-visible md:col-span-1">
            <Logo markClassName="h-8 w-8" wordmarkClassName="text-[22px]" />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink/65 dark:text-white/65">
              {t.footerTagline}
            </p>
          </div>
          {columns.map((column) => (
            <nav
              key={column.title}
              aria-label={column.title}
              className="min-w-0"
            >
              <h2 className="text-xs font-extrabold uppercase tracking-[0.16em] text-ice-deep dark:text-ice-bright">
                {column.title}
              </h2>
              <ul className="mt-2">
                {column.links.map((link) => (
                  <li key={`${link.href}-${link.label}`}>
                    <PendingLink
                      href={link.href}
                      className="inline-flex min-h-[36px] items-center pr-2 text-sm font-semibold text-ink/75 transition hover:text-ice-deep dark:text-white/75 dark:hover:text-ice-bright"
                    >
                      {link.label}
                    </PendingLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ice-deep/10 pt-5 text-[13px] font-medium text-ink/55 dark:border-white/10 dark:text-white/55">
          <p>{`© ${year} Novelovia. ${t.footerRights}`}</p>
          <LegalLinks className="ml-auto" />
        </div>
      </div>
    </footer>
  );
}

/* ---------- shell: top bar + hideable sidebar ---------- */

type OpenMenu = "profile" | "settings" | null;

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { user, loading, balance, balanceSplit, logout, checkIn, checkedInToday } =
    useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const logoRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const profileRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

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
      if (pathname?.startsWith("/studio/write")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenMenu(null);
        setSearchOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pathname]);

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
      const root =
        openMenu === "settings" ? settingsRef.current : profileRef.current;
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

  async function onCheckIn() {
    setCheckingIn(true);
    setCheckInMsg(null);
    try {
      const result = await checkIn();
      setCheckInMsg(
        checkInToast(
          result.granted,
          { done: t.checkInDone, already: t.checkInAlready, coins: t.coins },
          (n) => formatCount(n, lang),
        ),
      );
    } catch {
      setCheckInMsg(t.checkInError);
    } finally {
      setCheckingIn(false);
    }
  }

  // Pengaturan section (theme + language + Panduan) — lives in the
  // profile dropdown; logged-out visitors get the same section from
  // a gear button so the controls stay reachable. Never in sidebar.
  const renderSettings = () => (
    <div className="mt-2 border-t border-ice-deep/10 pt-2 dark:border-white/10">
      <p className="px-3 pb-1 pt-1 text-xs font-extrabold uppercase tracking-[0.14em] text-ink/50 dark:text-white/50">
        {t.wrSettings}
      </p>
      <div className="flex min-h-[44px] items-center justify-between px-3">
        <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
          {lang === "id" ? "Tema" : "Theme"}
        </span>
        <ThemeToggle />
      </div>
      <div className="flex min-h-[44px] items-center justify-between gap-3 px-3">
        <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
          {t.languageLabel}
        </span>
        <div
          role="group"
          aria-label={t.languageLabel}
          className="flex rounded-lg bg-ice-soft p-1 text-xs font-extrabold ring-1 ring-ice-deep/20 dark:bg-white/10 dark:ring-white/20"
        >
          {(["id", "en"] as Language[]).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
              className={`inline-flex min-h-[36px] items-center justify-center rounded-md px-4 uppercase transition ${
                lang === code
                  ? "bg-ice-calm text-white dark:bg-ice-calmDark"
                  : "text-ink/70 hover:text-ice-deep dark:text-white/70 dark:hover:text-white"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>
      {user && (
        <Link
          href="/pengaturan"
          onClick={() => setOpenMenu(null)}
          className={menuItemClass}
        >
          <NavIcon path={ICONS.settings} />
          {lang === "id" ? "Pengaturan Akun" : "Account Settings"}
        </Link>
      )}
      <Link
        href="/panduan"
        onClick={() => setOpenMenu(null)}
        className={menuItemClass}
      >
        <NavIcon path={ICONS.guide} />
        {t.navGuide}
      </Link>
    </div>
  );

  const iconBtn = "aks-icon-btn";

  // Dedicated writing editor: full-screen page outside the normal
  // shell (no top bar / sidebar / footer). Hooks above run regardless.
  if (pathname?.startsWith("/studio/write")) {
    return <>{children}</>;
  }

  return (
    <div>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[80] focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-lg focus:bg-ice-calm focus:px-5 focus:font-bold focus:text-white"
      >
        {lang === "id" ? "Lewati ke konten" : "Skip to content"}
      </a>
      <div className="flex min-h-screen min-w-0 flex-col">
        {/* Top bar: logo toggle + name, search, notifications, profile */}
        <header className="sticky top-0 z-40 border-b border-ice-deep/15 bg-white dark:border-white/10 dark:bg-graphite">
          <div className="flex h-14 min-w-0 items-center gap-2 px-3 sm:px-4">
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
            <Link
              href="/"
              aria-label="Novelovia"
              className="hidden min-h-[44px] shrink-0 items-center min-[420px]:inline-flex"
            >
              <LogoWordmark className="text-[18px] min-[420px]:text-[22px]" />
            </Link>

            <div className="flex-1" />

            {/* Search: magnifier icon only; opens the search card
                (history / most searched / recommendations). */}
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

            {/* Session still resolving: reserve the space instead of
                flashing logged-out buttons then swapping (flicker). */}
            {loading && (
              <span aria-hidden="true" className="aks-skeleton h-11 w-24 shrink-0" />
            )}

            {/* Coin balance: always visible in the header when signed in */}
            {!loading && user && (
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "profile" ? null : "profile")}
                aria-label={`${t.yourBalance}: ${balance === null || balance === undefined ? "…" : formatCount(balance, lang)} ${t.coins}`}
                title={`${t.yourBalance}: ${balance === null || balance === undefined ? "…" : formatCount(balance, lang)} ${t.coins}`}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-ice/15 px-3 text-sm font-extrabold text-ice-deep ring-1 ring-ice/40 transition hover:bg-ice/25 active:scale-[0.98] dark:text-ice-bright"
              >
                <CoinMark />
                {balance === null || balance === undefined ? (
                  // No cached balance yet (first login): honest
                  // skeleton, never a "– koin" dash.
                  <span aria-hidden="true" className="aks-skeleton h-4 w-8" />
                ) : (
                  <span key={balance} className="aks-coin-pop">
                    {formatCount(balance, lang)}
                  </span>
                )}
                <span className="hidden font-bold sm:inline">{t.coins}</span>
              </button>
            )}

            {/* Notifications */}
            <NotificationBell icon={<NavIcon path={ICONS.bell} />} />

            {/* Profile / auth */}
            {!loading && !user && (
              <div ref={settingsRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu(openMenu === "settings" ? null : "settings")
                  }
                  aria-label={t.wrSettings}
                  aria-haspopup="menu"
                  aria-expanded={openMenu === "settings"}
                  className={iconBtn}
                >
                  <NavIcon path={ICONS.settings} />
                </button>
                {openMenu === "settings" && (
                  <DropdownPanel label={t.wrSettings}>
                    {renderSettings()}
                  </DropdownPanel>
                )}
              </div>
            )}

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
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-ice-soft text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/20 transition hover:bg-ice/25 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/30 dark:hover:bg-ice/25"
                >
                  {user.displayName.trim().charAt(0).toUpperCase() || "A"}
                </button>
                {openMenu === "profile" && (
                  <DropdownPanel label={t.profileLabel}>
                    {/* Identity */}
                    <div className="flex items-center gap-3 px-3 py-2">
                      <span
                        aria-hidden="true"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ice-soft text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/20 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/30"
                      >
                        {user.displayName.trim().charAt(0).toUpperCase() || "A"}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink dark:text-white">
                          {user.displayName}
                        </span>
                        <span className="block text-xs font-semibold text-ink/60 dark:text-white/60">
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

                    {/* Coins + check-in (ordinary surface: hidden for staff) */}
                    {!isAdminRole(user.role) && (
                    <div className="mt-1 border-t border-ice-deep/10 px-1 pt-2 dark:border-white/10">
                      <div
                        className="flex min-h-[44px] items-center justify-between rounded-lg bg-ice/15 px-3 ring-1 ring-ice/40"
                        aria-label={`${t.yourBalance}: ${balance === null || balance === undefined ? "…" : formatCount(balance, lang)} ${t.coins}`}
                      >
                        <span className="text-sm font-semibold text-ink/75 dark:text-white/75">
                          {t.yourBalance}
                        </span>
                        <span
                          key={balance ?? "none"}
                          className="aks-coin-pop text-sm font-extrabold text-ice-deep dark:text-ice-bright"
                        >
<span className="inline-flex items-center gap-1.5"><CoinMark /> {balance === null || balance === undefined ? <span aria-hidden="true" className="aks-skeleton h-4 w-10" /> : <>{`${formatCount(balance, lang)} ${t.coins}}`}</>}</span>
                        </span>
                      </div>
                      {balanceSplit && (
                        <p className="px-1 pt-1.5 text-xs font-semibold text-ink/60 dark:text-white/60">
                          {`${t["cn.balancePaid"]}: ${formatCount(balanceSplit.paid, lang)} · ${t["cn.balanceFree"]}: ${formatCount(balanceSplit.free, lang)}`}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={onCheckIn}
                        disabled={checkingIn || checkedInToday}
                        className="aks-btn-primary mt-2 w-full"
                      >
                        <NavIcon path={ICONS.checkIn} className="h-[18px] w-[18px]" />
                        {checkingIn ? t.submitting : checkedInToday ? t.checkInAlready : t.checkIn}
                      </button>
                      {checkInMsg && (
                        <p
                          role="status"
                          className="aks-fade-in mt-2 rounded-lg bg-ice-soft px-3 py-2 text-center text-[13px] font-semibold text-ice-deep dark:bg-graphite dark:text-ice-bright"
                        >
                          {checkInMsg}
                        </p>
                      )}
                    </div>
                    )}

                    {renderSettings()}

                    {/* Links + logout */}
                    <div className="mt-2 border-t border-ice-deep/10 pt-2 dark:border-white/10">
                      <Link
                        href={`/users/${encodeURIComponent(user.id)}`}
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.user} />
                        {t.hubMyProfile}
                      </Link>
                      {!isAdminRole(user.role) && (
                      <Link
                        href="/studio"
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.studio} />
                        {t.navStudio}
                      </Link>
                      )}
                      {!isAdminRole(user.role) && (
                      <Link
                        href="/contracts"
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.contracts} />
                        {t.navContracts}
                      </Link>
                      )}
                      {!isAdminRole(user.role) && (
                      <Link
                        href="/marketplace"
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.marketplace} />
                        {t.navMarketplace}
                      </Link>
                      )}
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

        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 outline-none sm:px-6 lg:px-8">
          <div key={pathname} className="aks-page-in">
            {children}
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
          className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-navy-deeper/55 dark:bg-black/65"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.navLabel}
          inert={!drawerOpen}
          data-open={drawerOpen}
          className="aks-drawer-panel absolute inset-y-0 left-0 flex h-dvh w-[280px] max-w-[85vw] flex-col overflow-hidden border-r border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex shrink-0 items-center justify-between px-3 pt-3 [@media(max-height:600px)]:pt-2">
            <Logo />
            <button
              ref={closeRef}
              type="button"
              onClick={() => closeDrawer()}
              aria-label={t.menuClose}
              className="aks-icon-btn duration-200 hover:rotate-90"
            >
              <NavIcon path={ICONS.close} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SidebarNav animate={drawerOpen} onNavigate={() => closeDrawer(false)} />
          </div>
        </div>
      </div>

      <SearchCard open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
