import { resolve } from "node:path";
import { getDatabase } from "./db.ts";
import { runMigrations } from "./migrate.ts";

export default function migratePlugin() {
  const { sqlite, db } = getDatabase();
  const migrationsFolder = resolve(process.cwd(), "drizzle");
  runMigrations(sqlite, db, { migrationsFolder });
}
