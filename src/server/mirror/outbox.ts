import type { DbOrTx } from '../db/client';
import { mirrorOutbox } from '../db/schema';

export type MirrorKind = 'tournament' | 'players' | 'round' | 'games' | 'result_audit' | 'pairing_invalidation';

export interface MirrorEntry {
  kind: MirrorKind;
  /** Snapshot kinds use the owning record's id, so repeated writes coalesce. Event kinds use their own id. */
  entityId: string;
  tournamentId: string;
  /** Short human-readable line shown at the top of the backup message. */
  summary: string;
  payload: unknown;
}

/** Appends a backup entry. Call inside the same transaction as the write it describes. */
export function enqueueMirror(db: DbOrTx, entry: MirrorEntry): void {
  db.insert(mirrorOutbox)
    .values({
      kind: entry.kind,
      entityId: entry.entityId,
      tournamentId: entry.tournamentId,
      summary: entry.summary.slice(0, 200),
      payload: entry.payload,
    })
    .run();
}
