import { sessionGuard } from '@/server/auth/require-session';
import { db } from '@/server/db/client';
import { exportStandingsCsv } from '@/server/services/export-service';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await sessionGuard();
  if (denied) return denied;
  const { id } = await params;
  const csv = await exportStandingsCsv(db, id);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="standings.csv"',
    },
  });
}
