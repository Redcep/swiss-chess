'use client';

import { useActionState } from 'react';
import { loginAction, type LoginState } from '@/app/login/actions';
import { useLocale } from '@/hooks/useLocale';

const initialState: LoginState = { error: null };

export function LoginForm({ next }: { next: string }) {
  const t = useLocale();
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="mt-6 space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
      <input type="hidden" name="next" value={next} />

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-zinc-700">
          {t('auth.passwordLabel')}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
        />
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
      >
        {pending ? t('auth.submitPending') : t('auth.submitIdle')}
      </button>
    </form>
  );
}
