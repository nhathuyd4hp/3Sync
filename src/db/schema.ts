import { sql } from "drizzle-orm";
import { blob, index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const PROVIDERS = ["AWS", "Minio", "Cloudflare", "Other"] as const;
export const RUN_STATUSES = ["queued", "checking", "running", "success", "partial", "failed", "cancelled", "blocked"] as const;
export const ACTIVE_STATUSES = ["queued", "checking", "running"] as const;

export const connections = sqliteTable("connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  type: text("type", { enum: ["s3"] }).notNull().default("s3"),
  provider: text("provider", { enum: PROVIDERS }).notNull(),
  region: text("region").notNull(),
  endpoint: text("endpoint"),
  pathStyle: integer("path_style", { mode: "boolean" }).notNull().default(false),
  secretEnc: blob("secret_enc", { mode: "buffer" }).notNull(),
  keyHint: text("key_hint").notNull(),
  lastCheckAt: integer("last_check_at", { mode: "timestamp_ms" }),
  lastCheckOk: integer("last_check_ok", { mode: "boolean" }),
  lastCheckError: text("last_check_error"),
  createdAt: createdAt(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  mode: text("mode", { enum: ["copy", "mirror"] }).notNull(),
  srcConnectionId: integer("src_connection_id").notNull().references(() => connections.id),
  srcBucket: text("src_bucket").notNull(),
  // nhiều bucket: srcBucket/dstBucket để trống, mỗi bucket ở đây sang bucket cùng tên ở đích; ["*"] = mọi bucket của nguồn
  srcBuckets: text("src_buckets", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  srcPrefix: text("src_prefix").notNull().default(""),
  dstConnectionId: integer("dst_connection_id").notNull().references(() => connections.id),
  dstBucket: text("dst_bucket").notNull(),
  dstPrefix: text("dst_prefix").notNull().default(""),
  compare: text("compare", { enum: ["checksum", "modtime", "size"] }).notNull(),
  include: text("include", { mode: "json" }).$type<string[]>().notNull(),
  exclude: text("exclude", { mode: "json" }).$type<string[]>().notNull(),
  transfers: integer("transfers").notNull().default(8),
  deleteThresholdPct: real("delete_threshold_pct").notNull().default(5),
  draft: integer("draft", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const runs = sqliteTable(
  "runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
    trigger: text("trigger", { enum: ["manual", "dry_run"] }).notNull(),
    status: text("status", { enum: RUN_STATUSES }).notNull(),
    statusReason: text("status_reason"),
    approvedDelete: integer("approved_delete"),
    plannedCopy: integer("planned_copy"),
    plannedDelete: integer("planned_delete"),
    plannedSkip: integer("planned_skip"),
    dstTotal: integer("dst_total"),
    copied: integer("copied").notNull().default(0),
    deleted: integer("deleted").notNull().default(0),
    errors: integer("errors").notNull().default(0),
    bytesDone: integer("bytes_done").notNull().default(0),
    bytesTotal: integer("bytes_total").notNull().default(0),
    speedBps: real("speed_bps").notNull().default(0),
    etaS: integer("eta_s"),
    cancelRequested: integer("cancel_requested", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("one_active_run_per_job")
      .on(t.jobId)
      .where(sql`status IN ('queued','checking','running')`),
    index("runs_job_idx").on(t.jobId, t.id),
  ],
);

export const runFiles = sqliteTable(
  "run_files",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    op: text("op", { enum: ["copy", "delete"] }),
    size: integer("size"),
    result: text("result", { enum: ["ok", "error", "planned"] }).notNull(),
    message: text("message"),
  },
  (t) => [index("run_files_run_idx").on(t.runId)],
);

export type RunStatus = (typeof RUN_STATUSES)[number];
