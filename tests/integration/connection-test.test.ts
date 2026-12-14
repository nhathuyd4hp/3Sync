import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb } from "../helpers/db";
import { freshBucket, minioConn } from "../helpers/minio";
import { connections } from "@/db/schema";
import { createConnection } from "@/server/connections";
import { testConnection } from "@/server/connection-test";

describe("testConnection", () => {
  it("MinIO đúng: ok, đếm bucket, ghi last_check", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a"));
    await freshBucket("a", {});
    const r = await testConnection(db, c.id);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^Kết nối OK · \d+ bucket$/);
    const row = db.select().from(connections).where(eq(connections.id, c.id)).get()!;
    expect(row.lastCheckOk).toBe(true);
    expect(row.lastCheckAt).toBeInstanceOf(Date);
    expect(row.lastCheckError).toBeNull();
  });

  it("có bucket: đếm object cấp đầu", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a"));
    const bucket = await freshBucket("a", { x: "1", "y/z": "2" });
    expect(await testConnection(db, c.id, bucket)).toEqual({ ok: true, message: "Đọc được bucket · 2 object ở cấp đầu" });
    expect(await testConnection(db, c.id, bucket, "/y/")).toEqual({ ok: true, message: "Đọc được bucket · 1 object ở cấp đầu" });
  });

  it("bucket không tồn tại: ok false", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a"));
    const r = await testConnection(db, c.id, "khong-co-bucket-nay");
    expect(r.ok).toBe(false);
    expect(r.message).toBeTruthy();
  });

  it("secret sai: ok false, không lộ secret", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a", { secretAccessKey: "WRONG-SECRET-123" }));
    const r = await testConnection(db, c.id);
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain("WRONG-SECRET-123");
    const row = db.select().from(connections).where(eq(connections.id, c.id)).get()!;
    expect(row.lastCheckOk).toBe(false);
    expect(row.lastCheckError).toBe(r.message);
    expect(row.lastCheckError).not.toContain("WRONG-SECRET-123");
  });
});
