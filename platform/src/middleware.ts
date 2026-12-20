import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { previewPagePath } from "@/lib/designPreview";
import { getToken } from "next-auth/jwt";
import { topicDocumentPath, catalogDocumentPath, missingCatalogDocument, CATALOG_NOT_FOUND_HTML, officialEditionBasePath, syntheticOfficialRedirect } from "@/lib/catalogRouteGuard";
import { SITE_URL } from "@/lib/site";

/**
 * Holds OAuth signups on /welcome until they choose a PlayBound username.
 *
 * Enforced in middleware rather than per-page so there is no route that
 * forgets the check. Without it a Google signup could post a review under the
 * `pb_<hex>` placeholder, which would then be visible forever.
 */

/** Reachable while the gate is up. Everything else redirects to /welcome. */
const ALLOWED_PREFIXES = [
  "/welcome",
  "/api/auth", // NextAuth endpoints + the username claim route
  "/about",
  "/privacy",
  "/terms",
];

/*
 * NextAuth's session cookie, both names it uses. Checked directly because
 * getToken() decrypts the JWT before it can tell us there was nothing to
 * decrypt, and this gate only ever fires for a signed-in OAuth account that has
 * not chosen a username yet. Anonymous traffic — most of it, on a site that
 * lives on search — carries neither cookie and can skip the crypto entirely.
 * Launcher API calls authenticate with a Bearer token rather than a cookie, so
 * they take this path too.
 */
const SESSION_COOKIE_PREFIXES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

/** True if a session cookie is present in any form NextAuth v4 writes it. */
function hasSessionCookie(req: NextRequest): boolean {
  // Prefix rather than exact name: a JWT over the 4KB cookie limit is split
  // into .0/.1 chunks, and an exact match would miss those and wave the
  // request through without checking whether a username is still needed.
  return req.cookies
    .getAll()
    .some((c) => SESSION_COOKIE_PREFIXES.some((p) => c.name === p || c.name.startsWith(`${p}.`)));
}

export async function middleware(req: NextRequest) {
  const { pathname: incomingPath, search } = req.nextUrl;
  const previewPath = previewPagePath(incomingPath);
  const pathname = previewPath ?? incomingPath;
  // Preserve established canonical URLs when retiring the design preview.
  const proceed = () => {
    if (previewPath === null) return NextResponse.next();
    const destination = req.nextUrl.clone();
    destination.pathname = previewPath;
    return NextResponse.redirect(destination, 308);
  };

  if (ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return proceed();
  }

  if (!hasSessionCookie(req)) {
    if (!previewPath && (req.method === "GET" || req.method === "HEAD") &&
        !req.headers.has("rsc") && !req.headers.has("next-router-prefetch") &&
        (topicDocumentPath(pathname) || catalogDocumentPath(pathname) || officialEditionBasePath(pathname))) {
      // Fixed trusted origin, never an arbitrary incoming Host header. Local
      // development talks to its own route handler; previews fail open if gated.
      const origin = process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1"].includes(req.nextUrl.hostname)
        ? req.nextUrl.origin : SITE_URL;
      if (officialEditionBasePath(pathname)) {
        const target = await syntheticOfficialRedirect(pathname, origin);
        if (target) {
          const destination = req.nextUrl.clone();
          destination.pathname = target;
          return NextResponse.redirect(destination, { status: 308, headers: { "Cache-Control": "private, no-store" } });
        }
      }
      if (await missingCatalogDocument(pathname, origin)) {
        return new NextResponse(req.method === "HEAD" ? null : CATALOG_NOT_FOUND_HTML, {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, follow", "Cache-Control": "private, no-store" },
        });
      }
    }
    return proceed();
  }

  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });

  if (!token?.needsUsername) return proceed();

  const url = req.nextUrl.clone();
  url.pathname = "/welcome";
  url.search = "";
  // Send them back where they were headed once the username is claimed.
  const target = `${incomingPath}${search}`;
  if (target && target !== "/") url.searchParams.set("next", target);
  return NextResponse.redirect(url);
}

export const config = {
  /**
   * Skip Next internals, static assets and files with extensions. The matcher
   * does the cheap filtering so getToken only runs on real page requests.
   *
   * `api/presence` and `api/couch` are skipped too, because they are the two
   * highest-frequency paths on the site — a heartbeat per tab per minute, and a
   * controller signal poll every 500ms while a phone is connecting — and a
   * signed-in request to either was paying a full JWT decrypt here on top of
   * the getServerSession() the route itself does.
   *
   * Safe to skip specifically because the gate has nothing to enforce on them:
   * it exists to stop a placeholder `pb_<hex>` account creating content under
   * that name, and neither family creates any. Both authenticate on their own
   * (couch by controller token), and both are called by XHR, where a redirect
   * to /welcome would be parsed as JSON and break the caller rather than gate
   * it. Content-creating routes stay matched — do not widen this to `api`.
   *
   * Both carry a trailing slash so they exclude a path segment rather than a
   * name prefix: bare `api/presence` would also un-gate a future
   * `/api/presence-admin`, which is not what this is claiming to allow.
   */
  matcher: ["/((?!_next/static|_next/image|api/presence/|api/couch/|favicon.ico|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|llms.txt|.*\\..*).*)"],
};
