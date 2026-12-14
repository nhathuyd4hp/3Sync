import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDb, migrateDb, type DB } from "@/db/client";

/** Mỗi lần gọi: một file SQLite mới, đã migrate. */
export function testDb(): DB {
  const dir = mkdtempSync(path.join(tmpdir(), "synchub-test-"));
  const db = createDb(path.join(dir, "test.db"));
  migrateDb(db);
  return db;
}
