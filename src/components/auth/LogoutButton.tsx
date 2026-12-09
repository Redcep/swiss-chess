import { logoutAction } from '@/server/actions/auth-actions';
import { t } from '@/lib/i18n';

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button type="submit" className="text-xs text-zinc-500 hover:text-zinc-900 hover:underline">
        {t('auth.logout')}
      </button>
    </form>
  );
}
