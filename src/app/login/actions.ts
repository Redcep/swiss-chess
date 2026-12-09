'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { t } from '@/lib/i18n';
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from '@/server/auth/rate-limit';
import {
  COOKIE_NAME,
  MAX_AGE_SECONDS,
  checkSitePassword,
  createSessionToken,
  isAuthConfigured,
  safeRedirectPath,
} from '@/server/auth/session';

export interface LoginState {
  error: string | null;
}

export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  if (!isAuthConfigured()) return { error: t('auth.notConfigured') };

  const requestHeaders = await headers();
  const clientKey =
    requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || requestHeaders.get('x-real-ip') || 'direct';

  if (isLoginBlocked(clientKey)) return { error: t('auth.tooManyAttempts') };

  const password = formData.get('password');
  const valid = typeof password === 'string' && password.length > 0 && (await checkSitePassword(password));
  if (!valid) {
    recordLoginFailure(clientKey);
    return { error: t('auth.invalid') };
  }

  clearLoginFailures(clientKey);
  const token = await createSessionToken();
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });

  return redirect(safeRedirectPath(formData.get('next')));
}
