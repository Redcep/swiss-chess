import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/LoginForm';
import { t } from '@/lib/i18n';
import { hasValidSession } from '@/server/auth/require-session';
import { safeRedirectPath } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await hasValidSession()) redirect('/tournaments');

  const { next } = await searchParams;

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-zinc-900">{t('auth.title')}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t('auth.subtitle')}</p>
        <LoginForm next={safeRedirectPath(next)} />
      </div>
    </main>
  );
}
