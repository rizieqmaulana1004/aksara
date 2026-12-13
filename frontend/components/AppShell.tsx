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
import { isAdminRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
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
    {
      href: "/panduan",
      label: t.navGuide,
      icon: ICONS.guide,
      active: pathname.startsWith("/panduan"),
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

function SidebarNav({
  onNavigate,
  animate = false,
}: {
  onNavigate?: () => void;
  animate?: boolean;
}) {
  const { t } = useI18n();
  const navItems = useNavItems();
  return (
    <nav aria-label={t.navLabel} className="flex flex-col gap-1 px-3 py-4">
      {navItems.map((item, i) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={item.active ? "page" : undefined}
          style={animate ? { animationDelay: `${60 + i * 35}ms` } : undefined}
          className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] transition duration-200 hover:translate-x-0.5 active:scale-[0.99] ${animate ? "aks-nav-item" : ""} ${navLinkClass(item.active)}`}
        >
          <NavIcon path={item.icon} />
          {item.label}
        </Link>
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
      className={`aks-dropdown absolute right-0 top-[calc(100%+8px)] z-50 max-w-[calc(100vw-32px)] rounded-2xl bg-white p-2 shadow-lift ring-1 ring-ice-deep/15 dark:bg-graphite-surface dark:ring-white/15 ${className}`}
    >
      {children}
    </div>
  );
}

const menuItemClass =
  "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-ink/85 transition duration-200 hover:translate-x-0.5 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/85 dark:hover:bg-white/10 dark:hover:text-ice-bright";

/* ---------- slim footer inside main ---------- */

function SlimFooter() {
  const { t, lang } = useI18n();
  const links = [
    { href: "/", label: t.navHome },
    { href: "/#popular", label: t.navPopular },
    { href: "/#updated", label: t.navUpdated },
    { href: "/library", label: t.navLibrary },
    { href: "/marketplace", label: t.navMarketplace },
    { href: "/contracts", label: t.navContracts },
    { href: "/panduan", label: t.navGuide },
  ];
  return (
    <footer className="mt-20 border-t border-ice-deep/15 dark:border-white/10">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <Logo markClassName="h-7 w-7" wordmarkClassName="text-xl" />
          <p className="text-sm text-ink/65 dark:text-white/65">{t.footerTagline}</p>
        </div>
        <nav aria-label={lang === "id" ? "Tautan bawah" : "Footer"} className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [isDark, setIsDark] = useState(false);

  // Track the html.dark class so the theme toggle can show its state
  // as text ("Gelap"/"Terang"), not just an icon.
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  const themeStateLabel =
    lang === "id" ? (isDark ? "Gelap" : "Terang") : isDark ? "Dark" : "Light";
  const logoRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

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
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink/80 transition duration-200 hover:bg-ice-soft active:scale-95 hover:text-ice-deep dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-ice-bright";

  // Dedicated writing editor: full-screen page outside the normal
  // shell (no top bar / sidebar / footer). Hooks above run regardless.
  if (pathname?.startsWith("/studio/write")) {
    return <>{children}</>;
  }

  return (
    <div>
      <div className="flex min-h-screen min-w-0 flex-col">
        {/* Top bar: logo toggle + name, search, notifications, profile */}
        <header className="sticky top-0 z-40 border-b border-ice-deep/15 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-graphite/95">
          <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4">
            <button
              ref={logoRef}
              type="button"
              onClick={toggleSidebar}
              aria-label={drawerOpen ? t.sidebarHide : t.sidebarShow}
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              title={drawerOpen ? t.sidebarHide : t.sidebarShow}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-ice-soft active:scale-[0.97] dark:hover:bg-white/10"
            >
              <LogoMark className="h-8 w-8" />
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[44px] shrink-0 items-center"
            >
              <LogoWordmark />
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

            {/* Coin balance: always visible in the header when signed in */}
            {!loading && user && (
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "profile" ? null : "profile")}
                aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
                title={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-ice/15 px-3 text-sm font-extrabold text-ice-deep ring-1 ring-ice/40 transition hover:bg-ice/25 active:scale-[0.98] dark:text-ice-bright"
              >
                <span aria-hidden="true">◉</span>
                <span key={balance ?? "none"} className="aks-coin-pop">
                  {balance ?? "–"}
                </span>
                <span className="hidden font-bold sm:inline">{t.coins}</span>
              </button>
            )}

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

                    {/* Coins + check-in */}
                    <div className="mt-1 border-t border-ice-deep/10 px-1 pt-2 dark:border-white/10">
                      <div
                        className="flex min-h-[44px] items-center justify-between rounded-xl bg-ice/15 px-3 ring-1 ring-ice/40"
                        aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
                      >
                        <span className="text-sm font-semibold text-ink/75 dark:text-white/75">
                          {t.yourBalance}
                        </span>
                        <span
                          key={balance ?? "none"}
                          className="aks-coin-pop text-sm font-extrabold text-ice-deep dark:text-ice-bright"
                        >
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
                          className="aks-fade-in mt-2 rounded-xl bg-ice-soft px-3 py-2 text-center text-[13px] font-semibold text-ice-deep dark:bg-graphite dark:text-ice-bright"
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
                          <span className="ml-2 rounded-full bg-ice-soft px-2 py-0.5 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                            {themeStateLabel}
                          </span>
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

        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8">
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
          className="aks-drawer-backdrop absolute inset-0 h-full w-full cursor-default bg-navy-deeper/50 backdrop-blur-[2px] dark:bg-black/60"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.navLabel}
          inert={!drawerOpen}
          data-open={drawerOpen}
          className="aks-drawer-panel absolute inset-y-0 left-0 flex h-dvh w-[280px] max-w-[85vw] flex-col overflow-hidden border-r border-ice-deep/15 bg-white text-ink shadow-lift dark:border-white/10 dark:bg-graphite dark:text-white"
        >
          <div className="flex shrink-0 items-center justify-between px-4 pt-4">
            <Logo />
            <button
              ref={closeRef}
              type="button"
              onClick={() => closeDrawer()}
              aria-label={t.menuClose}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/75 transition duration-200 hover:rotate-90 hover:bg-ice-soft hover:text-ice-deep active:scale-95 dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              <NavIcon path={ICONS.close} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SidebarNav animate={drawerOpen} onNavigate={() => closeDrawer(false)} />
          </div>
          {/* Lower half: user card + settings, pinned to the bottom */}
          <div className="shrink-0 border-t border-ice-deep/10 px-3 py-3 [padding-bottom:calc(0.75rem+env(safe-area-inset-bottom))] dark:border-white/10">
            {user ? (
              <>
                <div className="flex items-center gap-3 rounded-2xl bg-ice-soft px-3 py-3 dark:bg-ice/10">
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/20 dark:bg-graphite-surface dark:text-ice-bright dark:ring-ice/30"
                  >
                    {user.displayName.trim().charAt(0).toUpperCase() || "A"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink dark:text-white">
                      {user.displayName}
                    </span>
                    <span className="block text-xs font-semibold text-ink/60 dark:text-white/60">
                      {t.yourBalance}: ◉ {balance ?? "–"} {t.coins}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCheckIn}
                  disabled={checkingIn}
                  className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ice px-4 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] disabled:opacity-60"
                >
                  <NavIcon path={ICONS.checkIn} className="h-[18px] w-[18px]" />
                  {checkingIn ? t.submitting : t.checkIn}
                </button>
                {checkInMsg && (
                  <p role="status" className="aks-fade-in mt-2 rounded-xl bg-ice-soft px-3 py-2 text-center text-[13px] font-semibold text-ice-deep dark:bg-graphite-surface dark:text-ice-bright">
                    {checkInMsg}
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-2xl bg-ice-soft px-4 py-4 dark:bg-ice/10">
                <p className="text-sm font-bold text-ink dark:text-white">
                  {lang === "id" ? "Belum masuk" : "Not signed in"}
                </p>
                <p className="mt-1 text-[13px] font-medium text-ink/65 dark:text-white/65">
                  {lang === "id"
                    ? "Masuk buat simpan Library, kumpulin koin, dan mulai nulis."
                    : "Sign in to save your Library, collect coins, and start writing."}
                </p>
                <div className="mt-3 flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => closeDrawer(false)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-ice px-4 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
                  >
                    {t.login}
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => closeDrawer(false)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-ice-deep/25 bg-white px-4 text-sm font-bold text-navy transition hover:border-ice hover:text-ice-deep active:scale-[0.98] dark:border-white/20 dark:bg-graphite-surface dark:text-white dark:hover:text-ice-bright"
                  >
                    {t.register}
                  </Link>
                </div>
              </div>
            )}
            <div className="mt-2 flex min-h-[44px] items-center justify-between px-2">
              <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
                {t.themeLabel}
                <span className="ml-2 rounded-full bg-ice-soft px-2 py-0.5 text-xs font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
                  {themeStateLabel}
                </span>
              </span>
              <ThemeToggle />
            </div>
            <div className="flex min-h-[44px] items-center justify-between gap-3 px-2">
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
            {user && (
              <button
                type="button"
                onClick={() => {
                  closeDrawer(false);
                  void logout();
                }}
                className={menuItemClass}
              >
                <NavIcon path={ICONS.logout} />
                {t.logout}
              </button>
            )}
          </div>
        </div>
      </div>

      <SearchCard open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
