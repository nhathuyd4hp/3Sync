import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

export function createDb(file: string): DB {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export function migrateDb(db: DB): void {
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
}

export function dbPath(): string {
  return process.env.DB_PATH ?? "./data/synchub.db";
}

const g = globalThis as unknown as { __synchubDb?: DB };

export function getDb(): DB {
  if (!g.__synchubDb) {
    const file = dbPath();
    mkdirSync(path.dirname(file), { recursive: true });
    g.__synchubDb = createDb(file);
  }
  return g.__synchubDb;
}
