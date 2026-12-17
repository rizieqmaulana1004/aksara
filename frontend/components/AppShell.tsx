"use client";

// App shell — navigation (audit UI konsistensi 2026-12-16):
//   Logo = home, always visible, never a toggle. Desktop shows the
//   main nav inline in the top bar (Beranda, Komunitas, Event,
//   Pasar Kerja, Studio — Maulana, 2026-12-17); phones/tablets
//   below lg get an app-like bottom nav with the same five
//   destinations (mobile-first audit, 2026-12-17) plus the
//   hamburger opening the ONE overlay drawer for secondary
//   entries (Perpustakaan, guest theme/language).
//   Staff get no hamburger here at all: the console's one nav
//   lives in AdminShell.
//   Guests get theme + language controls (top bar on desktop,
//   drawer + footer on phones): an international platform must not
//   lock guests into Indonesian UI. Kontrak moved out of the reader
//   nav into the profile menu; Populer/Baru anchor links are gone
//   (/jelajahi carries those sorts).
//   Search lives in the SearchCard panel (magnifier / Ctrl+K).
//   Coin balance lives on the top-bar pill (straight to /coins).
//   Flat ice blue / graphite, no gradients.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { roleLabel } from "@/components/AdminUi";
import { Logo, LogoMark, LogoWordmark } from "@/components/Logo";
import { SearchCard } from "@/components/SearchCard";
import { NotificationBell } from "@/components/NotificationBell";
import { ChatBadgeLink } from "@/components/ChatBadgeLink";
import { LegalLinks } from "@/components/LegalPage";
import { PendingLink } from "@/components/PendingLink";
import { ThemeToggle } from "@/components/ThemeToggle";
import { API_URL, isAdminRole } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { shouldShowMobileBottomNav } from "@/lib/mobileNav";
import { routeGuardAction } from "@/lib/staffGuard";
import { isWritingEditorPath } from "@/lib/studioShell";
import { formatCount, uiLanguages, useI18n } from "@/lib/i18n";

// Overlay drawer state; fresh key so the old always-open desktop
// sidebar preference does not auto-open the overlay on first visit.
// (The old persisted-drawer key is gone: the drawer is phone-only
// now and must never auto-open on load.)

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
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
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
  events: (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M5 12v9h14v-9M12 8v13M12 8a3 3 0 1 1 3-3c0 2-3 3-3 3Zm0 0a3 3 0 1 0-3-3c0 2 3 3 3 3Z" />
    </>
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
  chat: (
    <path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8zM8 11h8M8 14.5h5" />
  ),
  community: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5M16 5.5a3.5 3.5 0 0 1 0 6M18.5 14.7c1.7.8 2.7 2.4 3 5.3" />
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
  /** Compact label for the phone bottom nav (full label stays in
      aria-label); "Pasar Kerja"/"Marketplace" cannot fit a fifth
      of a 320px screen without truncating to mush. */
  shortLabel: string;
  icon: ReactNode;
  active: boolean;
}

function useNavItems(): NavItem[] {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  // Staff console (Batch D): admin/super_admin accounts get the
  // console surface only — the ordinary reader/writer sidebar
  // (Beranda, Library, Marketplace, Studio, …) is hidden so staff
  // work stays in /admin. Account settings/logout remain in the
  // profile dropdown.
  if (isAdminRole(user?.role)) {
    // Staff console-only: the ONE console nav lives in AdminShell
    // (desktop column / phone bottom bar + sheet). The app drawer
    // is not rendered for staff at all — no duplicate menu, no
    // icon rail (audit UI konsistensi 2026-12-16).
    return [
      {
        href: "/admin",
        label: t.navAdmin,
        shortLabel: t.navAdmin,
        icon: ICONS.admin,
        active: pathname.startsWith("/admin"),
      },
    ];
  }
  return [
    { href: "/", label: t.navHome, shortLabel: t.navHome, icon: ICONS.home, active: pathname === "/" },
    // Komunitas replaces Jelajahi in the main nav (Maulana,
    // 2026-12-17); /jelajahi stays reachable from every homepage
    // section's "Lihat semua" link with that section's filter.
    {
      href: "/komunitas",
      label: t.navCommunity,
      shortLabel: t.navCommunity,
      icon: ICONS.community,
      active: pathname.startsWith("/komunitas"),
    },
    // Event replaces Perpustakaan in the main nav; the library
    // moved to the profile menu + phone drawer. Guests log in
    // first (the events page is account-only).
    {
      href: user ? "/acara" : "/login?next=%2Facara",
      label: t.navEvent,
      shortLabel: t.navEvent,
      icon: ICONS.events,
      active: pathname.startsWith("/acara"),
    },
    {
      href: "/marketplace",
      label: t.navMarketplace,
      shortLabel: lang === "id" ? "Pasar" : "Jobs",
      icon: ICONS.marketplace,
      active: pathname.startsWith("/marketplace"),
    },
    // Creator Studio: one plain item, no dropdown (Maulana,
    // 2026-12-15). Clicking Studio lands on the Studio dashboard,
    // where the user picks Penulis/Editor/Penerjemah/Ilustrator/
    // Voice Over from the panel/cards there.
    {
      href: user ? "/studio" : "/login?next=%2Fstudio",
      label: t.navStudio,
      shortLabel: t.navStudio,
      icon: ICONS.studio,
      active: pathname.startsWith("/studio"),
    },
    // Nav: Beranda, Komunitas, Event, Pasar Kerja, Studio.
    // Koin lives on the top-bar balance pill; Perpustakaan lives
    // in the profile menu + phone drawer; Kontrak + Panduan live
    // in the profile menu (Kontrak is not reader nav).
  ];
}

// Active nav reads as lit (tint background + accent text), never
// a blue side bar (Maulana, 2026-12-16) — same rule in the admin
// console and Studio shells.
const navLinkClass = (active: boolean) =>
  active
    ? "bg-ice-soft font-semibold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
    : "font-semibold text-ink/70 hover:bg-ink/[0.04] hover:text-ink dark:text-white/70 dark:hover:bg-white/[0.06] dark:hover:text-white";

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
    <nav aria-label={t.navLabel} className="flex flex-col gap-0.5 px-3 py-3 [@media(max-height:600px)]:py-2">
      {navItems.map((item, i) => (
        <PendingLink
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={item.active ? "page" : undefined}
          style={animate ? { animationDelay: `${60 + i * 35}ms` } : undefined}
          className={`flex min-h-[40px] min-w-0 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ${animate ? "aks-nav-item" : ""} ${navLinkClass(item.active)}`}
        >
          <NavIcon path={item.icon} />
          <span className="min-w-0 flex-1 break-words">{item.label}</span>
        </PendingLink>
      ))}
    </nav>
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

/* ---------- guest theme + language ---------- */
/* Guests are not locked into Indonesian UI (audit 2026-12-16):
   theme + language sit in the top bar on desktop and in the
   drawer/footer on phones. Signed-in users keep these in
   Pengaturan Akun (Maulana, 2026-12-15) — not duplicated there. */

function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const [query, setQuery] = useState("");
  const options = uiLanguages.filter(
    (o) =>
      !query.trim() ||
      o.nativeName.toLowerCase().includes(query.trim().toLowerCase()) ||
      o.englishName.toLowerCase().includes(query.trim().toLowerCase()) ||
      o.code.includes(query.trim().toLowerCase()),
  );
  const current = uiLanguages.find((o) => o.code === lang) ?? uiLanguages[0];

  return (
    <div ref={rootRef} className={`relative shrink-0 ${compact ? "" : "w-full"}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`${t.languageLabel}: ${current.nativeName}`}
        title={`${t.languageLabel}: ${current.nativeName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          compact
            ? "aks-icon-btn"
            : "flex min-h-[40px] w-full items-center gap-2.5 rounded-lg bg-ice-soft px-3 text-sm font-semibold text-ice-deep ring-1 ring-ice-deep/20 transition hover:text-ice-calmHover dark:bg-white/10 dark:text-white/85 dark:ring-white/20 dark:hover:text-white"
        }
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px] shrink-0"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
        </svg>
        {!compact && <span className="flex-1 text-left">{current.nativeName}</span>}
        {!compact && (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t.languageLabel}
          className="aks-dropdown aks-menu-panel absolute right-0 top-[calc(100%+8px)] z-50 w-56 max-w-[calc(100vw-32px)] rounded-lg border border-ink/10 bg-white p-1.5 shadow-[0_12px_32px_-16px_rgba(16,24,40,0.30)] dark:border-white/10 dark:bg-graphite-surface"
        >
          {uiLanguages.length > 6 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === "id" ? "Cari bahasa…" : "Search language…"}
              aria-label={lang === "id" ? "Cari bahasa" : "Search language"}
              className="aks-input mb-1.5 w-full"
            />
          )}
          <div className="max-h-72 overflow-y-auto">
          {options.map((option) => (
            <button
              key={option.code}
              type="button"
              role="menuitemradio"
              aria-checked={lang === option.code}
              onClick={() => {
                setLang(option.code);
                setOpen(false);
              }}
              className={`${menuItemClass} justify-between ${lang === option.code ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright" : ""}`}
            >
              <span>{option.nativeName}</span>
              {lang === option.code && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4 shrink-0"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              )}
            </button>
          ))}
          {options.length === 0 && (
            <p className="px-2.5 py-2 text-sm text-ink/55 dark:text-white/55">
              {lang === "id" ? "Bahasa tidak ditemukan." : "No language found."}
            </p>
          )}
          </div>
        </div>
      )}
    </div>
  );
}

function GuestPrefs({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  if (compact) {
    return (
      <span className="flex shrink-0 items-center gap-1">
        <ThemeToggle compact />
        <LanguageToggle compact />
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <div>
        <p className="aks-kicker mb-1.5">{t.themeLabel}</p>
        <ThemeToggle />
      </div>
      <div>
        <p className="aks-kicker mb-1.5">{t.languageLabel}</p>
        <LanguageToggle />
      </div>
    </div>
  );
}

/* ---------- desktop inline nav ---------- */
/* The main destinations, visible without opening anything.
   Phones/tablets below lg use the bottom nav with the same
   items; the hamburger drawer keeps the secondary entries. */

function InlineNav() {
  const { t } = useI18n();
  const navItems = useNavItems();
  return (
    <nav aria-label={t.navLabel} className="ml-2 hidden items-center gap-0.5 lg:flex">
      {navItems.map((item) => (
        <PendingLink
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={`inline-flex min-h-[40px] items-center whitespace-nowrap rounded-lg px-3 text-sm transition-colors duration-150 ${navLinkClass(item.active)}`}
        >
          {item.label}
        </PendingLink>
      ))}
    </nav>
  );
}

/* ---------- phone bottom nav (app-like, mobile-first audit) ---------- */
/* Same five destinations as the desktop inline nav, in the thumb
   zone. Below lg only — desktop never sees it next to the header
   nav. Active reads as lit: ice tint pill + glow + accent label,
   never a blue side bar (Maulana, 2026-12-16). Chat/notification
   badges stay on the header icons (their polling components live
   there); none of these five destinations has a badge source.
   Visibility per route/account: lib/mobileNav.ts (staff, reader,
   chat, auth, and admin surfaces keep their own bottom edge). */

function MobileBottomNav() {
  const { t } = useI18n();
  const navItems = useNavItems();
  return (
    <nav
      aria-label={t.navLabel}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur dark:border-white/10 dark:bg-graphite/95 lg:hidden"
    >
      <div className="mx-auto grid w-full max-w-xl grid-cols-5">
        {navItems.map((item) => (
          <PendingLink
            key={item.href}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            aria-label={item.label}
            className="flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 pb-1 pt-1.5 text-[10px] font-semibold leading-tight min-[360px]:text-[11px]"
          >
            <span
              aria-hidden="true"
              className={`flex items-center justify-center rounded-full px-3.5 py-0.5 transition-colors duration-150 ${
                item.active
                  ? "bg-ice-soft text-ice-deep shadow-[0_0_14px_rgba(56,189,248,0.55)] dark:bg-ice/20 dark:text-ice-bright dark:shadow-[0_0_14px_rgba(56,189,248,0.45)]"
                  : "text-ink/55 dark:text-white/55"
              }`}
            >
              <NavIcon path={item.icon} className="h-[22px] w-[22px]" />
            </span>
            <span
              aria-hidden="true"
              className={`max-w-full truncate ${
                item.active
                  ? "text-ice-deep dark:text-ice-bright"
                  : "text-ink/60 dark:text-white/60"
              }`}
            >
              {item.shortLabel}
            </span>
          </PendingLink>
        ))}
      </div>
    </nav>
  );
}

/* ---------- slim footer inside main ---------- */

function SlimFooter() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  const year = new Date().getFullYear();
  // Reader: footer ramping satu baris (audit UI 2026-12-16) —
  // bukan sitemap setelah bab; padding bawah memberi ruang bar
  // kontrol sticky reader.
  const isReader = /^\/novel\/[^/]+\/chapter\//.test(pathname);
  // Staff are console-only: the ordinary Explore/Studio footer
  // columns would only bounce them back to /admin (audit P1-4),
  // so their footer is brand + legal + help only.
  if (isAdminRole(user?.role) || isReader) {
    return (
      <footer className={`border-t border-ink/10 dark:border-white/10 ${isReader ? "mt-8 pb-24" : "mt-16"}`}>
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
  // Column heights are roughly balanced (7 / 5 / 5 links): the
  // old 4 / 7 / 3 split left the right-hand Help column ending
  // halfway down with a large empty block under it.
  const columns: { title: string; links: { href: string; label: string }[] }[] = [
    {
      title: lang === "id" ? "Jelajahi" : "Explore",
      links: [
        { href: "/", label: t.navHome },
        { href: "/jelajahi", label: t.navExplore },
        { href: "/jelajahi?sort=popular", label: t.navPopular },
        { href: "/jelajahi?sort=updated", label: t.navUpdated },
        // Komunitas feed is public: guests go straight there.
        { href: "/komunitas", label: t.navCommunity },
        { href: user ? "/acara" : "/login?next=%2Facara", label: t.navEvent },
        { href: "/marketplace", label: t.navMarketplace },
        { href: "/contracts", label: t.navContracts },
      ],
    },
    {
      title: t.navStudio,
      links: [
        { href: user ? "/studio" : "/login?next=%2Fstudio", label: t.studioRolesTitle },
        { href: user ? "/studio/writer" : "/login?next=%2Fstudio%2Fwriter", label: t.tabWriterStudio },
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
          href: "/panduan/studio#simbol",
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
          {!user && <GuestPrefs compact />}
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
  // Phone bottom nav (lib/mobileNav.ts): staff/reader/chat/auth/
  // admin surfaces keep their own bottom edge instead.
  const showBottomNav = shouldShowMobileBottomNav(pathname, isStaff);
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
      "/jelajahi": t.navExplore,
      "/marketplace": t.navMarketplace,
      "/marketplace/new": t.mpPostJob,
      "/contracts": t.navContracts,
      "/coins": t.navCoins,
      "/acara": t.navEvent,
      "/komunitas": t.navCommunity,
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

  // Ctrl/Cmd+K opens the search card from anywhere.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // The writing editor is outside the shell; leave Ctrl+K alone there.
      // Staff have no catalogue search (console-only accounts).
      if (isWritingEditorPath(pathname) || isStaff) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenMenu(null);
        setSearchOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pathname, isStaff]);

  function openDrawer() {
    setDrawerOpen(true);
  }

  // Close the overlay. Focus returns to the hamburger except when a
  // nav link was clicked (navigation owns focus then).
  function closeDrawer(returnFocus = true) {
    setDrawerOpen(false);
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
  if (isWritingEditorPath(pathname)) {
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
      {/* Bottom padding reserves the phone bottom-nav height so
          the footer is never covered by it; lg (inline nav) and
          surfaces without the bar keep the plain flow. */}
      <div
        className={`flex min-h-screen min-w-0 flex-col ${
          showBottomNav
            ? "pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0"
            : ""
        }`}
      >
        {/* Top bar: hamburger (phones only, never staff), logo =
            home, inline nav (desktop), search, coins, bell,
            profile. */}
        <header className="sticky top-0 z-40 border-b border-ink/10 bg-white pt-[env(safe-area-inset-top)] dark:border-white/10 dark:bg-graphite">
          <div className="flex h-14 min-w-0 items-center gap-0.5 px-2 min-[400px]:gap-1.5 min-[400px]:px-3 sm:px-4">
            {!isStaff && (
            <button
              ref={logoRef}
              type="button"
              onClick={toggleSidebar}
              aria-label={drawerOpen ? t.menuClose : t.menuOpen}
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              title={drawerOpen ? t.menuClose : t.menuOpen}
              className="aks-icon-btn lg:hidden"
            >
              <NavIcon path={ICONS.menu} />
            </button>
            )}
            {/* Logo = home (staff: the console), mark always
                visible including phones; wordmark joins when
                there is room. Never a toggle. */}
            <Link
              href={isStaff ? "/admin" : "/"}
              aria-label="Novelovia"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-2"
            >
              <LogoMark className="h-7 w-7 min-[400px]:h-8 min-[400px]:w-8" />
              <LogoWordmark className="hidden text-[22px] min-[480px]:inline" />
            </Link>
            {!isStaff && <InlineNav />}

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
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-ink/10 bg-white px-2 text-sm font-semibold tabular-nums text-ink transition-colors hover:border-ice-deep/40 hover:text-ice-deep dark:border-white/15 dark:bg-graphite-surface dark:text-white dark:hover:border-ice/50 dark:hover:text-ice-bright min-[400px]:px-3"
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

            <ChatBadgeLink icon={<NavIcon path={ICONS.chat} />} />

            {/* Notifications */}
            <NotificationBell icon={<NavIcon path={ICONS.bell} />} />

            {/* Profile / auth */}
            {!loading && !user && (
              <span className="hidden shrink-0 lg:block">
                <GuestPrefs compact />
              </span>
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
                      {/* Pesan: header chat icon hides under 400px
                          (top bar cannot fit it at 40px targets), so
                          the profile menu always carries it. */}
                      {!isAdminRole(user.role) && (
                        <Link href="/chat" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                          <NavIcon path={ICONS.chat} />
                          {t["chat.title"]}
                        </Link>
                      )}
                      {/* Kontrak lives here, not in the reader nav
                          (audit 2026-12-16); legal/contact/about
                          stay in the footer + Panduan. */}
                      {!isAdminRole(user.role) && (
                        <Link href="/contracts" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                          <NavIcon path={ICONS.contracts} />
                          {t.navContracts}
                        </Link>
                      )}
                      {/* Perpustakaan moved here + the phone drawer
                          when Event took its navbar slot (Maulana,
                          2026-12-17). Komunitas/Event are main-nav
                          now, so no duplicates here. */}
                      {!isAdminRole(user.role) && (
                        <Link href="/library" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                          <NavIcon path={ICONS.library} />
                          {t.navLibrary}
                        </Link>
                      )}
                      <Link href="/panduan" onClick={() => setOpenMenu(null)} className={menuItemClass}>
                        <NavIcon path={ICONS.guide} />
                        {t.menuHelpGuide}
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
          className={`mx-auto min-h-[calc(100dvh-3.5rem)] w-full flex-1 px-4 outline-none sm:px-6 lg:px-8 ${
            // Admin console runs full width (its one nav column
            // lives inside AdminShell); other pages keep the
            // reading measure.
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

      {showBottomNav && <MobileBottomNav />}

      {/* The ONE drawer: phone hamburger only (staff nav lives in
          AdminShell). Overlay; never shifts content. Always
          mounted so open/close both animate. */}
      {!isStaff && (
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
              onNavigate={() => closeDrawer(false)}
            />
            {/* Perpustakaan: secondary drawer entry (Event took its
                main-nav slot); guests log in first. */}
            <div className="border-t border-ink/[0.08] px-3 py-3 dark:border-white/10">
              <PendingLink
                href={user ? "/library" : "/login?next=%2Flibrary"}
                onClick={() => closeDrawer(false)}
                aria-current={pathname.startsWith("/library") ? "page" : undefined}
                className={`flex min-h-[40px] min-w-0 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ${navLinkClass(pathname.startsWith("/library"))}`}
              >
                <NavIcon path={ICONS.library} />
                <span className="min-w-0 flex-1 break-words">{t.navLibrary}</span>
              </PendingLink>
            </div>
          </div>
          {!loading && !user && (
            <div className="shrink-0 border-t border-ink/[0.08] dark:border-white/10">
              <GuestPrefs />
            </div>
          )}
        </div>
      </div>
      )}

      <SearchCard open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
