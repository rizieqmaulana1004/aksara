"use client";

// Admin: users & roles (super_admin only — AdminGuard hides this from
// plain admins, and the API returns 403 for them regardless). Role
// changes are confirmed; self and existing super_admin rows are locked.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AdminGuard,
  AdminPageHeading,
  RoleBadge,
  adminErrorMessage,
  roleLabel,
} from "@/components/AdminUi";
import { ErrorBox, SuccessBox, inputClass, primaryButtonClass } from "@/components/MarketplaceUi";
import {
  adminListUsers,
  adminSetUserPartner,
  adminSetUserRole,
  type AdminUser,
  type Role,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n, type UiLanguage } from "@/lib/i18n";

type AssignableRole = Extract<Role, "reader" | "author" | "admin">;
const ASSIGNABLE_ROLES: AssignableRole[] = ["reader", "author", "admin"];

function formatDate(iso: string, lang: UiLanguage): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
  }).format(d);
}

function UsersAdmin() {
  const { t, lang } = useI18n();
  const { user: me } = useAuth();
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(
    async (q: string) => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await adminListUsers(q);
        if (seq !== requestSeq.current) return; // stale response
        setUsers(result);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setLoadError(adminErrorMessage(t, err));
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [t],
  );

  // Debounced search-as-you-type (also covers the initial load).
  useEffect(() => {
    const timer = window.setTimeout(() => void load(query), 350);
    return () => window.clearTimeout(timer);
  }, [query, load]);

  function onSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void load(query);
  }

  async function changeRole(target: AdminUser, role: AssignableRole) {
    if (role === target.role) return;
    const confirmed = window.confirm(
      t.adminConfirmRoleChange
        .replace("{name}", target.displayName)
        .replace("{role}", roleLabel(t, role)),
    );
    if (!confirmed) return; // controlled select snaps back to target.role
    setBusyId(target.id);
    setActionError(null);
    setNotice(null);
    try {
      const updated = await adminSetUserRole(target.id, role);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setNotice(
        t.adminRoleUpdated
          .replace("{name}", updated.displayName)
          .replace("{role}", roleLabel(t, updated.role)),
      );
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setBusyId(null);
    }
  }

  async function togglePartner(target: AdminUser) {
    const granted = !target.capabilities.includes("partner");
    setBusyId(target.id);
    setActionError(null);
    setNotice(null);
    try {
      const updated = await adminSetUserPartner(target.id, granted);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setNotice(t.adminPartnerUpdated.replace("{name}", updated.displayName));
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="pb-4">
      <AdminPageHeading title={t.adminUsersTitle} subtitle={t.adminUsersSubtitle} backHref="/admin" />

      <form onSubmit={onSearchSubmit} className="mt-6 flex flex-wrap items-end gap-3" role="search">
        <label className="min-w-[220px] flex-1">
          <span className="sr-only">{t.adminSearchUsers}</span>
          <input
            className={`${inputClass} mt-0`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.adminSearchUsers}
          />
        </label>
        <button type="submit" className={primaryButtonClass}>
          {t.adminSearch}
        </button>
      </form>

      {notice && <SuccessBox message={notice} />}
      {actionError && <ErrorBox message={actionError} />}

      {loading && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true">
          <div className="aks-skeleton h-20" />
          <div className="aks-skeleton h-20" />
          <div className="aks-skeleton h-20" />
        </div>
      )}

      {!loading && loadError && (
        <ErrorBox message={`${t.adminUsersLoadError} ${loadError}`} onRetry={() => void load(query)} />
      )}

      {!loading && !loadError && users.length === 0 && (
        <div className="aks-card mt-6 px-6 py-14 text-center">
          <p aria-hidden="true" className="font-display text-5xl text-navy/25 dark:text-white/25">
            ◎
          </p>
          <p className="mt-3 font-semibold text-ink/60 dark:text-white/60">{t.adminUsersEmpty}</p>
        </div>
      )}

      {!loading && users.length > 0 && (
        <div className="aks-card mt-6 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-ice-deep/15 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ice-deep dark:border-white/10 dark:text-ice-bright">
                <th scope="col" className="px-5 py-3.5">{t.displayName}</th>
                <th scope="col" className="px-5 py-3.5">{t.role}</th>
                <th scope="col" className="px-5 py-3.5">{t.adminCapabilities}</th>
                <th scope="col" className="px-5 py-3.5">{t.adminJoined}</th>
                <th scope="col" className="px-5 py-3.5">{t.adminChangeRole}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((target) => {
                const isSelf = me !== null && target.id === me.id;
                const isSuperAdmin = target.role === "super_admin";
                const locked = isSelf || isSuperAdmin;
                return (
                  <tr
                    key={target.id}
                    className="border-b border-ice-deep/10 align-top last:border-0 dark:border-white/10"
                  >
                    <td className="px-5 py-4">
                      <p className="font-display text-base font-bold text-navy dark:text-white">
                        {target.displayName}
                      </p>
                      <p className="mt-0.5 break-all font-medium text-ink/60 dark:text-white/60">
                        {target.email}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <RoleBadge role={target.role} />
                    </td>
                    <td className="px-5 py-4">
                      {target.capabilities.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5">
                          {target.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="rounded-full bg-ice-soft px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-ice-deep ring-1 ring-ice/35 dark:bg-ice/15 dark:text-ice-bright"
                            >
                              {cap}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="font-medium text-ink/45 dark:text-white/45">
                          {t.adminNoCapabilities}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyId === target.id}
                        onClick={() => void togglePartner(target)}
                        className="mt-2 inline-flex min-h-[36px] items-center rounded-full border border-ice-deep/25 px-3 text-xs font-extrabold text-ice-deep transition hover:border-ice hover:bg-ice-soft disabled:opacity-60 dark:border-white/20 dark:text-ice-bright dark:hover:bg-ice/15"
                      >
                        {target.capabilities.includes("partner")
                          ? t.adminPartnerRevoke
                          : t.adminPartnerGrant}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 font-medium text-ink/70 dark:text-white/70">
                      {formatDate(target.createdAt, lang)}
                    </td>
                    <td className="px-5 py-4">
                      {locked ? (
                        <p className="text-xs font-bold text-ink/55 dark:text-white/55">
                          {isSelf ? t.adminSelfNote : t.adminSuperAdminNote}
                        </p>
                      ) : (
                        <select
                          aria-label={`${t.adminChangeRole}: ${target.displayName}`}
                          className="min-h-[44px] rounded-full border border-ice-deep/25 bg-white px-3.5 font-bold text-navy shadow-sm transition hover:border-ice focus:border-ice focus:outline-none focus:ring-4 focus:ring-ice/20 disabled:opacity-60 dark:border-white/20 dark:bg-graphite dark:text-white"
                          value={target.role}
                          disabled={busyId === target.id}
                          onChange={(e) =>
                            void changeRole(target, e.target.value as AssignableRole)
                          }
                        >
                          {ASSIGNABLE_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {roleLabel(t, role)}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <AdminGuard requireSuperAdmin>
      <UsersAdmin />
    </AdminGuard>
  );
}
