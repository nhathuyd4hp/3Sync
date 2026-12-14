import { describe, expect, it } from "vitest";
import { testDb } from "../helpers/db";
import { freshBucket, minioConn } from "../helpers/minio";
import { createConnection } from "@/server/connections";
import { listBuckets } from "@/server/connection-test";

describe("listBuckets", () => {
  it("trả tên bucket đã sắp xếp, có bucket vừa tạo", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a"));
    const bucket = await freshBucket("a", { x: "1" });
    const r = await listBuckets(db, c.id);
    if (!r.ok) throw new Error(r.message);
    expect(r.buckets).toContain(bucket);
    expect(r.buckets).toEqual([...r.buckets].sort());
  });

  it("secret sai: ok false, không lộ secret", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a", { secretAccessKey: "WRONG-SECRET-123" }));
    const r = await listBuckets(db, c.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).not.toContain("WRONG-SECRET-123");
  });
});
