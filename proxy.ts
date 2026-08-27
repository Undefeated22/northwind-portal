import { NextResponse, type NextRequest } from "next/server";

/**
 * OPTIMISTIC check only.
 *
 * The Next docs are explicit that proxy is not a session-management or
 * authorization solution: it must not do slow data fetching, so it cannot hit
 * the database to find out whether a session is actually valid. All it does
 * here is bounce requests that carry no session cookie at all, which saves a
 * render. Real authorization lives in lib/auth/dal.ts and runs server-side on
 * every protected read and every mutation.
 */
const SESSION_COOKIE = "helix_session";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasCookie = request.cookies.has(SESSION_COOKIE);

  if (!hasCookie) {
    const url = new URL("/sign-in", request.url);
    // Come back to where they were aiming, once signed in.
    if (pathname !== "/app") url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // The portal only. Auth routes, the marketing site and static assets are open.
  matcher: ["/app/:path*"],
};
