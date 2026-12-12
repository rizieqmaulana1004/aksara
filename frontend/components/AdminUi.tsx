"use client";

// Shared admin UI: client-side role guard (UX only — the API enforces
// admin|super_admin on every /admin endpoint), role badges, and localized
// admin error messages. Flat ice blue / graphite, no gradients.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ApiError, isAdminRole, type Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n, type Dict } from "@/lib/i18n";
import { StatusBadge, errorCode, primaryButtonClass, secondaryButtonClass } from "@/components/MarketplaceUi";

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

function AdminLoading() {
  const { t } = useI18n();
  return (
    <div className="animate-fade-up py-10" aria-busy="true">
      <p className="aks-kicker">{t.navAdmin}</p>
      <p className="mt-2 font-semibold text-ink/65 dark:text-white/65">{t.adminLoading}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="aks-skeleton h-36" />
        <div className="aks-skeleton h-36" />
      </div>
    </div>
  );
}

function AdminForbidden({ loggedIn }: { loggedIn: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <div className="aks-card mx-auto my-14 max-w-md px-6 py-14 text-center">
      <p aria-hidden="true" className="font-display text-5xl text-ice-deep dark:text-ice-bright">
        ⚿
      </p>
      <p className="aks-section-title mt-4">{t.adminForbiddenTitle}</p>
      <p className="mt-2 text-sm leading-relaxed text-ink/70 dark:text-white/70">
        {t.adminForbiddenBody}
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
        <Link href="/" className={secondaryButtonClass}>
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
  if (!allowed) return <AdminForbidden loggedIn={Boolean(user)} />;
  return <>{children}</>;
}

export function AdminPageHeading({
  title,
  subtitle,
  backHref,
}: {
  title: string;
  subtitle: string;
  backHref?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="mt-10">
      {backHref && (
        <Link
          href={backHref}
          className="text-sm font-extrabold text-ice-deep dark:text-ice-bright hover:underline"
        >
          ← {t.adminBackToDashboard}
        </Link>
      )}
      <p className="aks-kicker mt-3">{t.navAdmin}</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-navy dark:text-white sm:text-4xl">
        {title}
      </h1>
      <p className="mt-2 max-w-2xl text-ink/75 dark:text-white/75">{subtitle}</p>
    </div>
  );
}
