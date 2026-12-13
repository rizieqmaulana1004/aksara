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
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !closeDisabledRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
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
    };
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="aks-modal-backdrop fixed inset-0 z-[90] flex items-end justify-center bg-graphite/50 backdrop-blur-sm sm:items-center sm:p-6"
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
        className={`aks-modal-panel max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 shadow-lift outline-none dark:bg-graphite sm:rounded-3xl ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
