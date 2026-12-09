import { cookies } from 'next/headers';
import { COOKIE_NAME, verifySessionToken } from './session';

/** For Server Components and layouts. */
export async function hasValidSession(): Promise<boolean> {
  const jar = await cookies();
  return verifySessionToken(jar.get(COOKIE_NAME)?.value);
}

export class UnauthorizedError extends Error {
  constructor() {
    super('UNAUTHORIZED');
    this.name = 'UnauthorizedError';
  }
}

/**
 * For server actions. Server actions are reachable by direct POST, so every
 * exported action must call this itself; the proxy alone is not sufficient.
 */
export async function requireSession(): Promise<void> {
  if (!(await hasValidSession())) throw new UnauthorizedError();
}

/** For route handlers. Returns a 401 response when unauthenticated, otherwise null. */
export async function sessionGuard(): Promise<Response | null> {
  if (await hasValidSession()) return null;
  return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
}
