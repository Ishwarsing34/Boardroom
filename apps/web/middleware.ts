import { NextResponse, type NextRequest } from "next/server";

/** Sends visitors without a session cookie to /auth. The API still checks the session on every call. */
export function middleware(req: NextRequest) {
  if (!req.cookies.get("cc_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/auth";
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*", "/room/:path*", "/replay/:path*"] };
