import { redirect } from 'next/navigation';
import { hasValidSession } from '@/server/auth/require-session';

export const dynamic = 'force-dynamic';

/** Second line of defense for every /tournaments page, independent of the proxy. */
export default async function TournamentsLayout({ children }: { children: React.ReactNode }) {
  if (!(await hasValidSession())) redirect('/login');
  return children;
}
