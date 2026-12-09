import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';
import { startMirrorWorker } from '../mirror/worker';

export type Db = ReturnType<typeof drizzle<typeof schema>>;
/** A transaction handle, as passed into `db.transaction((tx) => ...)`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** What repository functions accept: the top-level `db`, or a `tx` from an in-flight transaction. */
export type DbOrTx = Db | Tx;

export function createDb(sqlitePath: string): Db {
  const sqlite = new Database(sqlitePath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  return drizzle(sqlite, { schema });
}

export function migrateDb(db: Db): void {
  migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle/migrations') });
}

const globalForDb = globalThis as typeof globalThis & { __swissChessDb?: Db };

function getSingleton(): Db {
  // Stored on globalThis so Next.js dev-mode module re-evaluation does not open
  // a second connection (or a second backup worker) to the same file.
  if (!globalForDb.__swissChessDb) {
    const db = createDb(process.env.DATABASE_PATH ?? './data/swiss-chess.db');
    // Migrations are idempotent (drizzle tracks what has run).
    migrateDb(db);
    globalForDb.__swissChessDb = db;
    startMirrorWorker(db);
  }
  return globalForDb.__swissChessDb;
}

// Lazy: importing this module (for example `createDb` in tests, which use their
// own in-memory instance) must not open or migrate the on-disk database.
export const db: Db = new Proxy({} as Db, {
  get(_target, prop, _receiver) {
    const real = getSingleton();
    const value = Reflect.get(real as object, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});
