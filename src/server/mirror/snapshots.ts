import { asc, eq } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { games, pairingInvalidations, players, resultEditAudit, rounds, tournaments } from '../db/schema';
import { enqueueMirror } from './outbox';

/*
 * Each function reads the current state of one record group and queues it for
 * backup. Snapshot kinds (tournament, players, round, games) carry the full
 * current state, so the worker only needs to send the newest one. Event kinds
 * (result_audit, pairing_invalidation) are append-only.
 */

export function mirrorTournament(db: DbOrTx, tournamentId: string): void {
  const row = db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).all()[0];
  if (!row) return;
  enqueueMirror(db, {
    kind: 'tournament',
    entityId: row.id,
    tournamentId: row.id,
    summary: `Turnuva: ${row.name} · ${row.status} · ${row.totalRounds} tur`,
    payload: { tournament: row },
  });
}

export function mirrorPlayers(db: DbOrTx, tournamentId: string): void {
  const rows = db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournamentId))
    .orderBy(asc(players.createdAt))
    .all();
  enqueueMirror(db, {
    kind: 'players',
    entityId: tournamentId,
    tournamentId,
    summary: `Oyuncu listesi · ${rows.length} kayıt`,
    payload: { tournamentId, players: rows },
  });
}

export function mirrorRound(db: DbOrTx, roundId: string): void {
  const row = db.select().from(rounds).where(eq(rounds.id, roundId)).all()[0];
  if (!row) return;
  enqueueMirror(db, {
    kind: 'round',
    entityId: row.id,
    tournamentId: row.tournamentId,
    summary: `Tur ${row.roundNumber} · ${row.status}`,
    payload: { round: row },
  });
}

export function mirrorGames(db: DbOrTx, roundId: string): void {
  const round = db.select().from(rounds).where(eq(rounds.id, roundId)).all()[0];
  if (!round) return;
  const rows = db.select().from(games).where(eq(games.roundId, roundId)).orderBy(asc(games.boardNumber)).all();
  enqueueMirror(db, {
    kind: 'games',
    entityId: round.id,
    tournamentId: round.tournamentId,
    summary: `Tur ${round.roundNumber} maçları · ${rows.length} masa`,
    payload: { roundId: round.id, roundNumber: round.roundNumber, games: rows },
  });
}

export function mirrorResultAudit(db: DbOrTx, auditId: string): void {
  const audit = db.select().from(resultEditAudit).where(eq(resultEditAudit.id, auditId)).all()[0];
  if (!audit) return;
  const game = db.select().from(games).where(eq(games.id, audit.gameId)).all()[0];
  if (!game) return;
  enqueueMirror(db, {
    kind: 'result_audit',
    entityId: audit.id,
    tournamentId: game.tournamentId,
    summary: `Sonuç düzenlendi · ${audit.oldResult ?? '-'} → ${audit.newResult ?? '-'}`,
    payload: audit,
  });
}

export function mirrorPairingInvalidation(db: DbOrTx, invalidationId: string): void {
  const row = db.select().from(pairingInvalidations).where(eq(pairingInvalidations.id, invalidationId)).all()[0];
  if (!row) return;
  enqueueMirror(db, {
    kind: 'pairing_invalidation',
    entityId: row.id,
    tournamentId: row.tournamentId,
    summary: `Eşleşme geçersiz · tur ${row.sourceRoundNumber} sonrası · ${row.invalidatedGames} maç`,
    payload: row,
  });
}
