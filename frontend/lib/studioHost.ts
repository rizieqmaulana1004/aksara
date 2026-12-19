// Studio subdomain (Rizieq, 2026-12-19): studio.<domain> is the
// creator gateway with short role URLs — studio.domain.com/writer,
// /editor, /translator, /illustrator, /voice, /jobs — while the
// root domain keeps the long /studio/writer + /marketplace routes
// so old links never break. Middleware rewrites the short paths
// onto the existing app routes; nothing is duplicated.
//
// Reader surfaces opened on the studio host redirect to the same
// path on the root domain (least confusing: reading lives there).
// Auth/chat/coins/contracts/settings/guide stay on the studio
// host so a creator never has to hop domains mid-work. Note the
// session lives in localStorage per origin, so the studio host
// needs its own login once — there is no cross-subdomain SSO yet.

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

/**
 * Href for an internal creator route given the current hostname:
 * short on the studio host, long everywhere else. Query/hash in
 * the input are preserved.
 */
export function creatorHref(path: string, hostname: string): string {
  if (!isStudioHostname(hostname)) return path;
  const match = path.match(/^([^?#]*)(.*)$/);
  if (!match) return path;
  return `${shortPathForInternal(match[1])}${match[2]}`;
}
