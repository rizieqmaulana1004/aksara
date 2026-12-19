"use client";

// Current hostname after mount ("" during SSR/first paint, so
// hydration never mismatches). Used to render short creator URLs
// on studio.<domain> and long ones on the root domain.
import { useEffect, useState } from "react";
import { creatorHref, isStudioHostname } from "@/lib/studioHost";

export function useHostname(): string {
  const [hostname, setHostname] = useState("");
  useEffect(() => {
    setHostname(window.location.hostname);
  }, []);
  return hostname;
}

export function useStudioHost(): {
  hostname: string;
  onStudioHost: boolean;
  /** Internal creator route -> href for this host. */
  href: (path: string) => string;
  /** Absolute root-domain URL for a reader path (studio host). */
  rootHref: (path: string) => string;
} {
  const hostname = useHostname();
  const onStudioHost = isStudioHostname(hostname);
  return {
    hostname,
    onStudioHost,
    href: (path: string) => creatorHref(path, hostname),
    rootHref: (path: string) => {
      if (!onStudioHost || typeof window === "undefined") return path;
      const { protocol, port } = window.location;
      const root = hostname.slice("studio.".length);
      return `${protocol}//${root}${port ? `:${port}` : ""}${path}`;
    },
  };
}
