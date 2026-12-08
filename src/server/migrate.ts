import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Db, Sqlite } from "./db.ts";

type Options = {
  migrationsFolder: string;
};

export function pendingMigrations(sqlite: Sqlite, migrationsFolder: string): Array<string> {
  const files = readMigrationFiles({ migrationsFolder });
  const table = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'")
    .get();

  const appliedHashes = new Set<string>();
  if (table) {
    const rows = sqlite.prepare("SELECT hash FROM __drizzle_migrations").all();
    for (const row of rows) {
      if (
        typeof row === "object" &&
        row !== null &&
        "hash" in row &&
        typeof row.hash === "string"
      ) {
        appliedHashes.add(row.hash);
      }
    }
  }

  return files.filter((m) => !appliedHashes.has(m.hash)).map((m) => m.name);
}

/** Applies pending SQLite migrations cleanly (safe for local SQLite and D1-compatible SQL). */
export function runMigrations(sqlite: Sqlite, db: Db, options: Options): Array<string> {
  const pending = pendingMigrations(sqlite, options.migrationsFolder);
  if (pending.length === 0) {
    return [];
  }
  migrate(db, { migrationsFolder: options.migrationsFolder });
  return pending;
}
