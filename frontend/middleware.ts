import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/admin", "/employee", "/manager", "/customer"];
const COOKIE = process.env.SESSION_COOKIE_NAME || "warlords_session";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const portal = PROTECTED.find((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  if (!portal) return NextResponse.next();
  if (request.cookies.get(COOKIE)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/login/${portal.slice(1)}`;
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin/:path*", "/employee/:path*", "/manager/:path*", "/customer/:path*"],
};
