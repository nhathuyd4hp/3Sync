import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb } from "../helpers/db";
import { connections, jobs, runFiles, runs } from "@/db/schema";
import { isUniqueViolation } from "@/lib/errors";
import type { DB } from "@/db/client";

function insertJob(db: DB): string {
  const c = db.insert(connections).values({
    name: "c1", provider: "Minio", region: "us-east-1", endpoint: "http://x", pathStyle: true,
    secretEnc: Buffer.from("x"), keyHint: "…abcd",
  }).returning().get();
  db.insert(jobs).values({
    id: "job_0001", name: "j1", mode: "copy",
    srcConnectionId: c.id, srcBucket: "a", srcPrefix: "", dstConnectionId: c.id, dstBucket: "b", dstPrefix: "",
    compare: "checksum", include: [], exclude: [],
  }).run();
  return "job_0001";
}

describe("schema", () => {
  it("chỉ một run đang hoạt động trên mỗi job", () => {
    const db = testDb(); const jobId = insertJob(db);
    db.insert(runs).values({ jobId, trigger: "manual", status: "queued" }).run();
    let err: unknown;
    try { db.insert(runs).values({ jobId, trigger: "manual", status: "running" }).run(); } catch (e) { err = e; }
    expect(err).toBeDefined();
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("cho phép run mới khi run cũ đã kết thúc", () => {
    const db = testDb(); const jobId = insertJob(db);
    db.insert(runs).values({ jobId, trigger: "manual", status: "success" }).run();
    expect(() => db.insert(runs).values({ jobId, trigger: "manual", status: "queued" }).run()).not.toThrow();
  });

  it("xoá run thì xoá luôn run_files", () => {
    const db = testDb(); const jobId = insertJob(db);
    const r = db.insert(runs).values({ jobId, trigger: "manual", status: "success" }).returning().get();
    db.insert(runFiles).values({ runId: r.id, path: "a.txt", op: "copy", result: "ok" }).run();
    db.delete(runs).where(eq(runs.id, r.id)).run();
    expect(db.select().from(runFiles).all()).toHaveLength(0);
  });

  it("giá trị mặc định của job: transfers 8, ngưỡng 5, không nháp", () => {
    const db = testDb(); const jobId = insertJob(db);
    const j = db.select().from(jobs).where(eq(jobs.id, jobId)).get()!;
    expect(j.transfers).toBe(8); expect(j.deleteThresholdPct).toBe(5); expect(j.draft).toBe(false);
    expect(j.createdAt).toBeInstanceOf(Date);
  });
});
