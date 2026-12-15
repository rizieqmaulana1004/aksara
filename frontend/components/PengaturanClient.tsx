"use client";

// /pengaturan — account settings: display name, email, password.
// Endpoints (backend): PATCH /api/v1/me/profile,
// PATCH /api/v1/me/email, POST /api/v1/me/change-password.
// Coded defensively: every form has its own pending/success/error
// state, a 404/501 reads as "not available on the server yet"
// instead of a raw failure, and the local session user is refreshed
// from the response when it carries one (fetchMe as fallback).

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ApiError,
  authFetch,
  fetchMe,
  resendVerification,
  toRole,
  type User,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n, type UiLanguage } from "@/lib/i18n";
import { ThemeToggle } from "@/components/ThemeToggle";

type FormState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

const IDLE: FormState = { kind: "idle" };

/** Pull a User out of whatever shape the endpoint returned, if any. */
function userFromResponse(data: unknown, fallback: User): User | null {
  if (!data || typeof data !== "object") return null;
  const root = data as Record<string, unknown>;
  const raw =
    root.user && typeof root.user === "object"
      ? (root.user as Record<string, unknown>)
      : root;
  const displayName =
    typeof raw.display_name === "string"
      ? raw.display_name
      : typeof raw.displayName === "string"
        ? raw.displayName
        : null;
  const email = typeof raw.email === "string" ? raw.email : null;
  if (displayName === null && email === null) return null;
  return {
    ...fallback,
    displayName: displayName ?? fallback.displayName,
    email: email ?? fallback.email,
    role:
      typeof raw.role === "string" ? toRole(raw.role) : fallback.role,
    roles: Array.isArray(raw.roles)
      ? raw.roles.filter((r): r is string => typeof r === "string")
      : fallback.roles,
    emailVerified:
      typeof raw.email_verified === "boolean"
        ? raw.email_verified
        : typeof raw.emailVerified === "boolean"
          ? raw.emailVerified
          : fallback.emailVerified,
    preferredLanguage:
      raw.preferred_language === "en" || raw.preferredLanguage === "en"
        ? "en"
        : raw.preferred_language === "id" || raw.preferredLanguage === "id"
          ? "id"
          : fallback.preferredLanguage,
  };
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t border-ice-deep/15 py-8 dark:border-white/10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16">
      <div>
        <h2 className="font-reader text-[23px] font-semibold leading-tight text-ink dark:text-white">
          {title}
        </h2>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink/65 dark:text-white/65">
          {hint}
        </p>
      </div>
      <div className="max-w-md">{children}</div>
    </section>
  );
}

function StateNote({ state }: { state: FormState }) {
  if (state.kind === "success") {
    return (
      <p
        role="status"
        className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
      >
        {state.message}
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p
        role="alert"
        className="mt-3 rounded-lg border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger dark:border-danger-bright/30 dark:bg-danger/10 dark:text-danger-bright"
      >
        {state.message}
      </p>
    );
  }
  return null;
}

export function PengaturanClient() {
  const { t, lang, setLang } = useI18n();
  const id = lang === "id";
  const { user, loading, updateUser } = useAuth();
  useEffect(() => {
    document.title = `${t.tabSettings} — Novelovia`;
  }, [t]);

  const [displayName, setDisplayName] = useState("");
  const [profileState, setProfileState] = useState<FormState>(IDLE);

  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailState, setEmailState] = useState<FormState>(IDLE);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordState, setPasswordState] = useState<FormState>(IDLE);
  const [verifyState, setVerifyState] = useState<FormState>(IDLE);
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);

  // Seed the forms from the session once it resolves (and re-seed if
  // the account changes under us).
  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setEmail(user.email);
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const errorMessage = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.status === 404 || err.status === 501) {
        return id
          ? "Fitur ini belum tersedia di server. Coba lagi nanti ya."
          : "This feature is not available on the server yet. Please try again later.";
      }
      const code =
        typeof err.data.error === "string" ? err.data.error : "";
      if (
        code.includes("password") ||
        err.status === 401 ||
        err.status === 403
      ) {
        return id
          ? "Kata sandi saat ini salah. Periksa lagi ya."
          : "Your current password is incorrect. Please check it.";
      }
      if (code.includes("email") && (err.status === 409 || code.includes("taken") || code.includes("exists"))) {
        return id
          ? "Email itu sudah dipakai akun lain."
          : "That email is already used by another account.";
      }
      if (err.status === 400 || err.status === 422) {
        return id
          ? "Data yang dikirim tidak valid. Periksa isianmu."
          : "The submitted data is invalid. Please check your input.";
      }
    }
    return id
      ? "Gagal menyimpan. Periksa koneksimu lalu coba lagi."
      : "Could not save. Check your connection and try again.";
  };

  /** Refresh the session user from a mutation response, best effort. */
  const syncUser = async (data: unknown, patch: Partial<User>) => {
    if (!user) return;
    const fromResponse = userFromResponse(data, user);
    if (fromResponse) {
      updateUser(fromResponse);
      return;
    }
    try {
      updateUser(await fetchMe());
    } catch {
      // Endpoint succeeded but /me did not: keep the UI honest by
      // applying just the change the user made.
      updateUser({ ...user, ...patch });
    }
  };

  const submitProfile = async (e: FormEvent) => {
    e.preventDefault();
    const name = displayName.trim();
    if (!user || name.length < 2) {
      setProfileState({
        kind: "error",
        message: id
          ? "Nama tampilan minimal 2 karakter."
          : "Display name needs at least 2 characters.",
      });
      return;
    }
    setProfileState({ kind: "pending" });
    try {
      const data = await authFetch<unknown>("/api/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({ display_name: name }),
      });
      await syncUser(data, { displayName: name });
      setProfileState({
        kind: "success",
        message: id ? "Nama tampilan tersimpan." : "Display name saved.",
      });
    } catch (err) {
      setProfileState({ kind: "error", message: errorMessage(err) });
    }
  };

  const submitEmail = async (e: FormEvent) => {
    e.preventDefault();
    const next = email.trim();
    if (!user || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      setEmailState({
        kind: "error",
        message: id ? "Alamat email tidak valid." : "That email address is invalid.",
      });
      return;
    }
    if (next === user.email) {
      setEmailState({
        kind: "error",
        message: id
          ? "Email baru sama dengan email saat ini."
          : "The new email is the same as your current one.",
      });
      return;
    }
    setEmailState({ kind: "pending" });
    try {
      const data = await authFetch<unknown>("/api/v1/me/email", {
        method: "PATCH",
        body: JSON.stringify({ email: next, current_password: emailPassword }),
      });
      await syncUser(data, { email: next });
      setEmailPassword("");
      setEmailState({
        kind: "success",
        message: id
          ? "Email tersimpan. Pakai email baru ini untuk masuk berikutnya."
          : "Email saved. Use this new email the next time you sign in.",
      });
    } catch (err) {
      setEmailState({ kind: "error", message: errorMessage(err) });
    }
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPasswordState({
        kind: "error",
        message: id
          ? "Kata sandi baru minimal 8 karakter."
          : "New password needs at least 8 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordState({
        kind: "error",
        message: id
          ? "Konfirmasi kata sandi tidak sama."
          : "Password confirmation does not match.",
      });
      return;
    }
    setPasswordState({ kind: "pending" });
    try {
      await authFetch<unknown>("/api/v1/me/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordState({
        kind: "success",
        message: id
          ? "Kata sandi diganti. Sesi lain mungkin diminta masuk ulang."
          : "Password changed. Other sessions may be asked to sign in again.",
      });
    } catch (err) {
      setPasswordState({ kind: "error", message: errorMessage(err) });
    }
  };

  if (loading) {
    return (
      <div role="status" aria-label={t.settingsLoading} className="py-10">
        <p className="text-sm font-bold text-ink/60 dark:text-white/60">
          {id ? "Memuat pengaturan…" : "Loading settings…"}
        </p>
        <div aria-hidden="true" className="mt-6 max-w-md space-y-3">
          <div className="aks-skeleton h-6 w-2/5" />
          <div className="aks-skeleton h-11 w-full" />
          <div className="aks-skeleton h-11 w-full" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto my-16 max-w-md border-y-2 border-ice-deep/70 py-10 text-center dark:border-ice-bright/60">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy dark:text-white">
          {id ? "Pengaturan Akun" : "Account Settings"}
        </h1>
        <p className="mt-2 leading-relaxed text-ink/65 dark:text-white/65">
          {id
            ? "Masuk dulu untuk mengubah nama tampilan, email, dan kata sandimu."
            : "Sign in first to change your display name, email, and password."}
        </p>
        <Link href="/login?next=%2Fpengaturan" className="aks-btn-primary mt-6">
          {id ? "Masuk" : "Log in"}
        </Link>
      </div>
    );
  }

  return (
    <div className="pb-4 pt-8">
      <h1 className="font-reader text-[34px] font-semibold leading-tight text-ink dark:text-white sm:text-[40px]">
        {id ? "Pengaturan Akun" : "Account Settings"}
      </h1>
      <p className="mt-2 max-w-xl leading-relaxed text-ink/70 dark:text-white/70">
        {id
          ? "Nama tampilan yang dilihat pembaca, email untuk masuk, dan kata sandimu."
          : "The display name readers see, the email you sign in with, and your password."}
      </p>
      <span aria-hidden="true" className="mt-6 block border-b-2 border-ice-deep/70 dark:border-ice-bright/60" />

      {user.emailVerified === false && (
        <div
          role="status"
          className="mt-6 rounded-lg border border-ice/30 bg-ice-soft px-4 py-3 dark:bg-ice/15"
        >
          <p className="text-sm font-semibold text-ice-deep dark:text-ice-bright">
            {`${t.verifyEmailUnverified} `}
            {t.verifyEmailNotice.replace("{email}", user.email)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={verifyState.kind === "pending"}
              onClick={async () => {
                setVerifyState({ kind: "pending" });
                try {
                  const res = await resendVerification();
                  if (res.emailVerified) {
                    updateUser({ ...user, emailVerified: true });
                    setVerifyState({
                      kind: "success",
                      message: t.verifyEmailAlready,
                    });
                  } else {
                    setDevVerifyToken(res.verificationToken ?? null);
                    setVerifyState({
                      kind: "success",
                      message: t.verifyEmailResent,
                    });
                  }
                } catch {
                  setVerifyState({ kind: "error", message: t.authError });
                }
              }}
              className="aks-btn-primary"
            >
              {verifyState.kind === "pending"
                ? t.submitting
                : t.verifyEmailResend}
            </button>
            {devVerifyToken && (
              <Link
                href={`/verify-email?token=${encodeURIComponent(devVerifyToken)}`}
                className="aks-btn-secondary"
              >
                {t.verifyEmailTitle} (dev)
              </Link>
            )}
          </div>
          <StateNote state={verifyState} />
        </div>
      )}

      <Section
        title={id ? "Tampilan" : "Appearance"}
        hint={
          id
            ? "Tema dan bahasa antarmuka di perangkat ini."
            : "Theme and interface language on this device."
        }
      >
        <div className="flex min-h-[44px] items-center justify-between gap-3">
          <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
            {id ? "Tema" : "Theme"}
          </span>
          <ThemeToggle />
        </div>
        <div className="mt-2 flex min-h-[44px] items-center justify-between gap-3">
          <span className="text-[15px] font-semibold text-ink/85 dark:text-white/85">
            {t.languageLabel}
          </span>
          <div
            role="group"
            aria-label={t.languageLabel}
            className="flex rounded-lg bg-ice-soft p-1 text-xs font-extrabold ring-1 ring-ice-deep/20 dark:bg-white/10 dark:ring-white/20"
          >
            {(["id", "en"] as UiLanguage[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`inline-flex min-h-[36px] items-center justify-center rounded-md px-4 uppercase transition ${
                  lang === code
                    ? "bg-ice-calm text-white dark:bg-ice-calmDark"
                    : "text-ink/70 hover:text-ice-deep dark:text-white/70 dark:hover:text-white"
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section
        title={t.settingsProfile}
        hint={
          id
            ? "Nama ini tampil di novel, komentar, dan kontrakmu."
            : "This name shows on your novels, comments, and contracts."
        }
      >
        <form onSubmit={submitProfile} noValidate>
          <label htmlFor="settings-display-name" className="aks-label">
            {id ? "Nama tampilan" : "Display name"}
          </label>
          <input
            id="settings-display-name"
            className="aks-input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            autoComplete="name"
            maxLength={80}
            disabled={profileState.kind === "pending"}
          />
          <button
            type="submit"
            disabled={
              profileState.kind === "pending" ||
              displayName.trim() === user.displayName
            }
            className="aks-btn-primary mt-4"
          >
            {profileState.kind === "pending"
              ? id
                ? "Menyimpan…"
                : "Saving…"
              : id
                ? "Simpan Profil"
                : "Save Profile"}
          </button>
          <StateNote state={profileState} />
        </form>
      </Section>

      <Section
        title="Email"
        hint={
          id
            ? "Email dipakai untuk masuk. Menggantinya perlu kata sandi saat ini."
            : "Your email is how you sign in. Changing it needs your current password."
        }
      >
        <form onSubmit={submitEmail} noValidate>
          <label htmlFor="settings-email" className="aks-label">
            {id ? "Email baru" : "New email"}
          </label>
          <input
            id="settings-email"
            type="email"
            className="aks-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            disabled={emailState.kind === "pending"}
          />
          <label htmlFor="settings-email-password" className="aks-label mt-4">
            {id ? "Kata sandi saat ini" : "Current password"}
          </label>
          <input
            id="settings-email-password"
            type="password"
            className="aks-input"
            value={emailPassword}
            onChange={(e) => setEmailPassword(e.target.value)}
            autoComplete="current-password"
            disabled={emailState.kind === "pending"}
          />
          <button
            type="submit"
            disabled={
              emailState.kind === "pending" ||
              email.trim() === user.email ||
              emailPassword.length === 0
            }
            className="aks-btn-primary mt-4"
          >
            {emailState.kind === "pending"
              ? id
                ? "Menyimpan…"
                : "Saving…"
              : id
                ? "Ganti Email"
                : "Change Email"}
          </button>
          <StateNote state={emailState} />
        </form>
      </Section>

      <Section
        title={t.settingsPassword}
        hint={
          id
            ? "Minimal 8 karakter. Jangan pakai kata sandi yang sama dengan layanan lain."
            : "At least 8 characters. Do not reuse a password from another service."
        }
      >
        <form onSubmit={submitPassword} noValidate>
          <label htmlFor="settings-current-password" className="aks-label">
            {id ? "Kata sandi saat ini" : "Current password"}
          </label>
          <input
            id="settings-current-password"
            type="password"
            className="aks-input"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            disabled={passwordState.kind === "pending"}
          />
          <label htmlFor="settings-new-password" className="aks-label mt-4">
            {id ? "Kata sandi baru" : "New password"}
          </label>
          <input
            id="settings-new-password"
            type="password"
            className="aks-input"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            disabled={passwordState.kind === "pending"}
          />
          <label htmlFor="settings-confirm-password" className="aks-label mt-4">
            {id ? "Ulangi kata sandi baru" : "Repeat new password"}
          </label>
          <input
            id="settings-confirm-password"
            type="password"
            className="aks-input"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            disabled={passwordState.kind === "pending"}
          />
          <button
            type="submit"
            disabled={
              passwordState.kind === "pending" ||
              currentPassword.length === 0 ||
              newPassword.length === 0 ||
              confirmPassword.length === 0
            }
            className="aks-btn-primary mt-4"
          >
            {passwordState.kind === "pending"
              ? id
                ? "Menyimpan…"
                : "Saving…"
              : id
                ? "Ganti Kata Sandi"
                : "Change Password"}
          </button>
          <StateNote state={passwordState} />
        </form>
      </Section>
    </div>
  );
}
