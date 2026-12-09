import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { mirrorOutbox } from '../db/schema';
import { buildMirrorMessage, type OutgoingMessage } from './codec';
import { DiscordMirrorClient, isRetryableError, loadMirrorConfig, missingMirrorEnv } from './discord-client';
import type { MirrorKind } from './outbox';

export interface MirrorSender {
  send(kind: MirrorKind, message: OutgoingMessage): Promise<void>;
}

type OutboxRow = typeof mirrorOutbox.$inferSelect;

const BATCH_SIZE = 500;
const MAX_GROUPS_PER_TICK = 25;
const ACTIVE_DELAY_MS = 250;
const IDLE_DELAY_MS = 5000;
const ERROR_DELAY_MS = 30_000;

const groupKey = (row: Pick<OutboxRow, 'kind' | 'entityId'>) => `${row.kind}:${row.entityId}`;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Keeps only the newest row per (kind, entity). Older snapshots are superseded. */
export function selectLatestPerGroup(rows: OutboxRow[]): OutboxRow[] {
  const latest = new Map<string, OutboxRow>();
  for (const row of rows) latest.set(groupKey(row), row);
  return [...latest.values()].sort((a, b) => a.seq - b.seq);
}

function markGroupDone(db: Db, row: OutboxRow, lastError: string | null): void {
  db.update(mirrorOutbox)
    .set({ sentAt: new Date().toISOString(), lastError })
    .where(
      and(
        eq(mirrorOutbox.kind, row.kind),
        eq(mirrorOutbox.entityId, row.entityId),
        isNull(mirrorOutbox.sentAt),
        lte(mirrorOutbox.seq, row.seq),
      ),
    )
    .run();
}

/**
 * Sends one batch of pending groups. Returns how many were delivered. A
 * retryable failure throws after recording the attempt, which leaves the rows
 * queued for the next tick. A permanent failure is logged and marked done so it
 * cannot block the queue forever.
 */
export async function drainOnce(db: Db, sender: MirrorSender): Promise<number> {
  const pending = db
    .select()
    .from(mirrorOutbox)
    .where(isNull(mirrorOutbox.sentAt))
    .orderBy(asc(mirrorOutbox.seq))
    .limit(BATCH_SIZE)
    .all();

  const groups = selectLatestPerGroup(pending).slice(0, MAX_GROUPS_PER_TICK);
  let delivered = 0;

  for (const row of groups) {
    try {
      await sender.send(row.kind as MirrorKind, buildMirrorMessage(row));
    } catch (error) {
      const message = errorText(error);
      if (isRetryableError(error)) {
        db.update(mirrorOutbox)
          .set({ attempts: sql`${mirrorOutbox.attempts} + 1`, lastError: message })
          .where(eq(mirrorOutbox.seq, row.seq))
          .run();
        throw error;
      }
      console.error(`[mirror] permanent failure for ${groupKey(row)}: ${message}`);
      markGroupDone(db, row, message);
      continue;
    }

    markGroupDone(db, row, null);
    delivered++;
  }

  return delivered;
}

/**
 * Starts the backup loop once per process. If the Discord settings are
 * missing, the loop does not start, but writes still accumulate in the outbox
 * and will be delivered once the settings are added.
 */
export function startMirrorWorker(db: Db, env: Record<string, string | undefined> = process.env): void {
  const state = globalThis as typeof globalThis & { __swissChessMirrorStarted?: boolean };
  if (state.__swissChessMirrorStarted) return;

  const config = loadMirrorConfig(env);
  if (!config) {
    const missing = missingMirrorEnv(env);
    console.warn(`[mirror] backup disabled; missing settings: ${missing.join(', ')}`);
    return;
  }
  state.__swissChessMirrorStarted = true;

  const client = new DiscordMirrorClient(config);

  const tick = async () => {
    let delay = IDLE_DELAY_MS;
    try {
      const delivered = await drainOnce(db, client);
      delay = delivered > 0 ? ACTIVE_DELAY_MS : IDLE_DELAY_MS;
    } catch (error) {
      console.error(`[mirror] delivery paused, will retry: ${errorText(error)}`);
      delay = ERROR_DELAY_MS;
    }
    setTimeout(tick, delay);
  };

  setTimeout(tick, 500);
}
