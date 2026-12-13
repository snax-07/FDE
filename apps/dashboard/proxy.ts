import { NextResponse, type NextRequest } from "next/server"

/**
 * The session cookie is HttpOnly and set by the API origin, so middleware here
 * cannot see whether someone is signed in. Guessing from a readable cookie was
 * how the old version worked, and it redirected signed-out users into the app
 * and signed-in users back to the login screen.
 *
 * Auth is therefore decided in one place: app/(app)/layout.tsx asks /auth/me and
 * redirects on a 401. This middleware only normalises a couple of paths.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === "/dashboard" || pathname.startsWith("/v1/")) {
    const url = request.nextUrl.clone()
    url.pathname = "/workspaces"
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
