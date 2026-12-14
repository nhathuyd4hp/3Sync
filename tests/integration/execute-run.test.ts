import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb } from "../helpers/db";
import { freshBucket, listBucket, minioConn } from "../helpers/minio";
import { jobs, runFiles, runs } from "@/db/schema";
import { createConnection, type ConnectionInput } from "@/server/connections";
import { executeRun } from "@/runner/execute-run";
import type { DB } from "@/db/client";

type Setup = {
  mode?: "copy" | "mirror"; src: Record<string, string>; dst: Record<string, string>;
  trigger?: "manual" | "dry_run"; approvedDelete?: number; cancelRequested?: boolean; dstConn?: Partial<ConnectionInput>;
};

async function setup(s: Setup) {
  const db = testDb();
  const a = createConnection(db, minioConn("a"));
  const b = createConnection(db, minioConn("b", s.dstConn));
  const srcBucket = await freshBucket("a", s.src);
  const dstBucket = await freshBucket("b", s.dst);
  db.insert(jobs).values({
    id: "job_0001", name: "j", mode: s.mode ?? "copy", srcConnectionId: a.id, srcBucket, srcPrefix: "",
    dstConnectionId: b.id, dstBucket, dstPrefix: "", compare: "checksum", include: [], exclude: [],
  }).run();
  const run = db.insert(runs).values({
    jobId: "job_0001", trigger: s.trigger ?? "manual", status: "queued",
    approvedDelete: s.approvedDelete ?? null, cancelRequested: s.cancelRequested ?? false,
  }).returning().get();
  return { db, runId: run.id, srcBucket, dstBucket };
}
const getRun = (db: DB, id: number) => db.select().from(runs).where(eq(runs.id, id)).get()!;
const files = (db: DB, id: number) => db.select().from(runFiles).where(eq(runFiles.runId, id)).all();
const many = (n: number, pre = "f") => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${pre}${i}.txt`, `body ${i}`]));

describe("executeRun", () => {
  it("copy: chép file mới, success", async () => {
    const { db, runId, dstBucket } = await setup({ src: { "a.txt": "A", "thư mục/b c.txt": "BC" }, dst: {} });
    await executeRun(db, runId);
    const r = getRun(db, runId);
    expect(r.status).toBe("success");
    expect(r.copied).toBe(2);
    expect(r.plannedCopy).toBe(2);
    expect(r.startedAt).not.toBeNull(); expect(r.finishedAt).not.toBeNull();
    expect(await listBucket("b", dstBucket)).toEqual(["a.txt", "thư mục/b c.txt"]);
    expect(files(db, runId).filter((f) => f.result === "ok")).toHaveLength(2);
  });

  it("mirror trong ngưỡng: xoá file thừa", async () => {
    const src = many(40);
    const { db, runId, dstBucket } = await setup({ mode: "mirror", src, dst: { ...src, "extra.txt": "x" } });
    await executeRun(db, runId);
    const r = getRun(db, runId);
    expect(r.status).toBe("success");
    expect(r.deleted).toBe(1); expect(r.copied).toBe(0);
    expect(r.plannedSkip).toBe(40); expect(r.dstTotal).toBe(41);
    expect(await listBucket("b", dstBucket)).not.toContain("extra.txt");
  });

  it("mirror vượt ngưỡng: blocked, đích không đổi", async () => {
    const { db, runId, dstBucket } = await setup({ mode: "mirror", src: { x: "1" }, dst: { x: "1", y1: "", y2: "", y3: "" } });
    await executeRun(db, runId);
    const r = getRun(db, runId);
    expect(r.status).toBe("blocked");
    expect(r.statusReason).toBe("vượt ngưỡng xoá: 3 file (75.0%)");
    expect(r.plannedDelete).toBe(3);
    expect(r.finishedAt).not.toBeNull();
    expect(await listBucket("b", dstBucket)).toEqual(["x", "y1", "y2", "y3"]);
  });

  it("run bị chặn giữ đủ mẫu file sẽ xoá (không bị file copy chiếm hết)", async () => {
    const { db, runId } = await setup({ mode: "mirror", src: many(25), dst: { y1: "", y2: "", y3: "" } });
    await executeRun(db, runId);
    expect(getRun(db, runId).status).toBe("blocked");
    const planned = files(db, runId).filter((f) => f.result === "planned");
    expect(planned.filter((f) => f.op === "delete").map((f) => f.path).sort()).toEqual(["y1", "y2", "y3"]);
    expect(planned.filter((f) => f.op === "copy")).toHaveLength(20);
  });

  it("mirror đã duyệt đúng số: chạy", async () => {
    const { db, runId, dstBucket } = await setup({ mode: "mirror", src: { x: "1" }, dst: { x: "1", y1: "", y2: "", y3: "" }, approvedDelete: 3 });
    await executeRun(db, runId);
    expect(getRun(db, runId)).toMatchObject({ status: "success", deleted: 3 });
    expect(await listBucket("b", dstBucket)).toEqual(["x"]);
  });

  it("dry_run: không đổi đích, có số dự kiến", async () => {
    const { db, runId, dstBucket } = await setup({ mode: "mirror", trigger: "dry_run", src: { x: "1", y: "2", z: "3" }, dst: { z: "3", old: "o" } });
    await executeRun(db, runId);
    expect(getRun(db, runId)).toMatchObject({ status: "success", plannedCopy: 2, plannedDelete: 1, plannedSkip: 1, dstTotal: 2, copied: 0, deleted: 0, bytesTotal: 2 });
    expect(await listBucket("b", dstBucket)).toEqual(["old", "z"]);
    const f = files(db, runId);
    expect(f.length).toBe(3);
    expect(f.every((x) => x.result === "planned")).toBe(true);
  });

  it("secret sai: failed, reason không chứa secret", async () => {
    const { db, runId } = await setup({ src: { a: "1" }, dst: {}, dstConn: { secretAccessKey: "WRONG-SECRET-123" } });
    // freshBucket dùng secret đúng, connection trong DB dùng secret sai
    await executeRun(db, runId);
    const r = getRun(db, runId);
    expect(r.status).toBe("failed");
    expect(r.statusReason).toBeTruthy();
    expect(r.statusReason).not.toContain("WRONG-SECRET-123");
    expect(JSON.stringify(files(db, runId))).not.toContain("WRONG-SECRET-123");
  });

  it("giới hạn run_files", async () => {
    const { db, runId } = await setup({ src: many(5), dst: {} });
    await executeRun(db, runId, { filesLimit: 2 });
    expect(getRun(db, runId).copied).toBe(5);
    expect(files(db, runId).filter((f) => f.result === "ok")).toHaveLength(2);
  });

  it('signal đã abort: cancelled "app tắt"', async () => {
    const { db, runId } = await setup({ src: { a: "1" }, dst: {} });
    await executeRun(db, runId, { signal: AbortSignal.abort() });
    expect(getRun(db, runId)).toMatchObject({ status: "cancelled", statusReason: "app tắt" });
  });

  it("run bị xoá giữa chừng (nháp bị thay/xoá): dừng rclone, không giữ slot runner", async () => {
    const { db, runId, dstBucket } = await setup({ src: { "big.bin": "x".repeat(400 * 1024 * 1024) }, dst: {} });
    const p = executeRun(db, runId);
    while (getRun(db, runId)?.status !== "running") await new Promise((r) => setTimeout(r, 50));
    db.delete(jobs).run(); // cascade xoá run
    await p;
    expect(await listBucket("b", dstBucket)).toEqual([]);
  }, 60_000);

  it('cancel_requested: cancelled "Đã huỷ"', async () => {
    const { db, runId, dstBucket } = await setup({ src: { a: "1" }, dst: {}, cancelRequested: true });
    await executeRun(db, runId);
    const r = getRun(db, runId);
    expect(r).toMatchObject({ status: "cancelled", statusReason: "Đã huỷ" });
    expect(r.finishedAt).not.toBeNull();
    expect(await listBucket("b", dstBucket)).toEqual([]);
  });

  it("đích chưa có bucket: coi như rỗng, rclone tự tạo", async () => {
    const { db, runId } = await setup({ src: { a: "1" }, dst: {} });
    const j = db.select().from(jobs).get()!;
    db.update(jobs).set({ dstBucket: j.dstBucket + "-new" }).run();
    await executeRun(db, runId);
    expect(getRun(db, runId)).toMatchObject({ status: "success", copied: 1, dstTotal: 0 });
    expect(await listBucket("b", j.dstBucket + "-new")).toEqual(["a"]);
  });
  describe("nhiều bucket: mỗi bucket sang bucket cùng tên ở đích", () => {
    async function multi(mode: "copy" | "mirror", pairs: { src: Record<string, string>; dst?: Record<string, string> }[]) {
      const db = testDb();
      const a = createConnection(db, minioConn("a"));
      const b = createConnection(db, minioConn("b"));
      const names: string[] = [];
      for (const p of pairs) {
        const name = await freshBucket("a", p.src);
        if (p.dst) await freshBucket("b", p.dst, name);
        names.push(name);
      }
      db.insert(jobs).values({
        id: "job_0001", name: "j", mode, srcConnectionId: a.id, srcBucket: "", srcPrefix: "", srcBuckets: names,
        dstConnectionId: b.id, dstBucket: "", dstPrefix: "", compare: "checksum", include: [], exclude: [],
      }).run();
      const run = db.insert(runs).values({ jobId: "job_0001", trigger: "manual", status: "queued" }).returning().get();
      return { db, runId: run.id, names };
    }

    it("copy: chép từng bucket, tự tạo bucket đích chưa có, đường dẫn file có tên bucket", async () => {
      const { db, runId, names: [x, y] } = await multi("copy", [{ src: { "a.txt": "A" }, dst: {} }, { src: { "d/b.txt": "B", "c.txt": "C" } }]);
      await executeRun(db, runId);
      const r = getRun(db, runId);
      expect(r.status).toBe("success");
      expect(r.plannedCopy).toBe(3); expect(r.copied).toBe(3);
      expect(await listBucket("b", x)).toEqual(["a.txt"]);
      expect(await listBucket("b", y)).toEqual(["c.txt", "d/b.txt"]);
      expect(files(db, runId).filter((f) => f.result === "ok").map((f) => f.path).sort()).toEqual([`${x}/a.txt`, `${y}/c.txt`, `${y}/d/b.txt`].sort());
    });

    it("mirror: cộng dồn dự kiến của mọi bucket rồi mới xét ngưỡng", async () => {
      const src = many(40);
      const { db, runId, names: [x] } = await multi("mirror", [{ src, dst: { ...src, "extra.txt": "x" } }, { src: { "new.txt": "N" } }]);
      await executeRun(db, runId);
      const r = getRun(db, runId);
      expect(r.status).toBe("success");
      expect(r.dstTotal).toBe(41); expect(r.plannedSkip).toBe(40);
      expect(r.deleted).toBe(1); expect(r.copied).toBe(1);
      expect(await listBucket("b", x)).not.toContain("extra.txt");
    });

    it("mirror vượt ngưỡng tính trên tổng: blocked, không bucket nào bị đổi", async () => {
      const { db, runId, names: [x, y] } = await multi("mirror", [{ src: { k: "1" }, dst: { k: "1", d1: "", d2: "" } }, { src: { n: "N" }, dst: {} }]);
      await executeRun(db, runId);
      expect(getRun(db, runId).status).toBe("blocked");
      expect(await listBucket("b", x)).toEqual(["d1", "d2", "k"]);
      expect(await listBucket("b", y)).toEqual([]);
    });
  });
});
