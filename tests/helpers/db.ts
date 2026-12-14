import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDb, migrateDb, type DB } from "@/db/client";
import { connections, jobs } from "@/db/schema";

/** Mỗi lần gọi: một file SQLite mới, đã migrate. */
export function testDb(): DB {
  const dir = mkdtempSync(path.join(tmpdir(), "synchub-test-"));
  const db = createDb(path.join(dir, "test.db"));
  migrateDb(db);
  return db;
}

/** Tạo connection (nếu chưa có) và một job tối thiểu. */
export function seedJob(db: DB, id: string, over: Partial<typeof jobs.$inferInsert> = {}): string {
  let c = db.select().from(connections).get();
  c ??= db.insert(connections).values({
    name: "seed", provider: "Minio", region: "us-east-1", endpoint: "http://x", pathStyle: true,
    secretEnc: Buffer.from("x"), keyHint: "…seed",
  }).returning().get();
  db.insert(jobs).values({
    id, name: id.replace("_", "-"), mode: "copy", srcConnectionId: c.id, srcBucket: "a", srcPrefix: "",
    dstConnectionId: c.id, dstBucket: "b", dstPrefix: "", compare: "checksum", include: [], exclude: [], ...over,
  }).run();
  return id;
}
