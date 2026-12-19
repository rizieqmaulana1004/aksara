// Studio subdomain (Rizieq, 2026-12-19): studio.<domain> is the
// creator gateway with short role URLs — studio.domain.com/writer,
// /editor, /translator, /illustrator, /voice, /jobs. Entering
// Studio/Pekerjaan is wajib lewat subdomain itu: entry links on
// the root domain point straight at studio.<domain>, and the long
// /studio/* + /marketplace paths (plus the short /writer, /jobs,
// ... spellings) on the root domain redirect to the equivalent
// short studio URL instead of serving creator pages there.
// Middleware rewrites the short paths onto the existing app
// routes; nothing is duplicated. The SSO cookie session is
// domain-wide, so crossing root <-> studio never asks for a
// second login.
//
// Reader surfaces opened on the studio host redirect to the same
// path on the root domain (least confusing: reading lives there).
// Auth/chat/coins/contracts/settings/guide stay on the studio
// host so a creator never has to hop domains mid-work.

export const STUDIO_ROLE_SEGMENTS = [
  "writer",
  "editor",
  "translator",
  "illustrator",
  "voice",
] as const;

/** Hostname (no port) is the studio subdomain. */
export function isStudioHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host.startsWith("studio.") && host.length > "studio.".length;
}

/** Root hostname for a studio hostname (studio.x -> x). */
export function rootHostname(hostname: string): string {
  return isStudioHostname(hostname)
    ? hostname.toLowerCase().slice("studio.".length)
    : hostname.toLowerCase();
}

function firstSegment(pathname: string): string {
  return pathname.split("/").filter(Boolean)[0] ?? "";
}

/**
 * Short studio-host path -> internal app route, or null when the
 * path is not a short creator path.
 *   /            -> /studio          (creator gateway)
 *   /writer...   -> /studio/writer... (same for the other roles)
 *   /write/...   -> /studio/write/... (writing editor)
 *   /novels...   -> /studio/novels...
 *   /jobs        -> /marketplace
 *   /jobs/new    -> /marketplace/new
 *   /jobs/<id>   -> /marketplace/jobs/<id>
 */
export function internalPathForStudioHost(pathname: string): string | null {
  if (pathname === "/" || pathname === "") return "/studio";
  const seg = firstSegment(pathname);
  if (
    (STUDIO_ROLE_SEGMENTS as readonly string[]).includes(seg) ||
    seg === "write" ||
    seg === "novels"
  ) {
    return `/studio${pathname}`;
  }
  if (seg === "jobs") {
    const rest = pathname.slice("/jobs".length);
    if (rest === "" || rest === "/") return "/marketplace";
    if (rest === "/new" || rest.startsWith("/new/")) {
      return `/marketplace${rest}`;
    }
    return `/marketplace/jobs${rest}`;
  }
  return null;
}

/**
 * Internal app route -> short studio-host path. Non-creator paths
 * pass through unchanged.
 *   /studio            -> /
 *   /studio/writer...  -> /writer...
 *   /marketplace       -> /jobs
 *   /marketplace/new   -> /jobs/new
 *   /marketplace/jobs/<id> -> /jobs/<id>
 */
export function shortPathForInternal(pathname: string): string {
  if (pathname === "/studio" || pathname === "/studio/") return "/";
  if (pathname.startsWith("/studio/")) return pathname.slice("/studio".length);
  if (pathname === "/marketplace" || pathname === "/marketplace/") {
    return "/jobs";
  }
  if (pathname.startsWith("/marketplace/jobs/")) {
    return `/jobs/${pathname.slice("/marketplace/jobs/".length)}`;
  }
  if (pathname.startsWith("/marketplace/")) {
    return `/jobs/${pathname.slice("/marketplace/".length)}`;
  }
  return pathname;
}

/** Reader surfaces: on the studio host these belong to the root. */
const READER_SEGMENTS = new Set([
  "jelajahi",
  "komunitas",
  "acara",
  "library",
  "novel",
  "users",
  "lists",
]);

export type StudioHostAction =
  | { kind: "next" }
  | { kind: "rewrite"; to: string }
  | { kind: "redirect-short"; to: string }
  | { kind: "redirect-root"; to: string };

/** What middleware should do with a request on the studio host. */
export function studioHostAction(pathname: string): StudioHostAction {
  // Long creator URLs on the studio host canonicalize to short.
  if (
    pathname === "/studio" ||
    pathname.startsWith("/studio/") ||
    pathname === "/marketplace" ||
    pathname.startsWith("/marketplace/")
  ) {
    return { kind: "redirect-short", to: shortPathForInternal(pathname) };
  }
  const internal = internalPathForStudioHost(pathname);
  if (internal) return { kind: "rewrite", to: internal };
  if (READER_SEGMENTS.has(firstSegment(pathname))) {
    return { kind: "redirect-root", to: pathname };
  }
  // Auth, chat, coins, contracts, settings, guide, legal, admin,
  // and unknown paths (branded 404) stay on this host.
  return { kind: "next" };
}

/** Creator-surface path (long internal spelling)? */
export function isCreatorPath(pathname: string): boolean {
  return (
    pathname === "/studio" ||
    pathname.startsWith("/studio/") ||
    pathname === "/marketplace" ||
    pathname.startsWith("/marketplace/")
  );
}

/** Short creator spelling (/writer, /jobs, /write/..., /novels/...)? */
export function isShortCreatorPath(pathname: string): boolean {
  const seg = firstSegment(pathname);
  return (
    (STUDIO_ROLE_SEGMENTS as readonly string[]).includes(seg) ||
    seg === "write" ||
    seg === "novels" ||
    seg === "jobs"
  );
}

/**
 * Studio hostname for a root hostname, or null when no studio
 * subdomain can exist for it (IP literal, bare intranet label).
 * localhost -> studio.localhost (same port is the caller's job).
 */
export function studioHostname(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (isStudioHostname(host)) return host;
  const root = host.replace(/^www\./, "");
  if (root === "localhost") return "studio.localhost";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(root) || root.includes(":")) {
    return null;
  }
  if (!root.includes(".")) return null;
  return `studio.${root}`;
}

/**
 * Root-host redirect target path for a creator URL, or null when
 * the path is not a creator surface. Long and short spellings
 * both land on the short studio path:
 *   /studio -> /            /studio/writer -> /writer
 *   /studio/write/x/1 -> /write/x/1
 *   /marketplace -> /jobs   /marketplace/new -> /jobs/new
 *   /marketplace/jobs/<id> -> /jobs/<id>
 *   /writer -> /writer      /jobs/<id> -> /jobs/<id>  (host swap)
 */
export function rootCreatorRedirectPath(pathname: string): string | null {
  if (isCreatorPath(pathname)) return shortPathForInternal(pathname);
  if (isShortCreatorPath(pathname)) return pathname;
  return null;
}

/**
 * Href for an internal creator route given the current hostname
 * (and origin, for scheme+port): short relative path on the
 * studio host, absolute studio.<domain> URL on the root domain
 * (entry points go straight there, no redirect bounce), the
 * plain path during SSR / on hosts without a studio subdomain
 * (middleware redirects those). Non-creator paths pass through.
 * Query/hash in the input are preserved.
 */
export function creatorHref(
  path: string,
  hostname: string,
  origin?: string,
): string {
  const match = path.match(/^([^?#]*)(.*)$/);
  if (!match) return path;
  const pathname = match[1];
  const suffix = match[2];
  if (!isCreatorPath(pathname) && !isShortCreatorPath(pathname)) {
    return path;
  }
  const short = isCreatorPath(pathname)
    ? shortPathForInternal(pathname)
    : pathname;
  if (isStudioHostname(hostname)) return `${short}${suffix}`;
  const studio = hostname ? studioHostname(hostname) : null;
  if (!studio || !origin) return path;
  try {
    const url = new URL(origin);
    url.hostname = studio;
    return `${url.origin}${short}${suffix}`;
  } catch {
    return path;
  }
}
