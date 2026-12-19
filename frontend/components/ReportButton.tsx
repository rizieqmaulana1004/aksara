"use client";

// ReportButton: one quiet text action + inline reason form for
// comments, novels, and chapters (POST /api/v1/reports). Deliberately
// not a modal — reporting should be low-friction and stay in context.
// Logged-out readers get a login link with a return path instead of
// a form that would 401. Mounted on the novel detail page and on
// reader comments; chapter mounting can reuse it as-is:
//   <ReportButton targetType="chapter" targetId={chapter.id} />

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { submitReport, type ReportTargetType } from "@/lib/platformApi";

function ReportIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="h-4 w-4 shrink-0 text-danger dark:text-danger-bright">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6" />
      <path d="M12 16.5h.01" />
    </svg>
  );
}

export function ReportButton({
  targetType,
  targetId,
  className = "",
  withIcon = false,
}: {
  targetType: ReportTargetType;
  targetId: string;
  className?: string;
  withIcon?: boolean;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, setState] = useState<
    "idle" | "sending" | "sent" | "error" | "tooShort"
  >("idle");

  if (state === "sent") {
    return (
      <p
        role="status"
        className={`min-w-0 basis-full text-sm font-semibold text-ice-deep dark:text-ice-bright sm:basis-auto ${className}`}
      >
        {t.reportSent}
      </p>
    );
  }

  if (!user) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(pathname)}`}
        className={`inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink/55 underline-offset-4 transition hover:text-ice-deep hover:underline dark:text-white/55 dark:hover:text-ice-bright ${className}`}
      >
        {withIcon && <ReportIcon />}
        {t.report}
      </Link>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 10) {
      setState("tooShort");
      return;
    }
    setState("sending");
    try {
      await submitReport({ targetType, targetId, reason: reason.trim() });
      setState("sent");
    } catch {
      setState("error");
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink/55 underline-offset-4 transition hover:text-ice-deep hover:underline dark:text-white/55 dark:hover:text-ice-bright ${className}`}
      >
        {withIcon && <ReportIcon />}
        {t.report}
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className={`w-full min-w-0 max-w-md basis-full rounded-lg border border-ice-deep/20 bg-ice-soft/60 p-4 dark:border-white/15 dark:bg-white/5 ${className}`}
    >
      <label
        htmlFor={`report-reason-${targetType}-${targetId}`}
        className="aks-label"
      >
        {`${t.reportTitle} — ${t.reportReasonLabel}`}
      </label>
      <textarea
        id={`report-reason-${targetType}-${targetId}`}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value.slice(0, 1000));
          if (state === "tooShort" || state === "error") setState("idle");
        }}
        placeholder={t.reportReasonPlaceholder}
        rows={3}
        className="aks-input"
        autoFocus
      />
      {state === "tooShort" && (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-danger dark:text-danger-bright">
          {t.reportReasonTooShort}
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-danger dark:text-danger-bright">
          {t.reportError}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button
          type="submit"
          disabled={state === "sending"}
          className="aks-btn-primary aks-btn-sm"
        >
          {state === "sending" ? t.submitting : t.reportSubmit}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="aks-btn-secondary aks-btn-sm"
        >
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
