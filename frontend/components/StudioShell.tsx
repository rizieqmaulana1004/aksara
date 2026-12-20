"use client";

// The one StudioShell for all five role studios (writer, editor,
// translator, illustrator, voice over) — UI consistency audit
// 2026-12-16. Before this each role invented its own navigation:
// the Hub used a drawer, role studios a horizontal scroll strip
// (hidden chips), the recording room a third sidebar. Now every
// role gets the same chrome from config (lib/studioShell.ts):
//   - header: title/subtitle + consistent actions, always
//     [Kembali ke Studio (ghost)] [secondary] [primary];
//   - section nav from the canonical taxonomy (Antrean · Ruang
//     Kerja · Lowongan · Profil & Portofolio · Penghasilan):
//     a pinned 220px column on desktop, a drawer behind a labelled
//     bar on phones (never a scroll strip, never squeezed content);
//   - role-specific features render as children (sub-tabs/blocks
//     inside the canonical sections).
// The AppShell sidebar is an overlay drawer, so this nav is the
// only persistent sidebar on studio pages — no sidebar-in-sidebar.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useI18n } from "@/lib/i18n";
import {
  STUDIO_SECTIONS,
  type StudioSectionKey,
} from "@/lib/studioShell";
import { ghostButtonClass } from "./MarketplaceUi";
import { PendingLink } from "./PendingLink";
import {
  studioPageClass,
  StudioHeader,
  primaryButtonClass,
  secondaryButtonClass,
} from "./StudioUi";

export interface StudioShellAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

function ShellActionButton({
  action,
  className,
}: {
  action: StudioShellAction;
  className: string;
}) {
  if (action.href) {
    return (
      <PendingLink href={action.href} className={className}>
        {action.label}
      </PendingLink>
    );
  }
  return (
    <button type="button" onClick={action.onClick} className={className}>
      {action.label}
    </button>
  );
}

export function StudioShell({
  title,
  subtitle,
  primaryAction,
  secondaryAction,
  tertiaryAction,
  backHref = "/studio",
  activeSection,
  onSelectSection,
  sectionBadges,
  navFooter,
  children,
}: {
  title: string;
  subtitle?: string;
  /** The one primary action of this studio, always rightmost. */
  primaryAction?: StudioShellAction;
  secondaryAction?: StudioShellAction;
  tertiaryAction?: StudioShellAction;
  /** Ghost "Kembali ke Studio"; pass null to hide (the Hub). */
  backHref?: string | null;
  activeSection: StudioSectionKey;
  onSelectSection: (section: StudioSectionKey) => void;
  /** Optional count/dot per section, e.g. { queue: 3 }. */
  sectionBadges?: Partial<Record<StudioSectionKey, number>>;
  /** Extra block under the desktop nav (stats etc.). */
  navFooter?: ReactNode;
  children: ReactNode;
}) {
  const { t, lang } = useI18n();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const navButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const apply = () => setIsPhone(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  const closeMobileNav = useCallback((returnFocus = true) => {
    setMobileNavOpen(false);
    if (returnFocus) mobileToggleRef.current?.focus();
  }, []);

  // Drawer open (phones): focus the close button, trap Tab inside,
  // Esc closes and returns focus to the toggle (same a11y contract
  // the old Hub drawer had).
  useEffect(() => {
    if (!mobileNavOpen) return;
    mobileCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMobileNav();
        return;
      }
      if (event.key !== "Tab" || !asideRef.current) return;
      const focusables = asideRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const visible = [...focusables].filter(
        (el) => el.offsetParent !== null,
      );
      if (visible.length === 0) return;
      const first = visible[0];
      const last = visible[visible.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNavOpen, closeMobileNav]);

  const selectSection = (next: StudioSectionKey) => {
    setMobileNavOpen(false);
    onSelectSection(next);
    if (window.innerWidth < 1024) mobileToggleRef.current?.focus();
  };

  function onNavKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next =
      (index + delta + STUDIO_SECTIONS.length) % STUDIO_SECTIONS.length;
    navButtonRefs.current[next]?.focus();
  }

  const sectionLabel = (key: StudioSectionKey) => {
    const config = STUDIO_SECTIONS.find((s) => s.key === key);
    return lang === "id" ? config?.labelId : config?.labelEn;
  };
  const navLabel =
    lang === "id" ? "Bagian studio" : "Studio sections";

  return (
    <div className={studioPageClass}>
      <StudioHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {backHref && (
              <PendingLink href={backHref} className={ghostButtonClass}>
                {t.studioBackToStudio}
              </PendingLink>
            )}
            {tertiaryAction && (
              <ShellActionButton
                action={tertiaryAction}
                className={ghostButtonClass}
              />
            )}
            {secondaryAction && (
              <ShellActionButton
                action={secondaryAction}
                className={secondaryButtonClass}
              />
            )}
            {primaryAction && (
              <ShellActionButton
                action={primaryAction}
                className={primaryButtonClass}
              />
            )}
          </>
        }
      />

      {/* Phone: the active section + a labelled bar opening the
          drawer. Same decision in every studio (chips/strip were
          rejected); desktop never sees this bar. */}
      <button
        ref={mobileToggleRef}
        type="button"
        aria-label={t.studioPanelOpen}
        aria-expanded={mobileNavOpen}
        aria-controls="studio-shell-drawer"
        onClick={() => setMobileNavOpen(true)}
        className="mt-4 flex min-h-[48px] w-full items-center gap-3 rounded-lg border border-ink/15 px-4 text-left text-sm font-semibold transition hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice dark:border-white/15 dark:hover:bg-white/10 lg:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="h-5 w-5 shrink-0"
        >
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span className="min-w-0 flex-1 truncate">
          {sectionLabel(activeSection) ?? navLabel}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px] shrink-0 opacity-60"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:gap-10">
        {mobileNavOpen && (
          <button
            type="button"
            aria-label={t.studioPanelClose}
            onClick={() => closeMobileNav()}
            className="aks-fade-in fixed inset-0 z-[60] bg-navy-deeper/50 dark:bg-black/60 lg:hidden"
          />
        )}
        <aside
          ref={asideRef}
          id="studio-shell-drawer"
          inert={isPhone && !mobileNavOpen}
          aria-hidden={isPhone && !mobileNavOpen}
          className={`fixed inset-y-0 left-0 z-[61] w-72 max-w-[85vw] shrink-0 overflow-y-auto bg-white p-4 shadow-lift transition-[transform,visibility] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] dark:bg-graphite lg:sticky lg:top-20 lg:z-auto lg:w-[220px] lg:max-w-none lg:overflow-visible lg:bg-transparent lg:p-0 lg:shadow-none dark:lg:bg-transparent ${
            mobileNavOpen
              ? "visible translate-x-0"
              : "invisible -translate-x-full lg:visible"
          } lg:translate-x-0 lg:self-start`}
        >
          <div className="mb-2 flex items-center justify-between gap-2 lg:hidden">
            <span className="aks-stat-label">{navLabel}</span>
            <button
              ref={mobileCloseRef}
              type="button"
              onClick={() => closeMobileNav()}
              aria-label={t.studioPanelClose}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink/70 transition hover:bg-ink/[0.04] hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="h-5 w-5"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <nav aria-label={navLabel} className="flex flex-col gap-1">
            {STUDIO_SECTIONS.map((section, index) => {
              const isActive = activeSection === section.key;
              const badge = sectionBadges?.[section.key];
              return (
                <button
                  key={section.key}
                  ref={(el) => {
                    navButtonRefs.current[index] = el;
                  }}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => selectSection(section.key)}
                  onKeyDown={(event) => onNavKeyDown(event, index)}
                  className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3.5 text-left text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice ${
                    isActive
                      ? "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                      : "text-ink/75 hover:bg-ink/[0.03] hover:text-ink dark:text-white/75 dark:hover:bg-white/[0.05] dark:hover:text-white"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    {lang === "id" ? section.labelId : section.labelEn}
                  </span>
                  {badge !== undefined && badge > 0 && (
                    <span className="aks-badge shrink-0 tabular-nums">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          {navFooter}
        </aside>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
