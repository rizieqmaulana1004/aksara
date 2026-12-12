"use client";

// App shell (Maulana, 2026-12-13): ALL navigation lives in a sidebar —
// fixed left rail on desktop (lg+), slim top bar + slide-in drawer on
// mobile. Same shell on every page including the reader (its column is
// max-w-2xl, so it stays comfortable next to the rail). Flat ice blue /
// graphite, no gradients.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { roleLabel } from "@/components/AdminUi";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isAdminRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/mock";

/* ---------- flat stroke icons (20px, currentColor) ---------- */

function NavIcon({ path }: { path: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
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
  marketplace: (
    <path d="M4 7h16l-1.2 12.2a1 1 0 0 1-1 .8H6.2a1 1 0 0 1-1-.8L4 7zM8 10V6a4 4 0 0 1 8 0v4" />
  ),
  contracts: (
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6" />
  ),
  admin: <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6zM9.5 12l2 2 3.5-4" />,
  logout: <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
} as const;

/* ---------- shared sidebar content (desktop rail + mobile drawer) ---------- */

interface SidebarContentProps {
  checkInMsg: string | null;
  checkingIn: boolean;
  onCheckIn: () => void;
  /** Called after any nav/auth link click — closes the mobile drawer. */
  onNavigate?: () => void;
}

function SidebarContent({ checkInMsg, checkingIn, onCheckIn, onNavigate }: SidebarContentProps) {
  const { t, lang, setLang } = useI18n();
  const { user, loading, balance, logout } = useAuth();
  const pathname = usePathname();

  const navItems: { href: string; label: string; icon: ReactNode; active: boolean }[] = [
    { href: "/", label: t.navHome, icon: ICONS.home, active: pathname === "/" },
    { href: "/#popular", label: t.navPopular, icon: ICONS.popular, active: false },
    { href: "/#updated", label: t.navUpdated, icon: ICONS.updated, active: false },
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

  return (
    <div className="flex min-h-full flex-col px-4 py-5">
      <Link
        href="/"
        onClick={onNavigate}
        className="inline-flex min-h-[44px] items-center px-2 font-display text-[28px] font-extrabold leading-none tracking-tight"
        aria-label="Aksara"
      >
        Aksara<span className="text-ice-deep dark:text-ice-bright">.</span>
      </Link>

      <nav aria-label={t.navLabel} className="mt-6 flex flex-col gap-1">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={item.active ? "page" : undefined}
            className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] transition ${
              item.active
                ? "bg-ice-soft font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                : "font-semibold text-ink/75 hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            }`}
          >
            <NavIcon path={item.icon} />
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="flex-1" />

      {/* Bottom section: coins, theme/language, auth */}
      <div className="mt-8 border-t border-ice-deep/15 pt-4 dark:border-white/10">
        {!loading && user && (
          <div className="mb-4">
            <div
              className="flex min-h-[40px] items-center justify-between rounded-xl bg-ice/15 px-3 ring-1 ring-ice/40"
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
              className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-ice px-4 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] disabled:opacity-60"
            >
              {checkingIn ? t.submitting : t.checkIn}
            </button>
            {checkInMsg && (
              <p
                role="status"
                className="mt-2 rounded-xl bg-ice-soft px-3 py-2 text-center text-[13px] font-semibold text-ice-deep dark:bg-graphite-surface dark:text-ice-bright"
              >
                {checkInMsg}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="UI language / Bahasa antarmuka"
            className="flex flex-1 rounded-full bg-ice-soft p-0.5 text-xs font-extrabold ring-1 ring-ice-deep/20 dark:bg-white/10 dark:ring-white/20"
          >
            {(["id", "en"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`inline-flex min-h-[36px] flex-1 items-center justify-center rounded-full uppercase transition ${
                  lang === code
                    ? "bg-ice text-navy-deeper shadow-accent"
                    : "text-ink/70 hover:text-ice-deep dark:text-white/70 dark:hover:text-white"
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <ThemeToggle />
        </div>

        <div className="mt-4 min-h-[44px]">
          {!loading && !user && (
            <div className="flex gap-2">
              <Link
                href="/login"
                onClick={onNavigate}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-3 text-sm font-bold text-ink/85 ring-1 ring-ice-deep/25 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/85 dark:ring-white/20 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                {t.login}
              </Link>
              <Link
                href="/register"
                onClick={onNavigate}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-ice px-3 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
              >
                {t.register}
              </Link>
            </div>
          )}

          {!loading && user && (
            <div>
              <div className="flex items-center gap-3 px-1">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ice-soft text-sm font-extrabold text-ice-deep ring-1 ring-ice-deep/20 dark:bg-ice/15 dark:text-ice-bright dark:ring-ice/30"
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
              <button
                type="button"
                onClick={() => {
                  onNavigate?.();
                  void logout();
                }}
                className="mt-2 flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-ink/75 transition hover:bg-ice-soft/70 hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
              >
                <NavIcon path={ICONS.logout} />
                {t.logout}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- slim footer inside main (links preserved from old Footer) ---------- */

function SlimFooter() {
  const { t } = useI18n();
  const links = [
    { href: "/", label: t.navHome },
    { href: "/#popular", label: t.navPopular },
    { href: "/#updated", label: t.navUpdated },
    { href: "/marketplace", label: t.navMarketplace },
    { href: "/contracts", label: t.navContracts },
  ];
  return (
    <footer className="mt-20 border-t border-ice-deep/15 dark:border-white/10">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="font-display text-xl font-extrabold tracking-tight">
            Aksara<span className="text-ice-deep dark:text-ice-bright">.</span>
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

/* ---------- shell ---------- */

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { checkIn } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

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

  function closeDrawer() {
    setDrawerOpen(false);
    hamburgerRef.current?.focus();
  }

  // Drawer: focus the close button on open, lock body scroll, Escape closes.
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

  const sidebarProps: SidebarContentProps = { checkInMsg, checkingIn, onCheckIn };

  return (
    <div className="lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 overflow-y-auto border-r border-ice-deep/15 bg-white text-ink dark:border-white/10 dark:bg-graphite dark:text-white lg:block">
        <SidebarContent {...sidebarProps} />
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex min-h-[56px] items-center gap-1 border-b border-ice-deep/15 bg-white/95 px-2 backdrop-blur dark:border-white/10 dark:bg-graphite/95 lg:hidden">
          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={t.menuOpen}
            aria-expanded={drawerOpen}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink transition hover:bg-ice-soft hover:text-ice-deep dark:text-white dark:hover:bg-white/10 dark:hover:text-ice-bright"
          >
            <NavIcon path={ICONS.menu} />
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center px-1 font-display text-2xl font-extrabold leading-none tracking-tight"
            aria-label="Aksara"
          >
            Aksara<span className="text-ice-deep dark:text-ice-bright">.</span>
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8">{children}</main>
        <SlimFooter />
      </div>

      {/* Mobile drawer */}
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
            <button
              ref={closeRef}
              type="button"
              onClick={closeDrawer}
              aria-label={t.menuClose}
              className="absolute right-3 top-4 inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/75 transition hover:bg-ice-soft hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              <NavIcon path={ICONS.close} />
            </button>
            <SidebarContent {...sidebarProps} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
