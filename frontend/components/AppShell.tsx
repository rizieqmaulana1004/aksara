"use client";

// App shell (Maulana, 2026-12-13): slim top bar + hideable sidebar.
//   Top bar (sticky) contains ONLY: logo button (toggles the sidebar),
//   platform name, search, notification bell, profile avatar.
//   Sidebar contains navigation only. Desktop: shown/hidden via the logo
//   toggle with a width transition, persisted in localStorage. Mobile:
//   overlay drawer toggled from the same logo button.
//   Coins/check-in, theme, language, account settings live in the
//   profile dropdown. Flat ice blue / graphite, no gradients.
//   Maulana tweaks (2026-12-13): clicking outside the sidebar closes it
//   (desktop too); search is compact and grouped with bell + avatar on
//   the right; top-bar left keeps logo toggle + platform name only.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { roleLabel } from "@/components/AdminUi";
import { NovelCover } from "@/components/NovelCover";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isAdminRole, searchNovels } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { genreLabel, useI18n } from "@/lib/i18n";
import type { Language, Novel } from "@/lib/mock";

const SIDEBAR_KEY = "novelovia-sidebar";
const LEGACY_SIDEBAR_KEY = "aksara-sidebar"; // pre-rebrand fallback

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
  admin: <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6zM9.5 12l2 2 3.5-4" />,
  studio: (
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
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
}

function useNavItems(): NavItem[] {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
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
    // Creator Studio: logged-in goes to /studio, logged-out to login first.
    {
      href: user ? "/studio" : "/login?next=%2Fstudio",
      label: t.navStudio,
      icon: ICONS.studio,
      active: pathname.startsWith("/studio"),
    },
    // Admin panel entry — only for admin/super_admin (API enforces too).
    ...(isAdminRole(user?.role)
      ? [
          {
            href: "/admin",
            label: t.navAdmin,
            icon: ICONS.admin,
            active: pathname.startsWith("/admin"),
          },
        ]
      : []),
  ];
}

const navLinkClass = (active: boolean) =>
  active
    ? "bg-ice-soft font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
    : "font-semibold text-ink/75 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright";

/* ---------- sidebar: navigation only ---------- */

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const navItems = useNavItems();
  return (
    <nav aria-label={t.navLabel} className="flex flex-col gap-1 px-3 py-4">
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={item.active ? "page" : undefined}
          className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] transition ${navLinkClass(item.active)}`}
        >
          <NavIcon path={item.icon} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/* ---------- search (top bar) ---------- */

function SearchBox({ autoFocus = false, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Novel[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);

  // Debounced search against the backend `q` filter (mock fallback in api.ts).
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      setActive(-1);
      return;
    }
    setLoading(true);
    const seq = ++seqRef.current;
    const timer = setTimeout(() => {
      searchNovels(q)
        .then((novels) => {
          if (seqRef.current !== seq) return;
          setResults(novels);
          setActive(novels.length > 0 ? 0 : -1);
        })
        .catch(() => {
          if (seqRef.current === seq) setResults([]);
        })
        .finally(() => {
          if (seqRef.current === seq) setLoading(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function go(novel: Novel) {
    setOpen(false);
    setQuery("");
    onDone?.();
    router.push(`/novel/${novel.slug}`);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && results.length > 0) {
      e.preventDefault();
      go(results[Math.max(active, 0)]);
    }
  }

  const showPanel = open && query.trim().length > 0;

  return (
    <div ref={rootRef} className="relative w-full">
      <label className="sr-only" htmlFor={autoFocus ? "aks-search-mobile" : "aks-search"}>
        {t.searchLabel}
      </label>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/50 dark:text-white/50">
        <NavIcon path={ICONS.search} className="h-[18px] w-[18px]" />
      </span>
      <input
        ref={inputRef}
        id={autoFocus ? "aks-search-mobile" : "aks-search"}
        type="search"
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={t.searchPlaceholder}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="aks-search-results"
        aria-activedescendant={active >= 0 ? `aks-search-opt-${active}` : undefined}
        autoComplete="off"
        className="min-h-[44px] w-full rounded-full bg-ice-soft/70 py-2 pl-10 pr-4 text-base text-ink ring-1 ring-ice-deep/15 outline-none transition placeholder:text-ink/45 focus:bg-white focus:ring-2 focus:ring-ice dark:bg-white/10 dark:text-white dark:ring-white/15 dark:placeholder:text-white/45 dark:focus:bg-graphite-surface"
      />
      {showPanel && (
        <div
          id="aks-search-results"
          role="listbox"
          aria-label={t.searchLabel}
          className="absolute inset-x-0 top-[calc(100%+8px)] z-50 max-h-[70vh] overflow-y-auto rounded-2xl bg-white p-2 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15"
        >
          {loading && results.length === 0 ? (
            <p className="px-3 py-3 text-sm font-semibold text-ink/60 dark:text-white/60">
              {t.searchHint}
            </p>
          ) : results.length === 0 ? (
            <p className="px-3 py-3 text-sm font-semibold text-ink/60 dark:text-white/60">
              {t.searchEmpty}
            </p>
          ) : (
            results.map((novel, i) => (
              <button
                key={novel.id}
                id={`aks-search-opt-${i}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(novel)}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition ${
                  i === active ? "bg-ice-soft dark:bg-ice/15" : ""
                }`}
              >
                <NovelCover
                  title={novel.title}
                  coverUrl={novel.coverUrl}
                  coverTone={novel.coverTone}
                  bare
                  className="aspect-[3/4] w-10 shrink-0"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink dark:text-white">
                    {novel.title}
                  </span>
                  <span className="block truncate text-[13px] font-semibold text-ink/60 dark:text-white/60">
                    {novel.author.displayName} · {genreLabel(t, novel.genre)}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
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
      className={`absolute right-0 top-[calc(100%+8px)] z-50 max-w-[calc(100vw-32px)] rounded-2xl bg-white p-2 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15 ${className}`}
    >
      {children}
    </div>
  );
}

const menuItemClass =
  "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-ink/85 transition hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright";

/* ---------- slim footer inside main ---------- */

function SlimFooter() {
  const { t } = useI18n();
  const links = [
    { href: "/", label: t.navHome },
    { href: "/#popular", label: t.navPopular },
    { href: "/#updated", label: t.navUpdated },
    { href: "/library", label: t.navLibrary },
    { href: "/marketplace", label: t.navMarketplace },
    { href: "/contracts", label: t.navContracts },
  ];
  return (
    <footer className="mt-20 border-t border-ice-deep/15 dark:border-white/10">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="font-display text-xl font-extrabold tracking-tight">
            Novelovia<span className="text-ice-deep dark:text-ice-bright">.</span>
          </p>
          <p className="text-sm text-ink/65 dark:text-white/65">{t.footerTagline}</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-[36px] items-center text-ink/75 transition hover:text-ice-deep dark:text-white/75 dark:hover:text-ice-bright"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/* ---------- shell: top bar + hideable sidebar ---------- */

type OpenMenu = "notif" | "profile" | null;

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { user, loading, balance, logout, checkIn } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const logoRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // Restore persisted desktop sidebar state after mount (SSR renders open).
  useEffect(() => {
    try {
      const stored =
        localStorage.getItem(SIDEBAR_KEY) ??
        localStorage.getItem(LEGACY_SIDEBAR_KEY);
      if (stored === "closed") setSidebarOpen(false);
    } catch {
      // Storage unavailable: sidebar simply starts open.
    }
  }, []);

  // Logo toggles the sidebar: overlay drawer on mobile, persisted
  // show/hide with width transition on desktop.
  function toggleSidebar() {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setSidebarOpen((open) => {
        try {
          localStorage.setItem(SIDEBAR_KEY, open ? "closed" : "open");
        } catch {
          // Ignore storage failures.
        }
        return !open;
      });
    } else {
      setDrawerOpen((open) => !open);
    }
  }

  // Clicking outside the sidebar closes it (desktop too, Maulana
  // 2026-12-13). Logo toggle is exempt (it handles its own toggle);
  // persisted state updates to match.
  useEffect(() => {
    if (!sidebarOpen) return;
    function onDown(e: MouseEvent) {
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      const target = e.target as Node;
      if (sidebarRef.current?.contains(target)) return;
      if (logoRef.current?.contains(target)) return;
      setSidebarOpen(false);
      try {
        localStorage.setItem(SIDEBAR_KEY, "closed");
      } catch {
        // Ignore storage failures.
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [sidebarOpen]);

  function closeDrawer() {
    setDrawerOpen(false);
    logoRef.current?.focus();
  }

  // Drawer: focus close button, lock scroll, Escape closes.
  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeDrawer();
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
      const root = openMenu === "notif" ? notifRef.current : profileRef.current;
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
        result.granted > 0 ? `${t.checkInDone}: +${result.granted} ${t.coins}` : t.checkInAlready,
      );
    } catch {
      setCheckInMsg(t.authError);
    } finally {
      setCheckingIn(false);
    }
  }

  const iconBtn =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink/80 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright";

  return (
    <div className="flex">
      {/* Sidebar (desktop): nav only, hideable with width transition */}
      <aside
        ref={sidebarRef}
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className={`sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-white text-ink transition-[width] duration-300 ease-out dark:bg-graphite dark:text-white lg:block ${
          sidebarOpen ? "w-[248px] border-r border-ice-deep/15 dark:border-white/10" : "w-0"
        }`}
      >
        <div className="h-full w-[248px] overflow-y-auto pt-14">
          <SidebarNav />
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Top bar: logo toggle + name, search, notifications, profile */}
        <header className="sticky top-0 z-40 border-b border-ice-deep/15 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-graphite/95">
          <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4">
            <button
              ref={logoRef}
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarOpen ? t.sidebarHide : t.sidebarShow}
              aria-expanded={sidebarOpen || drawerOpen}
              title={sidebarOpen ? t.sidebarHide : t.sidebarShow}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ice font-display text-[20px] font-extrabold leading-none text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.97]"
            >
              N.
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[44px] shrink-0 items-center font-display text-[22px] font-extrabold leading-none tracking-tight"
            >
              Novelovia<span className="text-ice-deep dark:text-ice-bright">.</span>
            </Link>

            <div className="flex-1" />

            {/* Compact search, grouped with bell + avatar on the right */}
            <div className="hidden w-[220px] shrink-0 md:block">
              <SearchBox />
            </div>

            {/* Search toggle (mobile/tablet): expands to a full-width row */}
            <button
              type="button"
              onClick={() => setMobileSearch((v) => !v)}
              aria-label={t.searchLabel}
              aria-expanded={mobileSearch}
              className={`${iconBtn} md:hidden`}
            >
              <NavIcon path={ICONS.search} />
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "notif" ? null : "notif")}
                aria-label={t.notifications}
                aria-haspopup="menu"
                aria-expanded={openMenu === "notif"}
                className={iconBtn}
              >
                <NavIcon path={ICONS.bell} />
              </button>
              {openMenu === "notif" && (
                <DropdownPanel label={t.notifications}>
                  <p className="px-3 pb-1 pt-2 text-sm font-extrabold text-ink dark:text-white">
                    {t.notifications}
                  </p>
                  {/* No notifications backend yet: honest empty state,
                      no fake items, no fake badge. */}
                  <div className="flex flex-col items-center px-4 py-8 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                      <NavIcon path={ICONS.bell} />
                    </span>
                    <p className="mt-3 text-sm font-bold text-ink dark:text-white">
                      {t.notifEmpty}
                    </p>
                    <p className="mt-1 text-[13px] font-medium text-ink/60 dark:text-white/60">
                      {t.notifEmptyHint}
                    </p>
                  </div>
                </DropdownPanel>
              )}
            </div>

            {/* Profile / auth */}
            {!loading && !user && (
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-bold text-ink/85 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright sm:px-4"
                >
                  {t.login}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex min-h-[44px] items-center rounded-full bg-ice px-3 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] sm:px-4"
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
                          {roleLabel(t, user.role)}
                        </span>
                      </span>
                    </div>

                    {/* Coins + check-in */}
                    <div className="mt-1 border-t border-ice-deep/10 px-1 pt-2 dark:border-white/10">
                      <div
                        className="flex min-h-[44px] items-center justify-between rounded-xl bg-ice/15 px-3 ring-1 ring-ice/40"
                        aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
                      >
                        <span className="text-sm font-semibold text-ink/75 dark:text-white/75">
                          {t.yourBalance}
                        </span>
                        <span className="text-sm font-extrabold text-ice-deep dark:text-ice-bright">
                          <span aria-hidden="true">◉</span> {balance ?? "–"} {t.coins}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onCheckIn}
                        disabled={checkingIn}
                        className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ice px-4 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] disabled:opacity-60"
                      >
                        <NavIcon path={ICONS.checkIn} className="h-[18px] w-[18px]" />
                        {checkingIn ? t.submitting : t.checkIn}
                      </button>
                      {checkInMsg && (
                        <p
                          role="status"
                          className="mt-2 rounded-xl bg-ice-soft px-3 py-2 text-center text-[13px] font-semibold text-ice-deep dark:bg-graphite dark:text-ice-bright"
                        >
                          {checkInMsg}
                        </p>
                      )}
                    </div>

                    {/* Settings: theme + language */}
                    <div className="mt-2 border-t border-ice-deep/10 pt-2 dark:border-white/10">
                      <div className="flex min-h-[44px] items-center justify-between px-3">
                        <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
                          {t.themeLabel}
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
                          className="flex rounded-full bg-ice-soft p-0.5 text-xs font-extrabold ring-1 ring-ice-deep/20 dark:bg-white/10 dark:ring-white/20"
                        >
                          {(["id", "en"] as Language[]).map((code) => (
                            <button
                              key={code}
                              type="button"
                              aria-pressed={lang === code}
                              onClick={() => setLang(code)}
                              className={`inline-flex min-h-[36px] items-center justify-center rounded-full px-3 uppercase transition ${
                                lang === code
                                  ? "bg-ice text-navy-deeper shadow-accent"
                                  : "text-ink/70 hover:text-ice-deep dark:text-white/70 dark:hover:text-white"
                              }`}
                            >
                              {code}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Links + logout */}
                    <div className="mt-2 border-t border-ice-deep/10 pt-2 dark:border-white/10">
                      <Link
                        href="/contracts"
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.contracts} />
                        {t.navContracts}
                      </Link>
                      <Link
                        href="/marketplace"
                        onClick={() => setOpenMenu(null)}
                        className={menuItemClass}
                      >
                        <NavIcon path={ICONS.marketplace} />
                        {t.navMarketplace}
                      </Link>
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

          {/* Mobile search row */}
          {mobileSearch && (
            <div className="border-t border-ice-deep/10 px-3 py-2 dark:border-white/10 md:hidden">
              <SearchBox autoFocus onDone={() => setMobileSearch(false)} />
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8">{children}</main>
        <SlimFooter />
      </div>

      {/* Sidebar as overlay drawer (mobile), toggled from the logo */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={t.menuClose}
            onClick={closeDrawer}
            className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-navy-deeper/50 dark:bg-black/60"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.navLabel}
            className="aks-drawer-panel absolute inset-y-0 left-0 w-[280px] max-w-[85vw] overflow-y-auto border-r border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
          >
            <div className="flex items-center justify-between px-4 pt-4">
              <span className="font-display text-[22px] font-extrabold leading-none tracking-tight">
                Novelovia<span className="text-ice-deep dark:text-ice-bright">.</span>
              </span>
              <button
                ref={closeRef}
                type="button"
                onClick={closeDrawer}
                aria-label={t.menuClose}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/75 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <NavIcon path={ICONS.close} />
              </button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
