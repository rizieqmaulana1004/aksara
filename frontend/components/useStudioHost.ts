"use client";

// Current hostname after mount ("" during SSR/first paint, so
// hydration never mismatches). Creator hrefs render short on
// studio.<domain> and absolute studio.<domain> URLs on the root
// domain (entry points go straight there; before mount they are
// plain paths and middleware redirects).
import { useEffect, useState } from "react";
import { creatorHref, isStudioHostname } from "@/lib/studioHost";

export function useHostname(): string {
  const [hostname, setHostname] = useState("");
  useEffect(() => {
    setHostname(window.location.hostname);
  }, []);
  return hostname;
}

function useOrigin(): string {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return origin;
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
  const origin = useOrigin();
  const onStudioHost = isStudioHostname(hostname);
  return {
    hostname,
    onStudioHost,
    href: (path: string) => creatorHref(path, hostname, origin),
    rootHref: (path: string) => {
      if (!onStudioHost || typeof window === "undefined") return path;
      const { protocol, port } = window.location;
      const root = hostname.slice("studio.".length);
      return `${protocol}//${root}${port ? `:${port}` : ""}${path}`;
    },
  };
}
