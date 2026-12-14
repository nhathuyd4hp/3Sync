import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { DB } from "@/db/client";
import { ACTIVE_STATUSES, connections, jobs, runs, type RunStatus } from "@/db/schema";
import { cleanName, isUniqueViolation, ValidationError } from "@/lib/errors";
import { checkDeleteGuard } from "@/sync/guard";
import { overlaps, type Endpoint } from "@/sync/overlap";
import { trimPrefix } from "@/sync/remote";

export type { Endpoint, RunStatus };
export type JobInput = {
  name: string; mode: "copy" | "mirror"; src: Endpoint; dst: Endpoint;
  /** Có giá trị = nhiều bucket: mỗi bucket sang bucket cùng tên ở đích, bucket của src/dst bị bỏ qua. ["*"] = mọi bucket. */
  buckets?: string[];
  include: string[]; exclude: string[];
  transfers: number; deleteThresholdPct: number;
};
export type JobStatus = "running" | "blocked" | "failed" | "success" | "never";
type Side = Endpoint & { connectionName: string; provider: string; region: string };
export type LastRun = {
  id: number; status: RunStatus; startedAt: Date | null; finishedAt: Date | null; createdAt: Date;
  copied: number; deleted: number; errors: number; bytesDone: number; bytesTotal: number;
  plannedDelete: number | null; statusReason: string | null;
};
export type JobRow = {
  id: string; name: string; mode: "copy" | "mirror"; src: Side; dst: Side; buckets: string[]; status: JobStatus; lastRun: LastRun | null;
};
export type JobDetail = JobRow & {
  compare: "checksum" | "modtime" | "size"; include: string[]; exclude: string[]; transfers: number; deleteThresholdPct: number; draft: boolean;
};

export class RunActiveError extends Error {
  constructor() { super("Job đang có run chạy"); this.name = "RunActiveError"; }
}

const OVERLAP_MSG = "Nguồn và đích chồng lên nhau — Mirror có thể xoá dữ liệu nguồn";
const cleanList = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);

const badBucket = (b: string) => !b || b.includes("/");

function validate(db: DB, input: JobInput, buckets: string[]) {
  for (const side of ["src", "dst"] as const) {
    const e = input[side];
    if (!db.select({ id: connections.id }).from(connections).where(eq(connections.id, e.connectionId)).get())
      throw new ValidationError(`${side}ConnectionId`, "Chọn một connection");
    if (!buckets.length && badBucket(e.bucket)) throw new ValidationError(`${side}Bucket`, "Nhập tên bucket (không chứa '/')");
  }
  if (buckets.some(badBucket)) throw new ValidationError("srcBucket", "Tên bucket không được rỗng hoặc chứa '/'");
  // nhiều bucket: so từng cặp cùng tên; "*" thì bucket nào cũng có thể trùng, thử với một tên bất kỳ
  const pairs = buckets.length ? buckets.map((b) => [{ ...input.src, bucket: b }, { ...input.dst, bucket: b }]) : [[input.src, input.dst]];
  if (pairs.some(([s, d]) => overlaps(s, d))) throw new ValidationError("dst", OVERLAP_MSG);
  if (!Number.isInteger(input.transfers) || input.transfers < 1 || input.transfers > 64)
    throw new ValidationError("transfers", "Số luồng từ 1 đến 64");
  if (!(input.deleteThresholdPct >= 0 && input.deleteThresholdPct <= 100))
    throw new ValidationError("deleteThresholdPct", "Ngưỡng từ 0 đến 100%");
}

/** Lưu job ở trạng thái nháp và xếp hàng một dry run cho bước Xem trước. */
export function createDraftJob(db: DB, input: JobInput): { jobId: string; runId: number } {
  // chuẩn hoá một lần: kiểm tra chồng lấn và lưu trên cùng giá trị (khoảng trắng từng lọt qua kiểm tra)
  const norm = (e: Endpoint): Endpoint => ({ connectionId: e.connectionId, bucket: e.bucket.trim(), prefix: trimPrefix(e.prefix.trim()) });
  const listed = [...new Set((input.buckets ?? []).map((b) => b.trim()))].sort();
  const buckets = listed.includes("*") ? ["*"] : listed;
  input = { ...input, name: cleanName(input.name), src: norm(input.src), dst: norm(input.dst) };
  if (buckets.length) input = { ...input, src: { ...input.src, bucket: "" }, dst: { ...input.dst, bucket: "" } };
  validate(db, input, buckets);
  return db.transaction((tx) => {
    // bản nháp là đồ bỏ đi: người dùng quay lại sửa rồi bấm tiếp thì thay bản nháp cũ cùng tên
    tx.delete(jobs).where(and(eq(jobs.name, input.name), eq(jobs.draft, true))).run();
    const values = {
      name: input.name, mode: input.mode, compare: "checksum" as const, // chỉ hỗ trợ size + ETag: chậm hơn nhưng chính xác
      srcConnectionId: input.src.connectionId, srcBucket: input.src.bucket, srcPrefix: input.src.prefix,
      dstConnectionId: input.dst.connectionId, dstBucket: input.dst.bucket, dstPrefix: input.dst.prefix, srcBuckets: buckets,
      include: cleanList(input.include), exclude: cleanList(input.exclude),
      transfers: input.transfers, deleteThresholdPct: input.deleteThresholdPct, draft: true,
    };
    for (;;) {
      const jobId = "job_" + randomBytes(2).toString("hex");
      try {
        tx.insert(jobs).values({ ...values, id: jobId }).run();
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        if (tx.select({ id: jobs.id }).from(jobs).where(eq(jobs.name, input.name)).get())
          throw new ValidationError("name", "Tên job đã tồn tại");
        continue; // trùng id ngẫu nhiên: thử lại
      }
      const runId = tx.insert(runs).values({ jobId, trigger: "dry_run", status: "queued" }).returning({ id: runs.id }).get().id;
      return { jobId, runId };
    }
  });
}

/**
 * Biến nháp thành job thật và chạy lần đầu. Chỉ khi dry run của nháp đã thành công; nếu số file xoá vượt ngưỡng
 * thì người dùng phải cho phép (approveDelete), và số được duyệt lấy từ dry run trên server, không từ client.
 */
export function finalizeJob(db: DB, jobId: string, approveDelete = false): { runId: number } {
  return db.transaction((tx) => {
    const job = tx.select().from(jobs).where(eq(jobs.id, jobId)).get();
    if (!job?.draft) throw new ValidationError("job", "Bản nháp này không còn, hãy tạo lại job");
    const dry = tx.select().from(runs).where(and(eq(runs.jobId, jobId), eq(runs.trigger, "dry_run"))).orderBy(desc(runs.id)).get();
    if (dry && (ACTIVE_STATUSES as readonly string[]).includes(dry.status)) throw new RunActiveError();
    if (dry?.status !== "success") throw new ValidationError("job", "Chạy thử chưa thành công, hãy xem trước lại");
    const guard = checkDeleteGuard({
      mode: job.mode, plannedDelete: dry.plannedDelete ?? 0, dstTotal: dry.dstTotal ?? 0, thresholdPct: job.deleteThresholdPct, approvedDelete: null,
    });
    if (!guard.ok && !approveDelete) throw new ValidationError("job", `Cần cho phép xoá: ${guard.reason}`);
    tx.update(jobs).set({ draft: false }).where(eq(jobs.id, jobId)).run();
    return enqueueRun(tx as unknown as DB, jobId, "manual", guard.ok ? undefined : dry.plannedDelete!);
  });
}

export function enqueueRun(db: DB, jobId: string, trigger: "manual" | "dry_run", approvedDelete?: number): { runId: number } {
  try {
    const r = db.insert(runs).values({ jobId, trigger, status: "queued", approvedDelete: approvedDelete ?? null })
      .returning({ id: runs.id }).get();
    return { runId: r.id };
  } catch (e) {
    if (isUniqueViolation(e)) throw new RunActiveError();
    throw e;
  }
}

export function deleteJob(db: DB, jobId: string): void {
  db.transaction((tx) => {
    if (tx.select({ id: runs.id }).from(runs).where(and(eq(runs.jobId, jobId), inArray(runs.status, [...ACTIVE_STATUSES]))).get())
      throw new RunActiveError();
    tx.delete(jobs).where(eq(jobs.id, jobId)).run();
  });
}

// ---- đọc cho UI ----

const sc = alias(connections, "sc");
const dc = alias(connections, "dc");

function selectJobs(db: DB) {
  return db.select({ job: jobs, src: { name: sc.name, provider: sc.provider, region: sc.region }, dst: { name: dc.name, provider: dc.provider, region: dc.region } })
    .from(jobs).innerJoin(sc, eq(sc.id, jobs.srcConnectionId)).innerJoin(dc, eq(dc.id, jobs.dstConnectionId));
}

type Joined = Awaited<ReturnType<ReturnType<typeof selectJobs>["all"]>>[number];

function lastRunCols() {
  return {
    id: runs.id, jobId: runs.jobId, status: runs.status, startedAt: runs.startedAt, finishedAt: runs.finishedAt, createdAt: runs.createdAt,
    copied: runs.copied, deleted: runs.deleted, errors: runs.errors, bytesDone: runs.bytesDone, bytesTotal: runs.bytesTotal,
    plannedDelete: runs.plannedDelete, statusReason: runs.statusReason,
  };
}

function toRows(db: DB, joined: Joined[]): JobDetail[] {
  if (!joined.length) return [];
  const ids = joined.map((j) => j.job.id);
  const active = new Set(
    db.select({ jobId: runs.jobId }).from(runs).where(and(inArray(runs.jobId, ids), inArray(runs.status, [...ACTIVE_STATUSES]))).all().map((r) => r.jobId),
  );
  const lastIds = db.select({ id: sql<number>`max(${runs.id})` }).from(runs)
    .where(and(inArray(runs.jobId, ids), eq(runs.trigger, "manual"))).groupBy(runs.jobId).all().map((r) => r.id);
  const last = new Map<string, LastRun>();
  if (lastIds.length)
    for (const { jobId, ...r } of db.select(lastRunCols()).from(runs).where(inArray(runs.id, lastIds)).all()) last.set(jobId, r);

  return joined.map(({ job, src, dst }) => {
    const lastRun = last.get(job.id) ?? null;
    let status: JobStatus = "never";
    if (active.has(job.id)) status = "running";
    else if (lastRun?.status === "blocked") status = "blocked";
    else if (lastRun && ["failed", "partial", "cancelled"].includes(lastRun.status)) status = "failed";
    else if (lastRun?.status === "success") status = "success";
    return {
      id: job.id, name: job.name, mode: job.mode, buckets: job.srcBuckets, status, lastRun,
      src: { connectionId: job.srcConnectionId, bucket: job.srcBucket, prefix: job.srcPrefix, connectionName: src.name, provider: src.provider, region: src.region },
      dst: { connectionId: job.dstConnectionId, bucket: job.dstBucket, prefix: job.dstPrefix, connectionName: dst.name, provider: dst.provider, region: dst.region },
      compare: job.compare, include: job.include, exclude: job.exclude, transfers: job.transfers, deleteThresholdPct: job.deleteThresholdPct, draft: job.draft,
    };
  });
}

const contains = (col: unknown, q: string) => sql`instr(lower(${col}), lower(${q})) > 0`;

export function listJobs(db: DB, tab: "all" | "running" | "failed", q?: string): JobRow[] {
  const query = q?.trim();
  const where = query
    ? and(eq(jobs.draft, false), sql`(${contains(jobs.name, query)} or ${contains(jobs.srcBucket, query)} or ${contains(jobs.dstBucket, query)} or ${contains(jobs.srcBuckets, query)})`)
    : eq(jobs.draft, false);
  const rows = toRows(db, selectJobs(db).where(where).orderBy(desc(jobs.createdAt), jobs.name).all());
  const pick = (r: JobRow) => tab === "all" || (tab === "running" ? r.status === "running" : r.status === "failed" || r.status === "blocked");
  return rows.filter(pick);
}

export function jobCounts(db: DB): { all: number; running: number; failed: number } {
  const rows = listJobs(db, "all");
  return {
    all: rows.length,
    running: rows.filter((r) => r.status === "running").length,
    failed: rows.filter((r) => r.status === "failed" || r.status === "blocked").length,
  };
}

export function getJob(db: DB, jobId: string): JobDetail | null {
  return toRows(db, selectJobs(db).where(eq(jobs.id, jobId)).all())[0] ?? null;
}
