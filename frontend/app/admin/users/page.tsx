"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Admin: users & roles + dangerous actions (add/delete user,
// partner, coin adjustment, suspension). Open to admin + super_admin
// (dynamic dashboard); changing roles stays super-admin only in the
// UI and the API enforces the matrix regardless. Every dangerous
// action is confirmed first; your own row and super-admin rows offer
// no delete/suspend/adjust controls.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AdminGuard,
  AdminShell,
  RoleBadge,
  adminErrorMessage,
  roleLabel,
} from "@/components/AdminUi";
import { ErrorBox, StatusBadge, SuccessBox, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/MarketplaceUi";
import {
  adminListUsers,
  adminSetUserPartner,
  adminSetUserRole,
  type AdminUser,
  type Role,
} from "@/lib/api";
import {
  adminAdjustCoins,
  adminSuspendUser,
  adminUnsuspendUser,
} from "@/lib/platformApi";
import { adminCreateUser, adminDeleteUser } from "@/lib/adminConsoleApi";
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
  const confirm = useConfirm();
  const { user: me } = useAuth();
  const isOwner = me?.role === "super_admin";
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestSeq = useRef(0);
  // Owner-only dangerous actions (separated below the table).
  const [adjustUserId, setAdjustUserId] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const adjustKeyRef = useRef<string | null>(null);
  const [suspendUserId, setSuspendUserId] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [dangerBusy, setDangerBusy] = useState<string | null>(null);
  // Add-user form (admin + super_admin).
  const [newUser, setNewUser] = useState({
    displayName: "",
    email: "",
    password: "",
    role: "reader" as "reader" | "author",
  });
  const [creating, setCreating] = useState(false);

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
    const confirmed = await confirm(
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
    const confirmed = await confirm(
      (granted ? t.admConfirmPartnerGrant : t.admConfirmPartnerRevoke).replace(
        "{name}",
        target.displayName,
      ),
    );
    if (!confirmed) return;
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

  async function onCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setActionError(null);
    setNotice(null);
    try {
      await adminCreateUser({
        email: newUser.email.trim(),
        password: newUser.password,
        display_name: newUser.displayName.trim(),
        role: newUser.role,
      });
      setNewUser({ displayName: "", email: "", password: "", role: "reader" });
      setNotice(t["admx.userAdded"]);
      await load(query);
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setCreating(false);
    }
  }

  async function onDeleteUser(target: AdminUser) {
    const confirmed = await confirm(
      t["admx.userConfirmDelete"]
        .replace("{name}", target.displayName)
        .replace("{email}", target.email),
      { destructive: true },
    );
    if (!confirmed) return;
    setBusyId(target.id);
    setActionError(null);
    setNotice(null);
    try {
      await adminDeleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setNotice(t["admx.userDeleted"]);
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setBusyId(null);
    }
  }

  /** Prefill a danger-zone form from a table row and focus it. */
  function prefillDanger(kind: "adjust" | "suspend", target: AdminUser) {
    if (kind === "adjust") setAdjustUserId(target.id);
    else setSuspendUserId(target.id);
    const field = document.getElementById(
      kind === "adjust" ? "adjust-amount" : "suspend-reason",
    );
    field?.scrollIntoView({ behavior: "smooth", block: "center" });
    field?.focus({ preventScroll: true });
  }

  const adjustAmountValue = Number(adjustAmount);
  const adjustValid =
    adjustUserId.trim() !== "" &&
    adjustUserId.trim() !== me?.id &&
    adjustAmount.trim() !== "" &&
    Number.isInteger(adjustAmountValue) &&
    adjustAmountValue !== 0 &&
    Math.abs(adjustAmountValue) <= 10000 &&
    adjustReason.trim() !== "";
  const suspendValid =
    suspendUserId.trim() !== "" &&
    suspendUserId.trim() !== me?.id &&
    suspendReason.trim().length >= 3;
  const unsuspendValid =
    suspendUserId.trim() !== "" && suspendUserId.trim() !== me?.id;

  async function onAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    if (!adjustValid) return;
    const userId = adjustUserId.trim();
    const confirmed = await confirm(
      t.admConfirmAdjust
        .replace("{userId}", userId)
        .replace("{amount}", String(adjustAmountValue)),
    );
    if (!confirmed) return;
    // One idempotency key per deliberate adjustment: a retry after a
    // network failure replays instead of double-granting.
    adjustKeyRef.current ??=
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `adj-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setDangerBusy("adjust");
    setActionError(null);
    setNotice(null);
    try {
      const result = await adminAdjustCoins({
        userId,
        amount: adjustAmountValue,
        reason: adjustReason.trim(),
        idempotencyKey: adjustKeyRef.current,
      });
      adjustKeyRef.current = null;
      setAdjustAmount("");
      setAdjustReason("");
      setNotice(t.admAdjustDone.replace("{balance}", String(result.balance)));
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setDangerBusy(null);
    }
  }

  async function onSuspend(suspend: boolean) {
    if (suspend ? !suspendValid : !unsuspendValid) return;
    const userId = suspendUserId.trim();
    const confirmed = await confirm(
      (suspend ? t.admConfirmSuspend : t.admConfirmUnsuspend).replace(
        "{userId}",
        userId,
      ),
    );
    if (!confirmed) return;
    setDangerBusy(suspend ? "suspend" : "unsuspend");
    setActionError(null);
    setNotice(null);
    try {
      if (suspend) {
        await adminSuspendUser(userId, suspendReason.trim());
        setSuspendReason("");
      } else {
        await adminUnsuspendUser(userId);
      }
      setNotice(t.admActionDone);
      await load(query);
    } catch (err) {
      setActionError(adminErrorMessage(t, err));
    } finally {
      setDangerBusy(null);
    }
  }

  return (
    <AdminShell
      active="users"
      title={t.adminUsersTitle}
      subtitle={t.adminUsersSubtitle}
    >

      <form
        onSubmit={onCreateUser}
        className="aks-card aks-card-pad mb-6 grid gap-4"
      >
        <h2 className="font-display text-lg font-bold text-navy dark:text-white">
          {t["admx.userNew"]}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass} htmlFor="user-new-name">
              {t.displayName}
            </label>
            <input
              id="user-new-name"
              className={inputClass}
              value={newUser.displayName}
              required
              autoComplete="off"
              onChange={(e) =>
                setNewUser((prev) => ({ ...prev, displayName: e.target.value }))
              }
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="user-new-email">
              {t.email}
            </label>
            <input
              id="user-new-email"
              type="email"
              className={inputClass}
              value={newUser.email}
              required
              autoComplete="off"
              onChange={(e) =>
                setNewUser((prev) => ({ ...prev, email: e.target.value }))
              }
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="user-new-password">
              {t.password}
            </label>
            <input
              id="user-new-password"
              type="password"
              className={inputClass}
              value={newUser.password}
              required
              autoComplete="new-password"
              onChange={(e) =>
                setNewUser((prev) => ({ ...prev, password: e.target.value }))
              }
            />
            <p className="mt-1 text-[13px] font-medium text-ink/55 dark:text-white/55">
              {t["admx.userPasswordHint"]}
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="user-new-role">
              {t["admx.userRole"]}
            </label>
            <select
              id="user-new-role"
              className={inputClass}
              value={newUser.role}
              onChange={(e) =>
                setNewUser((prev) => ({
                  ...prev,
                  role: e.target.value as "reader" | "author",
                }))
              }
            >
              <option value="reader">{t.roleReader}</option>
              <option value="author">{t.roleAuthor}</option>
            </select>
          </div>
        </div>
        <div>
          <button type="submit" disabled={creating} className={primaryButtonClass}>
            {creating ? t.submitting : t["admx.userAdd"]}
          </button>
        </div>
      </form>

      <form onSubmit={onSearchSubmit} className="flex flex-wrap items-end gap-3" role="search">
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
                <th scope="col" className="px-5 py-3.5">{t.admRoleColumn}</th>
                <th scope="col" className="px-5 py-3.5">{t.adminCapabilities}</th>
                <th scope="col" className="px-5 py-3.5">{t.adminJoined}</th>
                <th scope="col" className="px-5 py-3.5">{isOwner ? t.adminChangeRole : t["admx.userActions"]}</th>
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
                      <p className="mt-0.5 break-all text-xs font-medium text-ink/45 dark:text-white/45">
                        {target.id}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <span className="flex flex-wrap gap-1.5">
                        <RoleBadge role={target.role} />
                        {target.suspended && (
                          <StatusBadge label={t["admx.userSuspended"]} tone="muted" />
                        )}
                      </span>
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
                      {isSelf ? (
                        <p className="mt-2 text-xs font-bold leading-relaxed text-ink/55 dark:text-white/55">
                          {t.admSelfActionNote}
                        </p>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === target.id}
                          onClick={() => void togglePartner(target)}
                          className={`mt-2 inline-flex min-h-[44px] items-center rounded-lg px-3.5 text-xs font-extrabold transition disabled:opacity-60 ${
                            target.capabilities.includes("partner")
                              ? "border border-red-600/35 text-red-700 hover:bg-red-50 dark:border-red-400/35 dark:text-red-300 dark:hover:bg-red-500/10"
                              : "border border-ice-deep/25 text-ice-deep hover:border-ice hover:bg-ice-soft dark:border-white/20 dark:text-ice-bright dark:hover:bg-ice/15"
                          }`}
                        >
                          {target.capabilities.includes("partner")
                            ? t.adminPartnerRevoke
                            : t.adminPartnerGrant}
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 font-medium text-ink/70 dark:text-white/70">
                      {formatDate(target.createdAt, lang)}
                    </td>
                    <td className="px-5 py-4">
                      {isOwner &&
                        (locked ? (
                          <p className="text-xs font-bold text-ink/55 dark:text-white/55">
                            {isSelf ? t.adminSelfNote : t.adminSuperAdminNote}
                          </p>
                        ) : (
                          <select
                            aria-label={`${t.adminChangeRole}: ${target.displayName}`}
                            className="min-h-[44px] rounded-lg border border-ice-deep/25 bg-white px-3.5 font-bold text-navy transition hover:border-ice focus:border-ice focus:outline-none focus:ring-4 focus:ring-ice/20 disabled:opacity-60 dark:border-white/20 dark:bg-graphite dark:text-white"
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
                        ))}
                      {!locked && (
                        <span className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => prefillDanger("adjust", target)}
                            className={`${secondaryButtonClass} aks-btn-sm`}
                          >
                            {t.admAdjustCoins}
                          </button>
                          <button
                            type="button"
                            onClick={() => prefillDanger("suspend", target)}
                            className={`${secondaryButtonClass} aks-btn-sm`}
                          >
                            {target.suspended ? t.admUnsuspendSubmit : t.admSuspendSubmit}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === target.id}
                            onClick={() => void onDeleteUser(target)}
                            className="aks-btn-danger aks-btn-sm"
                          >
                            {busyId === target.id ? t.submitting : t["admx.userDelete"]}
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section
        aria-label={t.admDangerZone}
        className="mt-12 border-t-2 border-red-600/25 pt-8 dark:border-red-400/25"
      >
        <h2 className="aks-section-title">{t.admDangerZone}</h2>
        <p className="mt-1.5 max-w-2xl text-sm font-semibold leading-relaxed text-ink/65 dark:text-white/65">
          {t.admDangerHint}
        </p>

        <h3 className="mt-8 font-display text-lg font-extrabold text-navy dark:text-white">
          {t.admAdjustCoins}
        </h3>
        <p className="mt-1 max-w-2xl text-sm font-semibold leading-relaxed text-ink/65 dark:text-white/65">
          {t.admAdjustHint}
        </p>
        <form onSubmit={onAdjustSubmit} className="mt-4 grid max-w-2xl gap-4">
          <div>
            <label htmlFor="adjust-user-id" className="aks-label">
              {t.admUserId}
            </label>
            <input
              id="adjust-user-id"
              value={adjustUserId}
              onChange={(e) => setAdjustUserId(e.target.value)}
              className="aks-input"
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="adjust-amount" className="aks-label">
              {t.admAmount}
            </label>
            <input
              id="adjust-amount"
              type="number"
              step={1}
              min={-10000}
              max={10000}
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              className="aks-input"
            />
          </div>
          <div>
            <label htmlFor="adjust-reason" className="aks-label">
              {t.admReason}
            </label>
            <input
              id="adjust-reason"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="aks-input"
              maxLength={500}
            />
          </div>
          <p className="text-sm font-semibold text-ink/60 dark:text-white/60">
            {t.admAdjustInvalidHint}
          </p>
          <div>
            <button
              type="submit"
              disabled={!adjustValid || dangerBusy !== null}
              className="aks-btn-danger min-h-[44px]"
            >
              {t.admAdjustSubmit}
            </button>
          </div>
        </form>

        <h3 className="mt-10 font-display text-lg font-extrabold text-navy dark:text-white">
          {t.admSuspend}
        </h3>
        <p className="mt-1 max-w-2xl text-sm font-semibold leading-relaxed text-ink/65 dark:text-white/65">
          {t.admSuspendHint}
        </p>
        <div className="mt-4 grid max-w-2xl gap-4">
          <div>
            <label htmlFor="suspend-user-id" className="aks-label">
              {t.admUserId}
            </label>
            <input
              id="suspend-user-id"
              value={suspendUserId}
              onChange={(e) => setSuspendUserId(e.target.value)}
              className="aks-input"
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="suspend-reason" className="aks-label">
              {t.admReason}
            </label>
            <input
              id="suspend-reason"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              className="aks-input"
              maxLength={500}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={!suspendValid || dangerBusy !== null}
            onClick={() => void onSuspend(true)}
            className="aks-btn-danger min-h-[44px]"
          >
            {t.admSuspendSubmit}
          </button>
          <button
            type="button"
            disabled={!unsuspendValid || dangerBusy !== null}
            onClick={() => void onSuspend(false)}
            className="aks-btn-secondary min-h-[44px]"
          >
            {t.admUnsuspendSubmit}
          </button>
        </div>
      </section>
    </AdminShell>
  );
}

export default function AdminUsersPage() {
  return (
    <AdminGuard>
      <UsersAdmin />
    </AdminGuard>
  );
}
