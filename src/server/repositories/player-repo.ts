import { and, eq, isNull } from 'drizzle-orm';
import { v4 as uuid } from 'uuid';
import type { DbOrTx } from '../db/client';
import { players } from '../db/schema';
import { mirrorPlayers } from '../mirror/snapshots';

export interface PlayerRow {
  id: string;
  tournamentId: string;
  name: string;
  rating: number | null;
  withdrawnAt: string | null;
  createdAt: string;
}

export function addPlayers(db: DbOrTx, tournamentId: string, input: { name: string; rating?: number | null }[]): PlayerRow[] {
  if (input.length === 0) return [];
  const rows = db
    .insert(players)
    .values(input.map((p) => ({ id: uuid(), tournamentId, name: p.name, rating: p.rating ?? null })))
    .returning()
    .all() as PlayerRow[];
  mirrorPlayers(db, tournamentId);
  return rows;
}

export function listPlayers(db: DbOrTx, tournamentId: string): PlayerRow[] {
  return db.select().from(players).where(eq(players.tournamentId, tournamentId)).all() as PlayerRow[];
}

export function listActivePlayers(db: DbOrTx, tournamentId: string): PlayerRow[] {
  return db
    .select()
    .from(players)
    .where(and(eq(players.tournamentId, tournamentId), isNull(players.withdrawnAt)))
    .all() as PlayerRow[];
}

export function withdrawPlayer(db: DbOrTx, playerId: string): void {
  const player = db.select().from(players).where(eq(players.id, playerId)).all()[0];
  if (!player) return;
  db.update(players).set({ withdrawnAt: new Date().toISOString() }).where(eq(players.id, playerId)).run();
  mirrorPlayers(db, player.tournamentId);
}
