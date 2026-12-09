import { describe, expect, it } from 'vitest';

process.env.SESSION_SECRET = 'a'.repeat(48);
process.env.SITE_PASSWORD = 'correct horse battery';

import { checkSitePassword, createSessionToken, safeRedirectPath, verifySessionToken } from './session';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('session tokens', () => {
  it('accepts a freshly issued token', async () => {
    const token = await createSessionToken();
    expect(await verifySessionToken(token)).toBe(true);
  });

  it('rejects a tampered payload', async () => {
    const token = await createSessionToken();
    const signature = token.split('.')[1];
    const forged = Buffer.from(JSON.stringify({ iat: 0, exp: Number.MAX_SAFE_INTEGER, v: 1 })).toString('base64url');
    expect(await verifySessionToken(`${forged}.${signature}`)).toBe(false);
  });

  it('rejects an expired token', async () => {
    const issuedAt = Date.now();
    const token = await createSessionToken(issuedAt);
    expect(await verifySessionToken(token, issuedAt + 8 * DAY_MS)).toBe(false);
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await createSessionToken();
    const original = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = 'b'.repeat(48);
    try {
      expect(await verifySessionToken(token)).toBe(false);
    } finally {
      process.env.SESSION_SECRET = original;
    }
  });

  it('rejects missing or malformed cookies', async () => {
    expect(await verifySessionToken(undefined)).toBe(false);
    expect(await verifySessionToken('')).toBe(false);
    expect(await verifySessionToken('not-a-token')).toBe(false);
    expect(await verifySessionToken('a.b.c')).toBe(false);
  });
});

describe('site password', () => {
  it('accepts only the exact password', async () => {
    expect(await checkSitePassword('correct horse battery')).toBe(true);
    expect(await checkSitePassword('correct horse batter')).toBe(false);
    expect(await checkSitePassword('')).toBe(false);
  });
});

describe('safeRedirectPath', () => {
  it('keeps same-origin relative paths', () => {
    expect(safeRedirectPath('/tournaments/abc/players')).toBe('/tournaments/abc/players');
  });

  it('rejects absolute and protocol-relative targets', () => {
    expect(safeRedirectPath('https://evil.example')).toBe('/tournaments');
    expect(safeRedirectPath('//evil.example')).toBe('/tournaments');
    expect(safeRedirectPath('/\\evil.example')).toBe('/tournaments');
    expect(safeRedirectPath(undefined)).toBe('/tournaments');
  });
});
