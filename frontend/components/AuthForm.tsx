"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { ApiError, type Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/mock";

function safeNext(raw: string | null): string {
  // Only allow internal return paths.
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/";
}

function AuthFormInner({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const { login, register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<Language>("id");
  const [role, setRole] = useState<Role>("reader");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === "register" && displayName.trim().length < 2) {
      setError(t.nameTooShort);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t.invalidEmail);
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError(t.passwordTooShort);
      return;
    }
    if (password.length === 0) {
      setError(t.passwordTooShort);
      return;
    }
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          preferredLanguage,
          role,
        });
      }
      router.push(next);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        const msg =
          typeof err.data.message === "string"
            ? err.data.message
            : typeof err.data.error === "string"
              ? err.data.error
              : t.authError;
        setError(msg);
      } else {
        setError(t.authError);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-navy/25 bg-white px-3 py-2.5 text-ink focus:border-ember";
  const labelClass = "block text-sm font-semibold text-navy";

  return (
    <div className="mx-auto max-w-md py-12">
      <h1 className="font-display text-3xl font-bold text-navy">
        {mode === "login" ? t.loginTitle : t.registerTitle}
      </h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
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
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputClass}
              required
            />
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
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            required
          />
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
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            required
          />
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
                    className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${
                      role === r
                        ? "border-navy bg-navy text-white"
                        : "border-navy/25 bg-white text-navy"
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
          </>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-ember py-3 font-semibold text-white hover:bg-ember-deep disabled:opacity-60"
        >
          {submitting ? t.submitting : mode === "login" ? t.login : t.register}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-ink/70">
        {mode === "login" ? (
          <>
            {t.noAccount}{" "}
            <Link
              href={next !== "/" ? `/register?next=${encodeURIComponent(next)}` : "/register"}
              className="font-semibold text-ember hover:underline"
            >
              {t.register}
            </Link>
          </>
        ) : (
          <>
            {t.haveAccount}{" "}
            <Link
              href={next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login"}
              className="font-semibold text-ember hover:underline"
            >
              {t.login}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  return (
    <Suspense fallback={null}>
      <AuthFormInner mode={mode} />
    </Suspense>
  );
}
