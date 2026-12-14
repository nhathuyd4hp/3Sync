import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { ACTIVE_STATUSES, jobs, runFiles, runs } from "@/db/schema";
import { FILES_PAGE } from "@/lib/paging";

const DAY = 86_400_000;

export type RunRow = typeof runs.$inferSelect;
export type RunFileRow = typeof runFiles.$inferSelect;
export type RunOp = "all" | "copy" | "delete" | "error";

export function getRun(db: DB, runId: number, op: RunOp = "all", page = 1): { run: RunRow; files: RunFileRow[]; filesTotal: number } | null {
  const run = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!run) return null;
  const filter =
    op === "error" ? eq(runFiles.result, "error")
    : op === "all" ? undefined
    : and(eq(runFiles.op, op), ne(runFiles.result, "error"));
  // file "dự kiến" chỉ có nghĩa với dry run và run bị chặn; run thật đã có danh sách thật
  const showPlanned = run.trigger === "dry_run" || run.status === "blocked";
  const where = and(eq(runFiles.runId, runId), filter, showPlanned ? undefined : ne(runFiles.result, "planned"));
  const files = db.select().from(runFiles).where(where)
    .orderBy(sql`${runFiles.result} = 'error' desc`, asc(runFiles.id)).limit(FILES_PAGE).offset((Math.max(1, page) - 1) * FILES_PAGE).all();
  const filesTotal = db.select({ n: sql<number>`count(*)` }).from(runFiles).where(where).get()!.n;
  return { run, files, filesTotal };
}

export function listRuns(db: DB, jobId: string, limit = 20, offset = 0): RunRow[] {
  return db.select().from(runs).where(eq(runs.jobId, jobId)).orderBy(desc(runs.id)).limit(limit).offset(offset).all();
}

export const countRuns = (db: DB, jobId: string): number =>
  db.select({ n: sql<number>`count(*)` }).from(runs).where(eq(runs.jobId, jobId)).get()!.n;

/** Run đang chờ/chạy của job (tối đa một), để nút Huỷ đúng dù đang xem trang lịch sử nào. */
export const activeRunId = (db: DB, jobId: string): number | null =>
  db.select({ id: runs.id }).from(runs).where(and(eq(runs.jobId, jobId), inArray(runs.status, [...ACTIVE_STATUSES]))).get()?.id ?? null;

/** Run đang chờ: huỷ ngay. Run đang chạy: đặt cờ, executeRun sẽ dừng rclone trong vòng 2s. */
export function requestCancel(db: DB, runId: number): void {
  db.update(runs).set({ status: "cancelled", statusReason: "Đã huỷ", finishedAt: new Date() })
    .where(and(eq(runs.id, runId), eq(runs.status, "queued"))).run();
  db.update(runs).set({ cancelRequested: true })
    .where(and(eq(runs.id, runId), inArray(runs.status, ["checking", "running"]))).run();
}

export function dashboardStats(db: DB, now: Date): { jobs: number; files30d: number; bytes30d: number; failed30d: number } {
  const since = new Date(now.getTime() - 30 * DAY);
  const r = db.select({
    files: sql<number>`coalesce(sum(${runs.copied} + ${runs.deleted}), 0)`,
    bytes: sql<number>`coalesce(sum(${runs.bytesDone}), 0)`,
    failed: sql<number>`coalesce(sum(${runs.status} in ('failed','partial','blocked')), 0)`,
  }).from(runs).where(and(eq(runs.trigger, "manual"), gte(runs.createdAt, since))).get()!;
  const j = db.select({ n: sql<number>`count(*)` }).from(jobs).where(eq(jobs.draft, false)).get()!;
  return { jobs: j.n, files30d: r.files, bytes30d: r.bytes, failed30d: r.failed };
}

export function runnerStatus(db: DB): { running: number; queued: number } {
  const r = db.select({
    running: sql<number>`coalesce(sum(${runs.status} in ('checking','running')), 0)`,
    queued: sql<number>`coalesce(sum(${runs.status} = 'queued'), 0)`,
  }).from(runs).get()!;
  return { running: r.running, queued: r.queued };
}
