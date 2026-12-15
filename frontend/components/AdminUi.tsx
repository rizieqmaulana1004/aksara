"use client";

// Shared admin UI: one side-panel shell for every /admin surface,
// client-side role guard (UX only — the API enforces the employee /
// owner permission matrix on every endpoint), role badges, and
// localized admin error messages. Flat ice blue / graphite, no
// gradients, glow, or glass.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ApiError, isAdminRole, type Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n, type Dict, type UiLanguage } from "@/lib/i18n";
import { ErrorBox, StatusBadge, errorCode, primaryButtonClass, secondaryButtonClass } from "@/components/MarketplaceUi";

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

export function RoleBadge({ role }: { role: Role }) {
  const { t } = useI18n();
  const tone =
    role === "super_admin" ? "ice" : role === "admin" ? "navy" : role === "author" ? "green" : "muted";
  return <StatusBadge label={roleLabel(t, role)} tone={tone} />;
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
        className="mt-6 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.forbiddenSection"]}
      </p>
    );
  }
  if (error instanceof ApiError && error.status === 404) {
    return (
      <p
        role="alert"
        className="mt-6 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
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
    <p className="border-t border-ice-deep/15 py-5 font-reader text-[17px] italic text-ink/60 dark:border-white/10 dark:text-white/60">
      {text}
    </p>
  );
}

export function AdminLoadingRows() {
  return (
    <div aria-busy="true" className="mt-5 grid gap-3">
      <div className="aks-skeleton h-16" />
      <div className="aks-skeleton h-16" />
    </div>
  );
}

/** Plain note for owner-only sections opened by an employee. */
export function SuperOnlyNote() {
  const { t } = useI18n();
  return (
    <p
      role="note"
      className="mt-2 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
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
      <p className="mt-2 font-semibold text-ink/65 dark:text-white/65">{t.adminLoading}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="aks-skeleton h-36" />
        <div className="aks-skeleton h-36" />
      </div>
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
    <div className="aks-card mx-auto my-14 max-w-md px-6 py-14 text-center">
      <p aria-hidden="true" className="font-display text-5xl text-ice-deep dark:text-ice-bright">
        ⚿
      </p>
      <p className="aks-section-title mt-4">{t.adminForbiddenTitle}</p>
      <p className="mt-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
        {ownerOnly ? t.admOwnerOnlyNote : t.adminForbiddenBody}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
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
          className={`${secondaryButtonClass} min-h-[44px]`}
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

/**
 * One shell for the whole admin area: sticky side panel on desktop,
 * horizontal bar on mobile, exactly one section visible at a time and
 * the section lives in the URL. Employees never see owner-only
 * entries (the API refuses them regardless).
 */
export function AdminShell({
  active,
  title,
  subtitle,
  children,
}: {
  active: AdminSection;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const isOwner = user?.role === "super_admin";
  // Grouped nav: console entries read as tidy groups instead of one
  // long list; owner-only entries never render for employees.
  type NavItem = { section: AdminSection; href: string; label: string };
  // Dynamic dashboard: users/taxonomy/payouts are open to admins too;
  // integrations and admin permissions stay super-admin only, as do
  // finance/orders/ledger. The API enforces all of it regardless.
  const groups: { label: string; items: NavItem[] }[] = [
    {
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
      ],
    },
    {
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
      label: t["admx.groupSystem"],
      items: [
        {
          section: "payment",
          href: "/admin?section=payment",
          label: t["admx.navPayment"],
        },
        ...(isOwner
          ? [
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
  return (
    <div className="pb-6">
      <div className="mt-10">
        <p className="aks-kicker">{t.navAdmin}</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-ink/75 dark:text-white/75">{subtitle}</p>
        {user && (
          <p className="mt-4 flex flex-wrap items-center gap-2.5 text-sm font-semibold text-ink/75 dark:text-white/75">
            <span>
              {user.displayName} · {user.email}
            </span>
            <span aria-hidden="true" className="text-ink/35 dark:text-white/35">
              |
            </span>
            <span>{t.adminYourRole}:</span>
            <RoleBadge role={user.role} />
          </p>
        )}
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <nav
          aria-label={t.admNavLabel}
          className="lg:sticky lg:top-24 lg:self-start"
        >
          {groups.map((group) => (
            <div key={group.label} className="mb-4 last:mb-0">
              <h2 className="px-3.5 pb-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink/45 dark:text-white/45">
                {group.label}
              </h2>
              <ul className="flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap">
                {group.items.map((item) => {
                  const current = item.section === active;
                  return (
                    <li key={item.section}>
                      <Link
                        href={item.href}
                        aria-current={current ? "page" : undefined}
                        className={`flex min-h-[44px] items-center whitespace-nowrap rounded-lg px-3.5 text-sm transition lg:whitespace-normal ${
                          current
                            ? "bg-ice-soft font-extrabold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                            : "font-semibold text-ink/70 hover:bg-ice-soft/60 hover:text-ice-deep dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-ice-bright"
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
