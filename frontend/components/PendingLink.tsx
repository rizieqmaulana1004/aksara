"use client";

// Link with instant pending feedback (spinner + dim) while the App
// Router navigation is in flight — studio/marketplace pages fetch
// client-side, so without this a tap can look like nothing happened.

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps, ReactNode } from "react";

function PendingSpinner() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden="true"
      className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80"
    />
  );
}

export function PendingLink({
  children,
  className = "",
  ...props
}: ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link {...props} className={`${className} [&:has(>span.animate-spin)]:opacity-70`}>
      {children}
      <PendingSpinner />
    </Link>
  );
}
