import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { seedJob, testDb } from "../helpers/db";
import { jobs, runFiles, runs } from "@/db/schema";
import { claimNextRun, createRunner, purgeOld, recoverOnBoot } from "@/runner/queue";
import type { DB } from "@/db/client";

const DAY = 86_400_000;
const addRun = (db: DB, jobId: string, v: Partial<typeof runs.$inferInsert> = {}) =>
  db.insert(runs).values({ jobId, trigger: "manual", status: "queued", ...v }).returning().get().id;
const status = (db: DB, id: number) => db.select().from(runs).where(eq(runs.id, id)).get();

/** execute giả: treo đến khi bị abort, ghi lại signal. */
function hangingExecute() {
  const seen: { id: number; signal: AbortSignal }[] = [];
  const execute = (_db: DB, id: number, o?: { signal?: AbortSignal }) => {
    seen.push({ id, signal: o!.signal! });
    return new Promise<void>((res) => o!.signal!.addEventListener("abort", () => res(), { once: true }));
  };
  return { seen, execute };
}

describe("runner", () => {
  it("claim lấy run cũ nhất, rồi lần lượt, cuối cùng null", () => {
    const db = testDb();
    const r1 = addRun(db, seedJob(db, "job_0001"));
    const r2 = addRun(db, seedJob(db, "job_0002"));
    expect(claimNextRun(db)).toBe(r1);
    expect(status(db, r1)).toMatchObject({ status: "checking" });
    expect(status(db, r1)!.startedAt).toBeInstanceOf(Date);
    expect(claimNextRun(db)).toBe(r2);
    expect(claimNextRun(db)).toBeNull();
  });

  it("recoverOnBoot: running → failed, queued → cancelled, run xong giữ nguyên", () => {
    const db = testDb(); const now = new Date();
    const running = addRun(db, seedJob(db, "job_0001"), { status: "running" });
    const checking = addRun(db, seedJob(db, "job_0002"), { status: "checking" });
    const queued = addRun(db, seedJob(db, "job_0003"));
    const done = addRun(db, "job_0003", { status: "success", finishedAt: new Date(1000) });
    expect(recoverOnBoot(db, now)).toEqual({ failed: 2, cancelled: 1 });
    expect(status(db, running)).toMatchObject({ status: "failed", statusReason: "app đã tắt khi run đang chạy", finishedAt: now });
    expect(status(db, checking)).toMatchObject({ status: "failed" });
    expect(status(db, queued)).toMatchObject({ status: "cancelled", statusReason: "app đã tắt trước khi run bắt đầu", finishedAt: now });
    expect(status(db, done)).toMatchObject({ status: "success", finishedAt: new Date(1000) });
    expect(claimNextRun(db)).toBeNull();
  });

  it("purgeOld: xoá run cũ hơn 30 ngày và job nháp quá 24h, giữ phần còn lại", () => {
    const db = testDb(); const now = new Date();
    const j = seedJob(db, "job_0001");
    const old = addRun(db, j, { status: "success", finishedAt: new Date(now.getTime() - 31 * DAY) });
    db.insert(runFiles).values({ runId: old, path: "x", op: "copy", result: "ok" }).run();
    const recent = addRun(db, j, { status: "failed", finishedAt: new Date(now.getTime() - 29 * DAY) });
    seedJob(db, "job_dra1", { draft: true, createdAt: new Date(now.getTime() - 25 * 3_600_000) });
    seedJob(db, "job_dra2", { draft: true, createdAt: new Date(now.getTime() - 1 * 3_600_000) });
    seedJob(db, "job_old1", { createdAt: new Date(now.getTime() - 400 * DAY) });
    purgeOld(db, now, 30);
    expect(status(db, old)).toBeUndefined();
    expect(status(db, recent)).toBeDefined();
    expect(db.select().from(runFiles).all()).toHaveLength(0);
    expect(db.select({ id: jobs.id }).from(jobs).all().map((r) => r.id).sort()).toEqual(["job_0001", "job_dra2", "job_old1"]);
  });

  it("runner: không vượt maxParallel", async () => {
    const db = testDb();
    for (const id of ["job_0001", "job_0002", "job_0003"]) addRun(db, seedJob(db, id));
    const { seen, execute } = hangingExecute();
    const runner = createRunner(db, { maxParallel: 2, execute });
    runner.tick(); runner.tick();
    expect(runner.active()).toBe(2);
    expect(seen.map((s) => s.id)).toEqual([1, 2]);
    await runner.stop();
  });

  it("runner.stop(): abort các run đang chạy, slot được giải phóng", async () => {
    const db = testDb();
    addRun(db, seedJob(db, "job_0001"));
    const { seen, execute } = hangingExecute();
    const runner = createRunner(db, { maxParallel: 2, execute });
    runner.tick();
    await runner.stop();
    expect(seen[0].signal.aborted).toBe(true);
    expect(runner.active()).toBe(0);
  });

  it("runner: run xong thì nhận run tiếp theo", async () => {
    const db = testDb();
    addRun(db, seedJob(db, "job_0001")); addRun(db, seedJob(db, "job_0002"));
    const done: number[] = [];
    const runner = createRunner(db, { maxParallel: 1, execute: async (_d, id) => { done.push(id); } });
    runner.tick(); await new Promise((r) => setTimeout(r, 10));
    expect(runner.active()).toBe(0);
    runner.tick(); await new Promise((r) => setTimeout(r, 10));
    expect(done).toEqual([1, 2]);
    await runner.stop();
  });
});
