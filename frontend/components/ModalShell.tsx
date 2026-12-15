"use client";

// Shared modal shell for conditionally-mounted dialogs (Publish,
// Import, …). Root cause of the invisible-dialog P0: those dialogs
// reused `.aks-drawer-backdrop`, whose CSS defaults to
// opacity:0/pointer-events:none until [data-open="true"] — a state
// only the always-mounted drawers set. This shell is visible by
// construction, portals to <body> (no ancestor transform/overflow
// can clip or bury it), closes on Esc and backdrop click, and never
// persists its open state anywhere (reload = closed).

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function ModalShell({
  label,
  onClose,
  closeDisabled = false,
  panelClassName = "max-w-md",
  children,
}: {
  label: string;
  onClose: () => void;
  closeDisabled?: boolean;
  panelClassName?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeDisabledRef = useRef(closeDisabled);
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !closeDisabledRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      // Focus trap: aria-modal dialogs must keep Tab inside.
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    // Capture phase: Esc must close the modal even when focus sits
    // in an input inside it or another handler would swallow it.
    window.addEventListener("keydown", onKeyDown, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="aks-modal-backdrop fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 p-2 dark:bg-black/60 sm:items-center sm:p-6 [@media(max-height:600px)]:p-2"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={() => {
        if (!closeDisabled) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`aks-modal-panel max-h-[calc(100dvh-1rem)] w-full overflow-y-auto overscroll-contain rounded-lg border border-ink/10 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_12px_32px_-16px_rgba(16,24,40,0.30)] outline-none dark:border-white/10 dark:bg-graphite-surface sm:max-h-[92dvh] sm:p-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(max-height:600px)]:max-h-[calc(100dvh-1rem)] [@media(max-height:600px)]:p-4 [@media(max-height:600px)]:pb-[max(1rem,env(safe-area-inset-bottom))] ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
