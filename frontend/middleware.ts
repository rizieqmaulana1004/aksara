import { NextResponse, type NextRequest } from "next/server";

// Invalid chapter numbers (/novel/{slug}/chapter/abc, /0, /-1)
// must be a REAL 404. Inside the page, notFound() lands after the
// loading shell has streamed and degrades to a soft-404 (200).
// The check is a pure regex on the path — no API fetch — so it
// costs nothing on valid reader URLs. The rewrite target renders
// the branded not-found UI inside the app shell.
export function middleware(request: NextRequest) {
  const match = request.nextUrl.pathname.match(
    /^\/novel\/[^/]+\/chapter\/([^/]+)\/?$/,
  );
  if (match && !/^[1-9]\d*$/.test(match[1])) {
    const url = request.nextUrl.clone();
    url.pathname = "/404";
    return NextResponse.rewrite(url, { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/novel/:slug/chapter/:number",
};
