import { NextResponse, type NextRequest } from "next/server";
import {
  isStudioHostname,
  rootCreatorRedirectPath,
  rootHostname,
  studioHostAction,
  studioHostname,
} from "./lib/studioHost";

// Real 404s for novel URLs.
//
// Why middleware: inside the page, notFound() lands after the
// loading shell has streamed and degrades to a soft-404 (200) —
// verified by curl: /novel/<unknown-slug> returned 200 with the
// not-found UI, and /novel/<unknown-slug>/chapter/1 returned the
// reader shell. Removing the loading boundaries would fix the
// status but kill skeleton streaming on valid pages, so existence
// is checked here, before any shell flushes. The rewrite target
// (/404) renders the branded bilingual not-found UI in the shell.
//
// Rules:
// - Invalid chapter numbers (/chapter/abc, /0, /-1) are a pure
//   regex check, no API fetch.
// - Public novel URLs carry the opaque novel ID (UUID) only
//   (Rizieq, 2026-12-19): a non-UUID segment — the old title
//   slug included — is a real 404, no redirect. Internal links
//   all carry the ID now (stored notification/hero hrefs were
//   rewritten by migration 000073).
// - Unknown ID: one GET /api/v1/novels/{id}; ONLY a definitive
//   API 404 rewrites to a real 404. Network failure, timeout or
//   5xx passes through untouched, so a sick API still gets the
//   skeleton + mock fallback instead of a false 404 for valid
//   novels. Results are cached briefly (positive 60s, negative
//   5s) so detail -> chapter navigation does not re-check.
// - Chapter URLs skip the existence check when the session hint
//   cookie is present: middleware cannot tell the novel's
//   author/staff (who may read a private or pending-fanfic
//   chapter in the reader) from a stranger, and an anonymous API
//   check would 404 their preview. Logged-in users hitting an
//   unknown chapter ID still get the branded not-found UI from
//   the reader, just without the 404 status; anonymous visitors
//   and crawlers get the real 404. The detail route is checked
//   for everyone: its server fetch is anonymous too, so a
//   private novel already renders not-found there.

const API_URL = (
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8080"
).replace(/\/$/, "");

const CHECK_TIMEOUT_MS = 2500;
const POSITIVE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 5_000;

const existenceCache = new Map<string, { exists: boolean; expires: number }>();

const NOVEL_ID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

async function novelExists(slug: string): Promise<boolean> {
  const cached = existenceCache.get(slug);
  if (cached && cached.expires > Date.now()) return cached.exists;

  let exists = true; // fail open: only a definitive 404 blocks
  let definitive = false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${API_URL}/api/v1/novels/${encodeURIComponent(slug)}`,
      { signal: controller.signal, headers: { Accept: "application/json" } },
    );
    await res.body?.cancel().catch(() => undefined);
    if (res.status === 404) {
      exists = false;
      definitive = true;
    } else if (res.ok) {
      definitive = true;
    }
  } catch {
    // API unreachable / timed out: pass through (skeleton + mock
    // fallback decide), never invent a 404.
  } finally {
    clearTimeout(timeout);
  }

  if (definitive) {
    if (existenceCache.size > 500) existenceCache.clear();
    existenceCache.set(slug, {
      exists,
      expires: Date.now() + (exists ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
    });
  }
  return exists;
}

function notFoundRewrite(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/404";
  url.search = "";
  return NextResponse.rewrite(url, { status: 404 });
}

// Studio subdomain (Rizieq, 2026-12-19): studio.<domain> serves
// the creator gateway at / and short role URLs (/writer, /jobs)
// rewritten onto the existing /studio/* + /marketplace routes.
// Long creator URLs canonicalize to short there; reader surfaces
// redirect to the same path on the root domain. On the root
// domain, creator URLs (/studio/*, /marketplace/*, and the short
// /writer, /jobs, ... spellings) redirect to the equivalent
// short URL on studio.<domain> — creator pages are no longer
// served on the root domain at all. The SSO cookie session is
// domain-wide, so the hop never asks for a second login. Locally
// localhost redirects to studio.localhost on the same port; IP
// hosts have no studio subdomain and keep serving as-is.

// Redirects must land on the host the user actually used, without
// the dev-server port: behind the Cloudflare tunnel nextUrl still
// carries :3000, so cloning it produced
// https://studio.dunianaskah.my.id:3000/... (Rizieq 2026-12-20
// "kadang suka mental ke :3000"). Pin scheme+host from the Host /
// X-Forwarded-Proto headers and drop the port unless the host is
// genuinely local dev.
function redirectUrl(request: NextRequest, hostname: string, pathname: string) {
  const url = request.nextUrl.clone();
  const proto = (request.headers.get("x-forwarded-proto") ?? "")
    .split(",").pop()?.trim();
  if (proto === "https" || proto === "http") url.protocol = `${proto}:`;
  url.hostname = hostname;
  const local = hostname === "localhost" || hostname.endsWith(".localhost");
  if (!local) url.port = "";
  url.pathname = pathname;
  return url;
}

function studioHostResponse(request: NextRequest): NextResponse | null {
  const hostHeader = request.headers.get("host") ?? "";
  const hostname = hostHeader.split(":")[0] || request.nextUrl.hostname;
  if (!isStudioHostname(hostname)) return null;
  const action = studioHostAction(request.nextUrl.pathname);
  if (action.kind === "next") return null;
  if (action.kind === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = action.to;
    return NextResponse.rewrite(url);
  }
  if (action.kind === "redirect-short") {
    return NextResponse.redirect(redirectUrl(request, hostname, action.to));
  }
  // redirect-root: same path/query on the root domain.
  return NextResponse.redirect(
    redirectUrl(request, rootHostname(hostname), action.to),
  );
}

function rootCreatorRedirect(request: NextRequest): NextResponse | null {
  const hostHeader = request.headers.get("host") ?? "";
  const hostname = hostHeader.split(":")[0] || request.nextUrl.hostname;
  if (isStudioHostname(hostname)) return null;
  const targetPath = rootCreatorRedirectPath(request.nextUrl.pathname);
  if (!targetPath) return null;
  const studio = studioHostname(hostname);
  if (!studio) return null;
  return NextResponse.redirect(redirectUrl(request, studio, targetPath), 308);
}

export async function middleware(request: NextRequest) {
  const studio = studioHostResponse(request);
  if (studio) return studio;
  const creator = rootCreatorRedirect(request);
  if (creator) return creator;
  const { pathname } = request.nextUrl;
  // Public profile: /@username (Rizieq 2026-12-20) rewrites onto
  // the existing /users/[id] page; the profile API resolves a
  // username as well as an id. Unknown username = real 404.
  const profileMatch = pathname.match(/^\/@([^/]+)\/?$/);
  if (profileMatch) {
    let username = profileMatch[1];
    try { username = decodeURIComponent(username); } catch { return notFoundRewrite(request); }
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(username)) return notFoundRewrite(request);
    try {
      const res = await fetch(`${API_URL}/api/v1/users/${encodeURIComponent(username)}/profile`, { headers: { Accept: "application/json" } });
      await res.body?.cancel().catch(() => undefined);
      if (res.status === 404) return notFoundRewrite(request);
    } catch { /* fail open like novel check */ }
    const url = request.nextUrl.clone();
    url.pathname = `/users/${encodeURIComponent(username)}`;
    return NextResponse.rewrite(url);
  }
  const chapterMatch = pathname.match(/^\/novel\/([^/]+)\/chapter\/([^/]+)\/?$/);
  const detailMatch = chapterMatch
    ? null
    : pathname.match(/^\/novel\/([^/]+)(?:\/opengraph-image)?\/?$/);
  const match = chapterMatch ?? detailMatch;
  if (!match) return NextResponse.next();

  if (chapterMatch && !/^[1-9]\d*$/.test(chapterMatch[2])) {
    return notFoundRewrite(request);
  }
  let slug = match[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return notFoundRewrite(request);
  }
  // ID-only public URLs: slugs (and anything non-UUID) are 404.
  if (!NOVEL_ID_RE.test(slug)) {
    return notFoundRewrite(request);
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }
  // Author/staff private-chapter preview (see header comment).
  if (chapterMatch && request.cookies.get("novelovia_has_session")) {
    return NextResponse.next();
  }
  if (!(await novelExists(slug))) {
    return notFoundRewrite(request);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except API/static/assets: the studio-host rules
  // need the gateway + short paths; novel 404 checks run inside.
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\..*).*)"],
};
