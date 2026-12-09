import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_NAME, verifySessionToken } from './server/auth/session';

/** Routes reachable without a session. `/login` also hosts the login server action (POST). */
const PUBLIC_PATHS = new Set(['/login']);

/**
 * First line of defense: every request except public paths needs a valid
 * session cookie. Page navigations are redirected to /login; other requests
 * (API routes, server action POSTs) get a 401. Individual actions and route
 * handlers re-check the session themselves.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const authenticated = await verifySessionToken(request.cookies.get(COOKIE_NAME)?.value);
  if (authenticated) return NextResponse.next();

  const isNavigation =
    (request.method === 'GET' || request.method === 'HEAD') &&
    !pathname.startsWith('/api/') &&
    !request.headers.has('next-action');

  if (isNavigation) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    if (pathname !== '/') loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return new NextResponse('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
