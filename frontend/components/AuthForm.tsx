"use client";

import { Logo } from "@/components/Logo";
import { MascotStill } from "@/components/MascotAnimation";
import { PageLoader } from "@/components/LogoLoader";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { isAdminRole, resendVerification, type Role } from "@/lib/api";
import { authErrorKey, type AuthErrorKey } from "@/lib/authErrors";
import { postLoginDestination } from "@/lib/authRedirect";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/mock";

function safeNext(raw: string | null): string {
  // Only allow internal return paths. Reject protocol-relative and
  // backslash variants ("/\\evil.example" normalizes off-site in
  // some browsers) and anything with a scheme or whitespace.
  if (
    raw &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.startsWith("/\\") &&
    !/[\\\s]/.test(raw)
  ) {
    return raw;
  }
  return "/";
}

function AuthFormInner({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const { user, loading, login, register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  // Invite link (/register?ref=CODE): forwarded to the register API
  // as referral_code. Trimmed/capped; the server validates it.
  const referralCode =
    mode === "register"
      ? (searchParams.get("ref") ?? "").trim().slice(0, 64)
      : "";

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<Language>("id");
  const [role, setRole] = useState<Role>("reader");
  // Errors are stored as dictionary KEYS, never rendered strings,
  // so switching the UI language re-localizes a visible error
  // instead of leaving it in the language it was raised in.
  const [error, setError] = useState<AuthErrorKey | null>(null);
  // Per-field validation: every problem shows at once and clears as
  // the field is fixed (audit: only first error, stuck after fixing).
  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: "nameTooShort" | "nameTooLong";
    email?: "invalidEmail";
    password?: "passwordTooShort" | "passwordTooLong" | "passwordRequired";
    legal?: "legalAgreeRequired";
  }>({});
  // Register requires explicit agreement to Terms + Privacy; the
  // submit stays blocked (with a field error) until ticked.
  const [legalAgreed, setLegalAgreed] = useState(false);
  useEffect(() => {
    document.title = `${mode === "login" ? t.tabLogin : t.tabRegister} — Novelovia`;
  }, [mode, t]);
  // A staff session that lands on the login page (e.g. bounced
  // here from a novel chapter with ?next=…) belongs in the admin
  // console, not on this form and not back on the novel.
  useEffect(() => {
    if (!loading && user && isAdminRole(user.role)) {
      router.replace("/admin");
    }
  }, [loading, user, router]);
  const [submitting, setSubmitting] = useState(false);
  // After register: verification notice (account exists + session
  // live, email not yet verified) instead of silently landing home.
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [resendState, setResendState] = useState<
    "idle" | "pending" | "sent" | "error"
  >("idle");
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const errors: typeof fieldErrors = {};
    if (mode === "register" && displayName.trim().length < 2) {
      errors.displayName = "nameTooShort";
    } else if (mode === "register" && displayName.trim().length > 80) {
      errors.displayName = "nameTooLong";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "invalidEmail";
    }
    if (mode === "register" && password.length < 8) {
      errors.password = "passwordTooShort";
    } else if (mode === "register" && password.length > 72) {
      // Backend/bcrypt cap: catch it here with a specific message
      // instead of a generic server rejection.
      errors.password = "passwordTooLong";
    } else if (password.length === 0) {
      errors.password = "passwordRequired";
    }
    if (mode === "register" && !legalAgreed) {
      errors.legal = "legalAgreeRequired";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSubmitting(true);
    try {
      if (mode === "login") {
        const user = await login(email.trim(), password);
        // Staff console: admin/super_admin always land in /admin
        // after login; ?next= is ignored for staff so a login
        // bounce from a novel never forwards them back to it.
        router.push(postLoginDestination(user.role, next));
        router.refresh();
      } else {
        const user = await register({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          preferredLanguage,
          role,
          ...(referralCode ? { referralCode } : {}),
        });
        if (user.emailVerified === false) {
          setVerifyNotice(user.email);
          return;
        }
        router.push(next);
        router.refresh();
      }
    } catch (err) {
      // Specific message per cause (lib/authErrors.ts): backend
      // machine code -> localized key; a raw fetch TypeError means
      // the request never reached the API (offline/CORS/wrong API
      // URL) and must not be blamed on the form fields.
      setError(authErrorKey(err));
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = "aks-input";
  const labelClass = "aks-label";

  return (
    <div className="mx-auto max-w-md py-10 sm:py-14">
      <div className="aks-card p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <p aria-hidden="true">
            <Logo markClassName="h-9 w-9" wordmarkClassName="text-2xl" />
          </p>
          <MascotStill variant="waving" className="-mt-1 h-20 w-20" />
        </div>
        <h1 className="aks-page-title mt-4 text-[28px] sm:text-[32px]">
          {verifyNotice ? t.verifyEmailTitle : mode === "login" ? t.loginTitle : t.registerTitle}
        </h1>
        {verifyNotice ? (
          <div className="mt-6 space-y-4">
            <p
              role="status"
              className="border-l-2 border-ice-deep/60 py-1 pl-3 text-sm leading-6 text-ink/80 dark:border-ice-bright/60 dark:text-white/80"
            >
              {t.verifyEmailNotice.replace("{email}", verifyNotice)}
            </p>
            {resendState === "sent" && (
              <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                {t.verifyEmailResent}
              </p>
            )}
            {resendState === "error" && (
              <p role="alert" className="text-sm font-medium text-danger dark:text-danger-bright">
                {t.authError}
              </p>
            )}
            {devVerifyToken && (
              <Link
                href={`/verify-email?token=${encodeURIComponent(devVerifyToken)}`}
                className="aks-btn-secondary w-full"
              >
                {t.verifyEmailTitle} (dev)
              </Link>
            )}
            <button
              type="button"
              disabled={resendState === "pending"}
              onClick={async () => {
                setResendState("pending");
                try {
                  const res = await resendVerification();
                  setDevVerifyToken(res.verificationToken ?? null);
                  setResendState("sent");
                } catch {
                  setResendState("error");
                }
              }}
              className="aks-btn-secondary w-full"
            >
              {resendState === "pending" ? t.submitting : t.verifyEmailResend}
            </button>
            <button
              type="button"
              onClick={() => {
                router.push(next);
                router.refresh();
              }}
              className="aks-btn-primary w-full"
            >
              {t.backHome}
            </button>
          </div>
        ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-5" noValidate>
        {mode === "register" && referralCode && (
          <p
            role="note"
            className="border-l-2 border-ice-deep/60 py-1 pl-3 text-sm leading-6 text-ink/80 dark:border-ice-bright/60 dark:text-white/80"
          >
            {t["cn.registerReferralNote"].replace("{code}", referralCode)}
          </p>
        )}
        {mode === "register" && (
          <div>
            <label htmlFor="display-name" className={labelClass}>
              {t.displayName}
            </label>
            <input
              id="display-name"
              name="display_name"
              autoComplete="name"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
              }}
              className={inputClass}
              aria-invalid={Boolean(fieldErrors.displayName)}
              aria-describedby={fieldErrors.displayName ? "display-name-error" : undefined}
              required
            />
            {fieldErrors.displayName && (
              <p id="display-name-error" role="alert" className="mt-1.5 text-sm font-medium text-danger dark:text-danger-bright">
                {t[fieldErrors.displayName]}
              </p>
            )}
          </div>
        )}
        <div>
          <label htmlFor="email" className={labelClass}>
            {t.email}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFieldErrors((prev) => ({ ...prev, email: undefined }));
            }}
            className={inputClass}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            required
          />
          {fieldErrors.email && (
            <p id="email-error" role="alert" className="mt-1.5 text-sm font-medium text-danger dark:text-danger-bright">
              {t[fieldErrors.email]}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="password" className={labelClass}>
            {t.password}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
            className={inputClass}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "password-error" : undefined}
            required
          />
          {fieldErrors.password && (
            <p id="password-error" role="alert" className="mt-1.5 text-sm font-medium text-danger dark:text-danger-bright">
              {t[fieldErrors.password]}
            </p>
          )}
          {mode === "login" && (
            <p className="mt-2 text-right">
              <Link
                href="/forgot-password"
                className="inline-flex min-h-[40px] items-center text-sm font-semibold text-ice-deep underline-offset-4 hover:underline dark:text-ice-bright"
              >
                {t.forgotPassword}
              </Link>
            </p>
          )}
        </div>
        {mode === "register" && (
          <>
            <div>
              <label htmlFor="preferred-language" className={labelClass}>
                {t.preferredLanguage}
              </label>
              <select
                id="preferred-language"
                name="preferred_language"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as Language)}
                className={inputClass}
              >
                <option value="id">{t.languageId}</option>
                <option value="en">{t.languageEn}</option>
              </select>
            </div>
            <fieldset>
              <legend className={labelClass}>{t.role}</legend>
              <div className="mt-2 flex gap-3">
                {(["reader", "author"] as Role[]).map((r) => (
                  <label
                    key={r}
                    className={`flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition active:scale-[0.98] ${
                      role === r
                        ? "bg-ice-calm text-white"
                        : "border border-ink/15 bg-white text-ink hover:border-ink/35 dark:border-white/20 dark:bg-graphite-surface dark:text-white dark:hover:border-ice/60"
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r}
                      checked={role === r}
                      onChange={() => setRole(r)}
                      className="sr-only"
                    />
                    {r === "reader" ? t.roleReader : t.roleAuthor}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-ink/80 dark:text-white/80">
                <input
                  type="checkbox"
                  name="legal_agree"
                  checked={legalAgreed}
                  onChange={(e) => {
                    setLegalAgreed(e.target.checked);
                    if (e.target.checked) {
                      setFieldErrors((prev) => ({ ...prev, legal: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.legal)}
                  aria-describedby={fieldErrors.legal ? "legal-agree-error" : undefined}
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#0369A1]"
                />
                <span>
                  {t.legalAgreeBefore}
                  <Link
                    href="/legal/terms"
                    target="_blank"
                    className="aks-link"
                  >
                    {t.legalTerms}
                  </Link>
                  {t.legalAgreeAnd}
                  <Link
                    href="/legal/privacy"
                    target="_blank"
                    className="aks-link"
                  >
                    {t.legalPrivacy}
                  </Link>
                  {t.legalAgreeAfter}
                </span>
              </label>
              {fieldErrors.legal && (
                <p id="legal-agree-error" role="alert" className="mt-1.5 text-sm font-medium text-danger dark:text-danger-bright">
                  {t[fieldErrors.legal]}
                </p>
              )}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger dark:border-danger-bright/30 dark:bg-danger/10 dark:text-danger-bright">
            {t[error]}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="aks-btn-primary w-full"
        >
          {submitting ? t.submitting : mode === "login" ? t.login : t.register}
        </button>
      </form>
        )}
      <p className="aks-meta mt-6 border-t border-ink/10 pt-5 text-center dark:border-white/10">
        {mode === "login" ? (
          <>
            {`${t.noAccount} `}
            <Link
              href={next !== "/" ? `/register?next=${encodeURIComponent(next)}` : "/register"}
              className="aks-link"
            >
              {t.register}
            </Link>
          </>
        ) : (
          <>
            {`${t.haveAccount} `}
            <Link
              href={next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login"}
              className="aks-link"
            >
              {t.login}
            </Link>
          </>
        )}
        </p>
      </div>
    </div>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <AuthFormInner mode={mode} />
    </Suspense>
  );
}
