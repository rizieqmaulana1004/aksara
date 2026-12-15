"use client";

// /verify-email?token=... — consumes the email-verification token
// via POST /api/v1/auth/verify-email. No session is issued by the
// backend here; an already signed-in user's stored emailVerified
// flag is updated in place.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { resendVerification, verifyEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Logo } from "@/components/Logo";
import { PageLoader } from "@/components/LogoLoader";

type State = "pending" | "done" | "already" | "invalid" | "missing";

function VerifyEmailInner() {
  const { t } = useI18n();
  const { user, updateUser } = useAuth();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [state, setState] = useState<State>(token ? "pending" : "missing");
  const [resendState, setResendState] = useState<
    "idle" | "pending" | "sent" | "error"
  >("idle");
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);
  const startedRef = useRef(false);
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    if (!token || startedRef.current) return;
    startedRef.current = true;
    verifyEmail(token)
      .then((res) => {
        setState(res.alreadyVerified ? "already" : "done");
        const current = userRef.current;
        if (current && current.emailVerified !== true) {
          updateUser({ ...current, emailVerified: true });
        }
      })
      .catch(() => setState("invalid"));
  }, [token, updateUser]);

  const message =
    state === "pending"
      ? t.verifyEmailPending
      : state === "done"
        ? t.verifyEmailDone
        : state === "already"
          ? t.verifyEmailAlready
          : state === "missing"
            ? t.verifyEmailMissingToken
            : t.verifyEmailInvalid;
  const ok = state === "done" || state === "already";

  return (
    <div className="mx-auto max-w-md py-12 sm:py-16">
      <div className="aks-card relative overflow-hidden p-6 sm:p-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-ice"
        />
        <p aria-hidden="true">
          <Logo markClassName="h-10 w-10" wordmarkClassName="text-3xl" />
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy dark:text-white">
          {t.verifyEmailTitle}
        </h1>
        <p
          role={state === "invalid" || state === "missing" ? "alert" : "status"}
          className={`mt-5 rounded-lg border px-4 py-3 text-sm font-semibold ${
            ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              : state === "pending"
                ? "border-ice/30 bg-ice-soft text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
                : "border-red-200 bg-red-50 text-red-800 dark:border-red-400/30 dark:bg-red-500/10 dark:text-red-200"
          }`}
        >
          {message}
        </p>

        {(state === "invalid" || state === "missing") && user && (
          <div className="mt-5 space-y-3">
            {resendState === "sent" && (
              <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                {t.verifyEmailResent}
              </p>
            )}
            {resendState === "error" && (
              <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">
                {t.authError}
              </p>
            )}
            {devVerifyToken && (
              <Link
                href={`/verify-email?token=${encodeURIComponent(devVerifyToken)}`}
                className="aks-btn-secondary block w-full !py-3 text-center"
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
              className="aks-btn-secondary w-full !py-3"
            >
              {resendState === "pending" ? t.submitting : t.verifyEmailResend}
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <Link href="/" className="aks-btn-primary w-full !py-3 text-center text-base">
            {t.backHome}
          </Link>
          {!ok && !user && (
            <Link
              href="/login?next=%2Fpengaturan"
              className="aks-btn-secondary w-full !py-3 text-center"
            >
              {t.login}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function VerifyEmailClient() {
  return (
    <Suspense fallback={<PageLoader />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
