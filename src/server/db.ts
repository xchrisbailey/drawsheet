import { mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { dataDir } from "./env.ts";
import { relations } from "./relations.ts";

export type Db = BetterSQLite3Database<typeof relations>;
export type Sqlite = Database.Database;

/** Opens a SQLite database file (or `:memory:`) with WAL and foreign-key enforcement. */
export function openSqlite(file: string): Sqlite {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return sqlite;
}

export function createDb(sqlite: Sqlite): Db {
  return drizzle({ client: sqlite, relations });
}

export function dbPath(dir = dataDir()): string {
  return join(dir, "drawsheet.db");
}

type Shared = { sqlite: Sqlite; db: Db };
const KEY = Symbol.for("drawsheet.db");
const store = globalThis as Record<symbol, Shared | undefined>;

export function getDatabase(): Shared {
  let shared = store[KEY];
  if (!shared) {
    const dir = dataDir();
    mkdirSync(dir, { recursive: true });
    const sqlite = openSqlite(dbPath(dir));
    shared = { sqlite, db: createDb(sqlite) };
    store[KEY] = shared;
  }
  return shared;
}
