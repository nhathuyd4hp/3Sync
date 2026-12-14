import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb } from "../helpers/db";
import { minioConn } from "../helpers/minio";
import { runFiles, runs } from "@/db/schema";
import { createConnection } from "@/server/connections";
import { ValidationError } from "@/lib/errors";
import {
  createDraftJob, deleteJob, enqueueRun, finalizeJob, getJob, jobCounts, listJobs, RunActiveError, type JobInput,
} from "@/server/jobs";
import { activeRunId, countRuns, dashboardStats, getRun, listRuns, requestCancel, runnerStatus } from "@/server/runs";
import type { DB } from "@/db/client";

const DAY = 86_400_000;

function setup() {
  const db = testDb();
  const a = createConnection(db, minioConn("a"));
  const b = createConnection(db, minioConn("b"));
  const input = (over: Partial<JobInput> = {}): JobInput => ({
    name: "invoices", mode: "mirror", src: { connectionId: a.id, bucket: "prod-invoices", prefix: "2026/" },
    dst: { connectionId: b.id, bucket: "Backup-Invoices", prefix: "" },
    include: [], exclude: [], transfers: 8, deleteThresholdPct: 5, ...over,
  });
  return { db, a, b, input };
}
/** Job đã tạo xong (không còn nháp), các run cũ đã kết thúc. */
function realJob(db: DB, input: JobInput): string {
  const { jobId, runId } = createDraftJob(db, input);
  db.update(runs).set({ status: "success", finishedAt: new Date() }).where(eq(runs.id, runId)).run();
  const { runId: r2 } = finalizeJob(db, jobId);
  db.update(runs).set({ status: "success", finishedAt: new Date() }).where(eq(runs.id, r2)).run();
  return jobId;
}
const setStatus = (db: DB, jobId: string, status: (typeof runs.$inferSelect)["status"], trigger: "manual" | "dry_run" = "manual") =>
  db.insert(runs).values({ jobId, trigger, status, finishedAt: new Date() }).returning().get().id;

describe("jobs", () => {
  it("luôn so sánh bằng size + ETag, kể cả khi client gửi kiểu khác", () => {
    const { db, input } = setup();
    const { jobId } = createDraftJob(db, { ...input(), compare: "size" } as JobInput);
    expect(getJob(db, jobId)!.compare).toBe("checksum");
  });

  it("từ chối nguồn/đích chồng lên nhau", () => {
    const { db, a, input } = setup();
    try {
      createDraftJob(db, input({ src: { connectionId: a.id, bucket: "b", prefix: "logs" }, dst: { connectionId: a.id, bucket: "b", prefix: "logs/app" } }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).field).toBe("dst");
      expect((e as ValidationError).message).toBe("Nguồn và đích chồng lên nhau — Mirror có thể xoá dữ liệu nguồn");
    }
  });

  it("validate tên, bucket, transfers, ngưỡng, connection", () => {
    const { db, input } = setup();
    const field = (over: Partial<JobInput>) => { try { createDraftJob(db, input(over)); return null; } catch (e) { return (e as ValidationError).field; } };
    expect(field({ name: "  " })).toBe("name");
    expect(field({ name: "x".repeat(81) })).toBe("name");
    expect(field({ name: "Hoá đơn → Backup (2026)" })).toBeNull();
    expect(field({ src: { connectionId: 1, bucket: " ", prefix: "" } })).toBe("srcBucket");
    expect(field({ dst: { connectionId: 999, bucket: "x", prefix: "" } })).toBe("dstConnectionId");
    expect(field({ transfers: 0 })).toBe("transfers");
    expect(field({ transfers: 65 })).toBe("transfers");
    expect(field({ deleteThresholdPct: 101 })).toBe("deleteThresholdPct");
  });

  it("job nháp không hiện trong danh sách; có run dry_run queued", () => {
    const { db, input } = setup();
    const { jobId, runId } = createDraftJob(db, input({ include: ["**/*.pdf", " "], exclude: [] }));
    expect(jobId).toMatch(/^job_[0-9a-f]{4}$/);
    expect(listJobs(db, "all")).toEqual([]);
    expect(jobCounts(db).all).toBe(0);
    expect(db.select().from(runs).where(eq(runs.id, runId)).get()).toMatchObject({ trigger: "dry_run", status: "queued" });
    expect(getJob(db, jobId)).toMatchObject({ include: ["**/*.pdf"], src: { prefix: "2026" } });
  });

  it("tạo lại bản nháp cùng tên thì thay bản nháp cũ; trùng tên job thật thì lỗi", () => {
    const { db, input } = setup();
    const first = createDraftJob(db, input());
    const second = createDraftJob(db, input({ transfers: 4 }));
    expect(getJob(db, first.jobId)).toBeNull();
    expect(getJob(db, second.jobId)).toMatchObject({ transfers: 4 });
    expect(() => finalizeJob(db, second.jobId)).toThrow(RunActiveError); // dry run chưa xong
    expect(getJob(db, second.jobId)).not.toBeNull();
    db.update(runs).set({ status: "success" }).where(eq(runs.id, second.runId)).run();
    finalizeJob(db, second.jobId);
    try { createDraftJob(db, input()); expect.unreachable(); }
    catch (e) { expect((e as ValidationError).field).toBe("name"); }
  });

  it("chồng lấn kiểm tra trên giá trị đã chuẩn hoá (khoảng trắng trong bucket/prefix)", () => {
    const { db, a, input } = setup();
    const field = (src: [string, string], dst: [string, string]) => {
      try {
        createDraftJob(db, input({ src: { connectionId: a.id, bucket: src[0], prefix: src[1] }, dst: { connectionId: a.id, bucket: dst[0], prefix: dst[1] } }));
        return null;
      } catch (e) { return (e as ValidationError).field; }
    };
    expect(field(["photos", "2026"], ["photos", " "])).toBe("dst");
    expect(field(["photos", "2026/x"], ["photos", "2026 "])).toBe("dst");
    expect(field(["photos", "2026"], ["photos", " /"])).toBe("dst");
    expect(field(["b", ""], ["b ", "x"])).toBe("dst");
  });

  const dryRunDone = (db: DB, runId: number, over: Partial<typeof runs.$inferInsert> = {}) =>
    db.update(runs).set({ status: "success", finishedAt: new Date(), plannedDelete: 0, dstTotal: 100, ...over }).where(eq(runs.id, runId)).run();

  it("nhiều bucket: lưu danh sách, bỏ bucket đích; getJob trả về buckets", () => {
    const { db, input } = setup();
    const { jobId } = createDraftJob(db, input({ buckets: [" logs ", "invoices", "logs"], dst: { connectionId: input().dst.connectionId, bucket: "bỏ qua", prefix: "/bk/" } }));
    const j = getJob(db, jobId)!;
    expect(j.buckets).toEqual(["invoices", "logs"]);
    expect(j.src.bucket).toBe(""); expect(j.dst.bucket).toBe(""); expect(j.dst.prefix).toBe("bk");
  });

  it("nhiều bucket: tên rỗng/có '/' bị từ chối; '*' = mọi bucket và đứng một mình", () => {
    const { db, input } = setup();
    for (const buckets of [["ok", "a/b"], ["ok", "  "]])
      expect(() => createDraftJob(db, input({ buckets }))).toThrow(ValidationError);
    const { jobId } = createDraftJob(db, input({ name: "all", buckets: ["*", "logs"] }));
    expect(getJob(db, jobId)!.buckets).toEqual(["*"]);
  });

  it("nhiều bucket cùng connection: chồng lấn theo prefix của từng cặp cùng tên", () => {
    const { db, a, input } = setup();
    const same = (srcPrefix: string, dstPrefix: string) => input({
      name: `x${srcPrefix}${dstPrefix}`, buckets: ["logs", "media"],
      src: { connectionId: a.id, bucket: "", prefix: srcPrefix }, dst: { connectionId: a.id, bucket: "", prefix: dstPrefix },
    });
    expect(() => createDraftJob(db, same("", "backup"))).toThrow(/chồng lên nhau/);
    expect(() => createDraftJob(db, { ...same("", "backup"), buckets: ["*"] })).toThrow(/chồng lên nhau/);
    expect(() => createDraftJob(db, same("live", "backup"))).not.toThrow();
  });

  it("tìm theo tên bucket trong danh sách nhiều bucket", () => {
    const { db, input } = setup();
    realJob(db, input({ name: "multi", buckets: ["Kho-Logs", "media"] }));
    expect(listJobs(db, "all", "kho-logs").map((r) => r.name)).toEqual(["multi"]);
  });

  it("finalize: mirror vượt ngưỡng cần cho phép; số duyệt lấy từ dry run trên server", () => {
    const { db, input } = setup();
    const { jobId, runId } = createDraftJob(db, input()); // mirror, ngưỡng 5%
    dryRunDone(db, runId, { plannedDelete: 12 });
    expect(() => finalizeJob(db, jobId)).toThrow(ValidationError);
    expect(getJob(db, jobId)!.draft).toBe(true);
    const { runId: r } = finalizeJob(db, jobId, true);
    expect(db.select().from(runs).where(eq(runs.id, r)).get()).toMatchObject({ trigger: "manual", status: "queued", approvedDelete: 12 });
    expect(listJobs(db, "all").map((j) => j.id)).toEqual([jobId]);
  });

  it("finalize: trong ngưỡng thì không ghi approved_delete dù client có cho phép", () => {
    const { db, input } = setup();
    const { jobId, runId } = createDraftJob(db, input());
    dryRunDone(db, runId, { plannedDelete: 1 });
    const { runId: r } = finalizeJob(db, jobId, true);
    expect(db.select().from(runs).where(eq(runs.id, r)).get()!.approvedDelete).toBeNull();
  });

  it("finalize: từ chối job không phải nháp và nháp có dry run không thành công", () => {
    const { db, input } = setup();
    const real = realJob(db, input({ name: "that" }));
    expect(() => finalizeJob(db, real, true)).toThrow(ValidationError);
    const { jobId, runId } = createDraftJob(db, input({ name: "nhap" }));
    db.update(runs).set({ status: "failed", finishedAt: new Date() }).where(eq(runs.id, runId)).run();
    expect(() => finalizeJob(db, jobId)).toThrow(ValidationError);
    expect(() => finalizeJob(db, "job_khongco")).toThrow(ValidationError);
  });

  it("enqueueRun khi đang có run → RunActiveError; deleteJob cũng vậy", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    enqueueRun(db, jobId, "manual");
    expect(() => enqueueRun(db, jobId, "dry_run")).toThrow(RunActiveError);
    expect(() => deleteJob(db, jobId)).toThrow(RunActiveError);
  });

  it("deleteJob xoá job, run và run_files", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    const r = setStatus(db, jobId, "success");
    db.insert(runFiles).values({ runId: r, path: "x", op: "copy", result: "ok" }).run();
    deleteJob(db, jobId);
    expect(getJob(db, jobId)).toBeNull();
    expect(db.select().from(runFiles).all()).toHaveLength(0);
  });

  it("trạng thái suy ra", () => {
    const { db, input } = setup();
    const never = realJob(db, input({ name: "never" }));
    db.delete(runs).where(eq(runs.jobId, never)).run();
    const ok = realJob(db, input({ name: "ok" }));
    const running = realJob(db, input({ name: "running" })); enqueueRun(db, running, "dry_run");
    const blocked = realJob(db, input({ name: "blocked" })); setStatus(db, blocked, "blocked");
    const partial = realJob(db, input({ name: "partial" })); setStatus(db, partial, "partial");
    const cancelled = realJob(db, input({ name: "cancelled" })); setStatus(db, cancelled, "cancelled");
    const failedThenDry = realJob(db, input({ name: "failed-dry" })); setStatus(db, failedThenDry, "failed"); setStatus(db, failedThenDry, "success", "dry_run");
    const st = Object.fromEntries(listJobs(db, "all").map((j) => [j.name, j.status]));
    expect(st).toEqual({ never: "never", ok: "success", running: "running", blocked: "blocked", partial: "failed", cancelled: "failed", "failed-dry": "failed" });
    expect(listJobs(db, "all").find((j) => j.id === ok)!.lastRun!.status).toBe("success");
    expect(listJobs(db, "all").find((j) => j.id === never)!.lastRun).toBeNull();
    expect(jobCounts(db)).toEqual({ all: 7, running: 1, failed: 4 });
    void cancelled; void partial;
  });

  it("tab failed gồm blocked; q tìm theo bucket, không phân biệt hoa thường", () => {
    const { db, a, b, input } = setup();
    const j1 = realJob(db, input({ name: "alpha" })); setStatus(db, j1, "blocked");
    realJob(db, input({ name: "beta", src: { connectionId: a.id, bucket: "logs", prefix: "" }, dst: { connectionId: b.id, bucket: "archive", prefix: "" } }));
    expect(listJobs(db, "failed").map((j) => j.name)).toEqual(["alpha"]);
    expect(listJobs(db, "running")).toEqual([]);
    expect(listJobs(db, "all", "backup-INVOICES").map((j) => j.name)).toEqual(["alpha"]);
    expect(listJobs(db, "all", "BET").map((j) => j.name)).toEqual(["beta"]);
    expect(listJobs(db, "all", "%").map((j) => j.name)).toEqual([]);
    const row = listJobs(db, "all", "beta")[0];
    expect(row.src).toMatchObject({ connectionName: "minio-a", provider: "Minio", bucket: "logs" });
  });
});

describe("runs", () => {
  it("dashboardStats bỏ qua dry_run và run cũ hơn 30 ngày", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    db.delete(runs).run();
    const now = new Date();
    db.insert(runs).values([
      { jobId, trigger: "manual", status: "success", copied: 10, deleted: 2, bytesDone: 1000, createdAt: new Date(now.getTime() - DAY) },
      { jobId, trigger: "manual", status: "partial", copied: 1, deleted: 0, bytesDone: 5, createdAt: new Date(now.getTime() - 2 * DAY) },
      { jobId, trigger: "manual", status: "blocked", createdAt: new Date(now.getTime() - 3 * DAY) },
      { jobId, trigger: "dry_run", status: "failed", copied: 99, createdAt: now },
      { jobId, trigger: "manual", status: "failed", copied: 500, bytesDone: 9999, createdAt: new Date(now.getTime() - 31 * DAY) },
    ]).run();
    createDraftJob(db, input({ name: "draft-one" }));
    expect(dashboardStats(db, now)).toEqual({ jobs: 1, files30d: 13, bytes30d: 1005, failed30d: 2 });
  });

  it("getRun phân trang file: 20 dòng một trang, có tổng số", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    const r = setStatus(db, jobId, "success");
    db.insert(runFiles).values(Array.from({ length: 230 }, (_, i) => ({ runId: r, path: `f${i}`, op: "copy" as const, result: "ok" as const }))).run();
    const p1 = getRun(db, r)!;
    expect(p1.files).toHaveLength(20); expect(p1.filesTotal).toBe(230);
    const p3 = getRun(db, r, "all", 12)!;
    expect(p3.files.map((f) => f.path)).toEqual(Array.from({ length: 10 }, (_, i) => `f${220 + i}`));
    expect(getRun(db, r, "error")!.filesTotal).toBe(0);
  });

  it("listRuns phân trang + countRuns; activeRunId không phụ thuộc trang", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    const ids = [1, 2, 3, 4, 5].map(() => setStatus(db, jobId, "success"));
    const all = countRuns(db, jobId);
    expect(all).toBe(7); // + dry run và run đầu của realJob
    expect(listRuns(db, jobId, 2, 2).map((x) => x.id)).toEqual([ids[2], ids[1]]);
    expect(activeRunId(db, jobId)).toBeNull();
    const { runId } = enqueueRun(db, jobId, "manual");
    expect(activeRunId(db, jobId)).toBe(runId);
  });

  it("getRun: lọc theo op, lỗi đứng trước", () => {
    const { db, input } = setup();
    const jobId = realJob(db, input());
    const r = setStatus(db, jobId, "partial");
    db.insert(runFiles).values([
      { runId: r, path: "a", op: "copy", result: "ok" },
      { runId: r, path: "b", op: "delete", result: "ok" },
      { runId: r, path: "c", op: null, result: "error", message: "boom" },
    ]).run();
    expect(getRun(db, r)!.files.map((f) => f.path)).toEqual(["c", "a", "b"]);
    expect(getRun(db, r, "copy")!.files.map((f) => f.path)).toEqual(["a"]);
    expect(getRun(db, r, "delete")!.files.map((f) => f.path)).toEqual(["b"]);
    expect(getRun(db, r, "error")!.files.map((f) => f.path)).toEqual(["c"]);
    expect(getRun(db, 9999)).toBeNull();
    // file "dự kiến" của bước kiểm tra chỉ hiện ở dry run và run bị chặn
    db.insert(runFiles).values({ runId: r, path: "p", op: "delete", result: "planned" }).run();
    expect(getRun(db, r)!.files.map((f) => f.path)).not.toContain("p");
    const b = setStatus(db, jobId, "blocked");
    db.insert(runFiles).values({ runId: b, path: "p", op: "delete", result: "planned" }).run();
    expect(getRun(db, b, "delete")!.files.map((f) => f.path)).toEqual(["p"]);
    expect(listRuns(db, jobId).map((x) => x.id).slice(0, 2)).toEqual([b, r]);
  });

  it("requestCancel: run đang chờ huỷ ngay, run đang chạy thì đặt cờ", () => {
    const { db, input } = setup();
    const j = realJob(db, input());
    const { runId: q } = enqueueRun(db, j, "manual");
    requestCancel(db, q);
    expect(db.select().from(runs).where(eq(runs.id, q)).get()).toMatchObject({ status: "cancelled", statusReason: "Đã huỷ" });
    const { runId: r } = enqueueRun(db, j, "manual");
    db.update(runs).set({ status: "running" }).where(eq(runs.id, r)).run();
    requestCancel(db, r);
    expect(db.select().from(runs).where(eq(runs.id, r)).get()).toMatchObject({ status: "running", cancelRequested: true });
    expect(runnerStatus(db)).toEqual({ running: 1, queued: 0 });
  });
});
