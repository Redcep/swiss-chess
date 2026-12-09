/**
 * Site-wide password gate primitives. Uses only Web Crypto so the same code
 * runs in the Next.js proxy (Edge/Node) and in Node route handlers and tests.
 *
 * Token format: base64url(payload) + "." + base64url(HMAC-SHA256(payload)).
 * The payload is `{ iat, exp, v }`. The signing key is SESSION_SECRET, which
 * is deliberately separate from SITE_PASSWORD so that rotating one does not
 * silently change the other.
 */

export const COOKIE_NAME = 'sc_session';
export const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

const MIN_SECRET_LENGTH = 32;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getSessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.SITE_PASSWORD) && getSessionSecret() !== null;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function createSessionToken(now: number = Date.now()): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) throw new Error(`SESSION_SECRET must be set (at least ${MIN_SECRET_LENGTH} characters)`);

  const payload = toBase64Url(
    encoder.encode(JSON.stringify({ iat: now, exp: now + MAX_AGE_SECONDS * 1000, v: 1 })),
  );
  const signature = await crypto.subtle.sign('HMAC', await importHmacKey(secret), encoder.encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns true only for a correctly signed, unexpired token. Never throws. */
export async function verifySessionToken(token: string | undefined, now: number = Date.now()): Promise<boolean> {
  if (!token) return false;
  const secret = getSessionSecret();
  if (!secret) return false;

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return false;

  const signatureBytes = fromBase64Url(signature);
  if (!signatureBytes) return false;

  // crypto.subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify(
    'HMAC',
    await importHmacKey(secret),
    signatureBytes,
    encoder.encode(payload),
  );
  if (!valid) return false;

  const body = fromBase64Url(payload);
  if (!body) return false;
  try {
    const data = JSON.parse(decoder.decode(body)) as { exp?: unknown };
    return typeof data.exp === 'number' && data.exp > now;
  } catch {
    return false;
  }
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

/**
 * Compares the submitted password with SITE_PASSWORD. Both sides are hashed
 * first so the comparison always runs over equal-length buffers and does not
 * leak the password's length.
 */
export async function checkSitePassword(input: string): Promise<boolean> {
  const expected = process.env.SITE_PASSWORD;
  if (!expected) return false;

  const [a, b] = await Promise.all([sha256(input), sha256(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

/** Only allows same-origin relative paths, so `?next=` cannot become an open redirect. */
export function safeRedirectPath(value: unknown): string {
  if (typeof value !== 'string') return '/tournaments';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/tournaments';
  if (value === '/login' || value.startsWith('/login?')) return '/tournaments';
  return value;
}
