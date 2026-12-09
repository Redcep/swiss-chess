import { describe, expect, it } from 'vitest';
import { mirrorOutbox } from '../db/schema';
import * as tournamentRepo from '../repositories/tournament-repo';
import { createTestDb } from '../services/test-db';
import { drainOnce, type MirrorSender } from './worker';

describe('mirror worker', () => {
  it('coalesces repeated snapshots of one record into a single send with the latest state', async () => {
    const db = createTestDb();
    const tournament = tournamentRepo.createTournament(db, { name: 'Test', totalRounds: 3 });
    tournamentRepo.setTournamentStatus(db, tournament.id, 'in_progress');
    tournamentRepo.setTournamentStatus(db, tournament.id, 'completed');

    const sent: string[] = [];
    const sender: MirrorSender = {
      send: async (_kind, message) => {
        sent.push(message.content);
      },
    };

    const delivered = await drainOnce(db, sender);

    expect(delivered).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('"status":"completed"');
    expect(db.select().from(mirrorOutbox).all().every((row) => row.sentAt !== null)).toBe(true);
  });

  it('keeps rows queued when delivery fails with a retryable error', async () => {
    const db = createTestDb();
    tournamentRepo.createTournament(db, { name: 'Retry', totalRounds: 2 });

    const failing: MirrorSender = {
      send: async () => {
        throw new Error('network down');
      },
    };

    await expect(drainOnce(db, failing)).rejects.toThrow('network down');
    const pending = db.select().from(mirrorOutbox).all().filter((row) => row.sentAt === null);
    expect(pending.length).toBeGreaterThan(0);
    expect(pending[0]!.attempts).toBe(1);
  });
});
