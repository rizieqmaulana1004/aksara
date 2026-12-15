"use client";

// Shared admin UI: one full-width shell for every /admin surface
// client-side role guard (UX only — the API enforces the employee /
// owner permission matrix on every endpoint), role badges, and
// localized admin error messages. Flat ice blue / graphite, no
// gradients, glow, or glass.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, isAdminRole, type Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { ErrorBox, errorCode, primaryButtonClass, secondaryButtonClass } from "@/components/MarketplaceUi";
import { humanizeKey } from "@/lib/apiShape";

export function roleLabel(t: Dict, role: Role): string {
  switch (role) {
    case "author":
      return t.roleAuthor;
    case "admin":
      return t.roleAdmin;
    case "super_admin":
      return t.roleSuperAdmin;
    default:
      return t.roleReader;
  }
}

export type AdminBadgeTone = "green" | "navy" | "ice" | "red" | "muted";

const ADMIN_BADGE_TONES: Record<AdminBadgeTone, string> = {
  green:
    "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200",
  navy: "bg-ice-soft text-navy dark:bg-white/10 dark:text-white",
  ice: "bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright",
  red: "bg-danger-soft text-danger dark:bg-danger/15 dark:text-danger-bright",
  muted: "bg-ink/[0.06] text-ink/60 dark:bg-white/[0.08] dark:text-white/60",
};

/** Compact console badge (.aks-badge): small, flat, no ring box. */
export function AdminBadge({
  label,
  tone,
}: {
  label: string;
  tone: AdminBadgeTone;
}) {
  return (
    <span className={`aks-badge shrink-0 whitespace-nowrap ${ADMIN_BADGE_TONES[tone]}`}>
      {label}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  const { t } = useI18n();
  const tone: AdminBadgeTone =
    role === "super_admin" ? "ice" : role === "admin" ? "navy" : role === "author" ? "green" : "muted";
  return <AdminBadge label={roleLabel(t, role)} tone={tone} />;
}

/**
 * Simple user classification (Maulana 2026-12-15): Pembaca vs
 * Creator — a writer who also edits/narrates is one Creator with
 * capability badges, not one ambiguous role. Staff stay
 * Admin/Super Admin.
 */
export function classificationLabel(
  t: Dict,
  classification: string,
): string {
  switch (classification) {
    case "creator":
      return t.admClassCreator;
    case "admin":
      return t.roleAdmin;
    case "super_admin":
      return t.roleSuperAdmin;
    default:
      return t.admClassReader;
  }
}

export function ClassificationBadge({
  classification,
}: {
  classification: string;
}) {
  const { t } = useI18n();
  const tone: AdminBadgeTone =
    classification === "super_admin"
      ? "ice"
      : classification === "admin"
        ? "navy"
        : classification === "creator"
          ? "green"
          : "muted";
  return (
    <AdminBadge label={classificationLabel(t, classification)} tone={tone} />
  );
}

/** Localized creator-capability badge label (activity-derived). */
export function capabilityLabel(
  t: Dict,
  capability: string,
  lang: UiLanguage = "id",
): string {
  switch (capability) {
    case "author":
      return t.admCapAuthor;
    case "editor":
      return t.admCapEditor;
    case "translator":
      return t.admCapTranslator;
    case "illustrator":
      return t.admCapIllustrator;
    case "voice_over":
      return t.admCapVoiceOver;
    case "partner":
      return t.admCapPartner;
    default:
      return humanizeKey(capability, lang);
  }
}

/** Human-readable, localized message for an admin API failure. */
export function adminErrorMessage(t: Dict, err: unknown): string {
  const code = errorCode(err);
  if (code === null) {
    return err instanceof ApiError ? t.errGeneric : t.errApiDown;
  }
  switch (code) {
    case "cannot_change_own_role":
      return t.errCannotChangeOwnRole;
    case "cannot_adjust_own_coins":
      return t.admErrAdjustSelf;
    case "cannot_suspend_self":
      return t.admErrSuspendSelf;
    case "cannot_change_own_partner":
      return t.admErrPartnerSelf;
    case "facet_has_tags":
      return t["admx.taxErrFacetHasTags"];
    case "tag_in_use":
      return t["admx.taxErrTagInUse"];
    case "invalid_role":
      return t.errInvalidRole;
    case "forbidden":
      return t.errForbidden;
    case "unauthorized":
    case "no_refresh_token":
    case "invalid_token":
      return t.errUnauthorized;
    case "not_found":
      return t.errNotFound;
    default:
      if (code.startsWith("invalid") || code.startsWith("validation")) {
        return `${t.errValidation} (${code})`;
      }
      return `${t.errGeneric} (${code})`;
  }
}


/** Shared date formatting for admin lists. */
export function formatAdminDate(iso: string, lang: UiLanguage): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Honest section-level error: 403 / 404 get plain explanations. */
export function AdminSectionError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  if (error instanceof ApiError && error.status === 403) {
    return (
      <p
        role="alert"
        className="mt-6 border-l-2 border-coin bg-coin-soft/60 px-3.5 py-2.5 text-sm font-semibold leading-6 text-ink dark:border-coin-bright dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.forbiddenSection"]}
      </p>
    );
  }
  if (error instanceof ApiError && error.status === 404) {
    return (
      <p
        role="alert"
        className="mt-6 border-l-2 border-coin bg-coin-soft/60 px-3.5 py-2.5 text-sm font-semibold leading-6 text-ink dark:border-coin-bright dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.apiUnavailable"].replace("{code}", `404 ${error.code}`)}
      </p>
    );
  }
  return (
    <ErrorBox
      message={`${t["admx.loadError"]} ${adminErrorMessage(t, error)}`}
      onRetry={onRetry}
    />
  );
}

export function AdminEmptyNote({ text }: { text: string }) {
  return (
    <div className="aks-empty mt-4">
      <p className="aks-empty-title">{text}</p>
    </div>
  );
}

export function AdminLoadingRows() {
  return (
    <div
      aria-busy="true"
      className="mt-4 divide-y divide-ink/[0.07] border-y border-ink/10 dark:divide-white/[0.07] dark:border-white/10"
    >
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-4 py-3.5">
          <div className="aks-skeleton h-4 w-40 max-w-[40%]" />
          <div className="aks-skeleton h-4 w-24 max-w-[25%]" />
          <div className="aks-skeleton ml-auto h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/**
 * Bounded list rendering for long console pages (audit HP:
 * taxonomy ±12.900px, audit log ±6.000px). Shows `pageSize` rows,
 * then an explicit "show more" — never an unbounded stack.
 * Phones start at 10 rows (stacked table rows / cards are tall
 * there, so 20-25 rows is already a very long page); the clamp
 * runs after mount so SSR/hydration markup still matches, and it
 * never shrinks a list the admin already expanded.
 */
export function useVisibleCount(pageSize = 25) {
  const mobilePageSize = Math.min(pageSize, 10);
  const [step, setStep] = useState(pageSize);
  const [visible, setVisible] = useState(pageSize);
  const expandedRef = useRef(false);
  useEffect(() => {
    if (
      !expandedRef.current &&
      window.matchMedia("(max-width: 639px)").matches
    ) {
      setStep(mobilePageSize);
      setVisible(mobilePageSize);
    }
  }, [mobilePageSize]);
  return {
    visible,
    showMore: () => {
      expandedRef.current = true;
      setVisible((count) => count + step);
    },
    reset: () => {
      expandedRef.current = false;
      setVisible(step);
    },
  };
}

/**
 * Controlled-scroll wrapper for every console table. On phones the
 * table itself stacks into ruled rows (.aks-admin-table in
 * globals.css, data-label per cell), so this only ever scrolls
 * sideways for genuinely unbreakable content — columns are never
 * silently clipped by the page's overflow-x: clip (audit HP:
 * console tables cut off at 390px with actions unreachable).
 */
export function AdminTableWrap({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`max-w-full overflow-x-auto overscroll-x-contain ${className}`}
    >
      {children}
    </div>
  );
}

export function AdminShowMore({
  total,
  visible,
  onShowMore,
}: {
  total: number;
  visible: number;
  onShowMore: () => void;
}) {
  const { lang } = useI18n();
  if (visible >= total) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" onClick={onShowMore} className={secondaryButtonClass}>
        {lang === "id" ? "Tampilkan Lebih Banyak" : "Show More"}
      </button>
      <span className="aks-meta">
        {`${Math.min(visible, total)}/${total}`}
      </span>
    </div>
  );
}

/** Plain note for owner-only sections opened by an employee. */
export function SuperOnlyNote() {
  const { t } = useI18n();
  return (
    <p
      role="note"
      className="mt-2 border-l-2 border-coin bg-coin-soft/60 px-3.5 py-2.5 text-sm font-semibold leading-6 text-ink dark:border-coin-bright dark:bg-coin/10 dark:text-coin-bright"
    >
      {t["admx.superOnlyNote"]}
    </p>
  );
}

function AdminLoading() {
  const { t } = useI18n();
  return (
    <div className="py-10" aria-busy="true">
      <p className="aks-kicker">{t.navAdmin}</p>
      <p className="aks-meta mt-2 font-semibold">{t.adminLoading}</p>
      <AdminLoadingRows />
    </div>
  );
}

function AdminForbidden({
  loggedIn,
  ownerOnly = false,
}: {
  loggedIn: boolean;
  /** Employee hit an owner-only route: say so plainly, offer operations. */
  ownerOnly?: boolean;
}) {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <div className="aks-empty mx-auto my-14 max-w-md">
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-ice-deep dark:text-ice-bright"
      >
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <p className="aks-empty-title mt-3">{t.adminForbiddenTitle}</p>
      <p className="aks-empty-sub">
        {ownerOnly ? t.admOwnerOnlyNote : t.adminForbiddenBody}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {!loggedIn && (
          <Link
            href={`/login?next=${encodeURIComponent(pathname)}`}
            className={primaryButtonClass}
          >
            {t.login}
          </Link>
        )}
        {ownerOnly && (
          <Link href="/admin/operations?section=overview" className={primaryButtonClass}>
            {t.admBackToOperations}
          </Link>
        )}
        <Link
          href="/"
          className={secondaryButtonClass}
        >
          {t.backHome}
        </Link>
      </div>
    </div>
  );
}

/**
 * Renders children only for admin/super_admin (or super_admin alone with
 * requireSuperAdmin). While auth resolves, shows a loading state; anyone
 * else gets a clean forbidden card. This is UX only — never rely on it
 * for security, the API checks the role server-side.
 */
export function AdminGuard({
  requireSuperAdmin = false,
  children,
}: {
  requireSuperAdmin?: boolean;
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) return <AdminLoading />;
  const allowed = requireSuperAdmin
    ? user?.role === "super_admin"
    : isAdminRole(user?.role);
  if (!allowed) {
    return (
      <AdminForbidden
        loggedIn={Boolean(user)}
        ownerOnly={requireSuperAdmin && user?.role === "admin"}
      />
    );
  }
  return <>{children}</>;
}

export type AdminSection =
  | "dashboard"
  | "overview"
  | "reports"
  | "disputes"
  | "holds"
  | "moderation"
  | "anti-abuse"
  | "plagiarism"
  | "taxonomy"
  | "hero"
  | "packages"
  | "rates"
  | "coin-events"
  | "payouts"
  | "finance"
  | "coin-orders"
  | "ledger"
  | "payment"
  | "integrations"
  | "admins"
  | "users"
  | "audit";

export type AdminNavItem = { section: AdminSection; href: string; label: string };
export type AdminNavGroupKey =
  | "overview"
  | "moderation"
  | "catalog"
  | "coins"
  | "finance"
  | "system";
export type AdminNavGroup = {
  key: AdminNavGroupKey;
  label: string;
  items: AdminNavItem[];
};

/**
 * The full grouped admin navigation. Rendered ONLY in the main app
 * sidebar (logo drawer) for staff — the console itself has no inner
 * sidebar, so its content runs full width (Maulana, 2026-12-15).
 * Employees never see owner-only entries; the API enforces the
 * permission matrix regardless. Dynamic dashboard:
 * users/taxonomy/payouts are open to admins too; integrations and
 * admin permissions stay super-admin only, as do
 * finance/orders/ledger.
 */
export function adminNavGroups(t: Dict, isOwner: boolean): AdminNavGroup[] {
  return [
    {
      key: "overview",
      label: t["admx.groupOverview"],
      items: [
        { section: "dashboard", href: "/admin", label: t["admx.dashboard"] },
        {
          section: "overview",
          href: "/admin/operations?section=overview",
          label: t.admOverview,
        },
      ],
    },
    {
      key: "moderation",
      label: t["admx.groupModeration"],
      items: [
        {
          section: "reports",
          href: "/admin/operations?section=reports",
          label: t.admNavReports,
        },
        {
          section: "disputes",
          href: "/admin/operations?section=disputes",
          label: t.admDisputes,
        },
        {
          section: "holds",
          href: "/admin/operations?section=holds",
          label: t.admNavHoldsFlags,
        },
        {
          section: "moderation",
          href: "/admin?section=moderation",
          label: t["admx.navModeration"],
        },
        {
          section: "anti-abuse",
          href: "/admin?section=anti-abuse",
          label: t["admx.navAntiAbuse"],
        },
        {
          // Own route (like /admin/users): the case detail +
          // decision form is a full page, not a dashboard tab.
          section: "plagiarism",
          href: "/admin/plagiarism",
          label: t["plag.nav"],
        },
      ],
    },
    {
      key: "catalog",
      label: t["admx.groupCatalog"],
      items: [
        {
          section: "taxonomy",
          href: "/admin?section=taxonomy",
          label: t["admx.navTaxonomy"],
        },
        { section: "hero", href: "/admin/hero", label: t.adminHeroCardTitle },
      ],
    },
    {
      key: "coins",
      label: t["admx.groupCoins"],
      items: [
        {
          section: "packages",
          href: "/admin?section=packages",
          label: t["admx.navPackages"],
        },
        {
          section: "rates",
          href: "/admin?section=rates",
          label: t["admx.navRates"],
        },
        {
          section: "coin-events",
          href: "/admin?section=coin-events",
          label: t["admx.navEvents"],
        },
      ],
    },
    {
      key: "finance",
      label: t["admx.groupFinance"],
      items: [
        {
          section: "payouts",
          href: "/admin?section=payouts",
          label: t["admx.navPayouts"],
        },
        ...(isOwner
          ? [
              {
                section: "finance" as AdminSection,
                href: "/admin?section=finance",
                label: t["admx.navFinance"],
              },
              {
                section: "coin-orders" as AdminSection,
                href: "/admin?section=coin-orders",
                label: t["admx.navOrders"],
              },
              {
                section: "ledger" as AdminSection,
                href: "/admin?section=ledger",
                label: t["admx.navLedger"],
              },
            ]
          : []),
      ],
    },
    {
      key: "system",
      label: t["admx.groupSystem"],
      items: [
        // Payment gateway config is owner-only server-side
        // (payment_config_manage): employees never see the entry.
        ...(isOwner
          ? [
              {
                section: "payment" as AdminSection,
                href: "/admin?section=payment",
                label: t["admx.navPayment"],
              },
              {
                section: "integrations" as AdminSection,
                href: "/admin?section=integrations",
                label: t["admx.navIntegrations"],
              },
              {
                section: "admins" as AdminSection,
                href: "/admin?section=admins",
                label: t["admx.navAdmins"],
              },
            ]
          : []),
        {
          section: "users",
          href: "/admin/users",
          label: t.adminUsersCardTitle,
        },
        {
          section: "audit",
          href: "/admin/operations?section=audit",
          label: t.admAuditLog,
        },
      ],
    },
  ];
}

/**
 * One shell for the whole admin area: header + full-width content.
 * Navigation lives in the main sidebar (see adminNavGroups); there
 * is deliberately no inner admin sidebar.
 */
export function AdminShell({
  title,
  subtitle,
  children,
}: {
  active?: AdminSection;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <div className="pb-10 [&_a]:min-h-[44px] [&_button]:min-h-[44px] [&_input:not([type=checkbox]):not([type=radio])]:min-h-[44px] [&_select]:min-h-[44px] [&_input[type=checkbox]]:h-5 [&_input[type=checkbox]]:w-5 [&_input[type=radio]]:h-5 [&_input[type=radio]]:w-5">
      <div className="mt-8 border-b border-ink/10 pb-5 dark:border-white/10">
        <p className="aks-kicker">{t.navAdmin}</p>
        <h1 className="aks-page-title mt-1.5">{title}</h1>
        <p className="aks-page-sub">{subtitle}</p>
        {user && (
          <p className="aks-meta mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <span className="font-semibold text-ink/75 dark:text-white/75">
              {user.displayName}
            </span>
            <span aria-hidden="true" className="text-ink/30 dark:text-white/30">
              {" · "}
            </span>
            <span className="max-w-[16rem] truncate" title={user.email}>
              {user.email}
            </span>
            <span aria-hidden="true" className="text-ink/30 dark:text-white/30">
              {" · "}
            </span>
            <span>{`${t.adminYourRole}: `}</span>
            <RoleBadge role={user.role} />
          </p>
        )}
      </div>
      <div className="mt-6 min-w-0">{children}</div>
    </div>
  );
}
