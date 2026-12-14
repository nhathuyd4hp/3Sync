import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { jobs, runFiles, runs, type RunStatus } from "@/db/schema";
import { redact } from "@/lib/crypto";
import { loadConnectionWithSecret } from "@/server/connections";
import { filterArgs, syncArgs } from "@/sync/args";
import { checkDeleteGuard } from "@/sync/guard";
import { parseLogLine } from "@/sync/log";
import { AbortedError, errorMessage, rcloneSize, RcloneError, runRclone } from "@/sync/rclone";
import { remoteEnv, remotePath } from "@/sync/remote";

// mẫu file "dự kiến": ít file copy, nhiều file xoá hơn để người duyệt thấy được sẽ xoá gì
const SAMPLE_COPY = 20;
const SAMPLE_DELETE = 200;
const FLUSH_MS = 2000;

type FileRow = typeof runFiles.$inferInsert;

/** Chạy một run từ đầu đến cuối. Không bao giờ throw: mọi lỗi thành `failed`. */
export async function executeRun(
  db: DB, runId: number, opts: { signal?: AbortSignal; filesLimit?: number } = {},
): Promise<void> {
  const filesLimit = opts.filesLimit ?? Number(process.env.RUN_FILES_LIMIT ?? 10000);
  const secrets: string[] = [];
  const clean = (m: string) => redact(m, secrets);
  const ac = new AbortController();
  let abortReason = "";
  const abort = (reason: string) => { if (!abortReason) { abortReason = reason; ac.abort(); } };
  const onAppStop = () => abort("app tắt");
  if (opts.signal?.aborted) onAppStop(); else opts.signal?.addEventListener("abort", onAppStop, { once: true });
  const update = (set: Partial<typeof runs.$inferInsert>) => db.update(runs).set(set).where(eq(runs.id, runId)).run();
  const finish = (status: RunStatus, reason: string | null) =>
    void update({ status, statusReason: reason === null ? null : clean(reason), finishedAt: new Date(), speedBps: 0, etaS: null });
  const pollCancel = () => {
    // run biến mất = nháp bị thay/xoá: dừng luôn, đừng giữ slot runner tới khi rclone chạy xong
    const r = db.select({ c: runs.cancelRequested }).from(runs).where(eq(runs.id, runId)).get();
    if (!r || r.c) abort("Đã huỷ");
  };
  const timer = setInterval(() => { try { pollCancel(); } catch {} }, FLUSH_MS);

  try {
    const run = db.select().from(runs).where(eq(runs.id, runId)).get();
    if (!run) return;
    const job = db.select().from(jobs).where(eq(jobs.id, run.jobId)).get()!;
    update({ status: "checking", startedAt: run.startedAt ?? new Date() });
    pollCancel();
    if (abortReason) return finish("cancelled", abortReason);

    const src = loadConnectionWithSecret(db, job.srcConnectionId);
    const dst = loadConnectionWithSecret(db, job.dstConnectionId);
    secrets.push(src.secret.secretAccessKey, dst.secret.secretAccessKey);
    const env = { ...remoteEnv("SRC", src.conn, src.secret), ...remoteEnv("DST", dst.conn, dst.secret) };
    const srcPath = remotePath("SRC", job.srcBucket, job.srcPrefix);
    const dstPath = remotePath("DST", job.dstBucket, job.dstPrefix);
    const filters = filterArgs(job);

    // 1. Checking: đếm object hai bên, rồi dry run.
    const [srcSize, dstSize] = await Promise.all([
      rcloneSize(srcPath, env, filters, ac.signal),
      rcloneSize(dstPath, env, filters, ac.signal).catch((e) => {
        // bucket đích chưa tồn tại: coi như rỗng, rclone sẽ tự tạo khi copy
        if (e instanceof RcloneError && /directory not found/i.test(e.message)) return { count: 0, bytes: 0 };
        throw e;
      }),
    ]);

    let plannedCopy = 0, plannedDelete = 0, bytesTotal = 0, lastError = "";
    const samples: FileRow[] = [];
    let sampledCopy = 0, sampledDelete = 0;
    const dry = await runRclone(syncArgs(job, srcPath, dstPath, { dryRun: true }), env, (line) => {
      const ev = parseLogLine(line);
      if (ev.kind === "file" && ev.dryRun) {
        if (ev.op === "copy") { plannedCopy++; bytesTotal += ev.size ?? 0; } else plannedDelete++;
        const take = ev.op === "copy" ? sampledCopy++ < SAMPLE_COPY : sampledDelete++ < SAMPLE_DELETE;
        if (take) samples.push({ runId, path: ev.path, op: ev.op, size: ev.size, result: "planned" });
      }
      lastError = errorMessage(line) ?? lastError;
    }, ac.signal);
    if (dry.aborted || abortReason) return finish("cancelled", abortReason || "Đã huỷ");
    if (dry.exitCode !== 0) return finish("failed", lastError || `rclone thoát với mã ${dry.exitCode}`);

    const plannedSkip = Math.max(0, srcSize.count - plannedCopy);
    update({ plannedCopy, plannedDelete, plannedSkip, dstTotal: dstSize.count, bytesTotal });
    if (samples.length) db.insert(runFiles).values(samples).run();

    if (run.trigger === "dry_run") return finish("success", null);

    // 2. Bảo vệ xoá.
    const guard = checkDeleteGuard({
      mode: job.mode, plannedDelete, dstTotal: dstSize.count, thresholdPct: job.deleteThresholdPct, approvedDelete: run.approvedDelete,
    });
    if (!guard.ok) return finish("blocked", guard.reason);

    // 3. Chạy thật. --max-delete = số file đã duyệt/dự kiến: lưới an toàn thứ hai.
    update({ status: "running" });
    let copied = 0, deleted = 0, okRows = 0, errorLines = 0, sawStats = false;
    let progress = { bytesDone: 0, speedBps: 0, etaS: null as number | null, errors: 0 };
    let statsLastError: string | null = null;
    let pending: FileRow[] = [];
    const flush = () => {
      if (pending.length) { db.insert(runFiles).values(pending).run(); pending = []; }
      update({ copied, deleted, ...progress });
    };
    const flushTimer = setInterval(() => { try { flush(); } catch {} }, FLUSH_MS);
    let real;
    try {
      real = await runRclone(syncArgs(job, srcPath, dstPath, { dryRun: false, maxDelete: plannedDelete }), env, (line) => {
        const ev = parseLogLine(line);
        if (ev.kind === "file" && !ev.dryRun) {
          if (ev.op === "copy") copied++; else deleted++;
          if (okRows < filesLimit) { okRows++; pending.push({ runId, path: ev.path, op: ev.op, size: ev.size, result: "ok" }); }
        } else if (ev.kind === "stats") {
          sawStats = true;
          statsLastError = ev.lastError;
          progress = { bytesDone: ev.bytes, speedBps: ev.speed, etaS: ev.eta, errors: ev.errors };
          if (ev.totalBytes > bytesTotal) { bytesTotal = ev.totalBytes; update({ bytesTotal }); }
        } else if (ev.kind === "error") {
          errorLines++;
          lastError = ev.message;
          pending.push({ runId, path: ev.path ?? "", op: null, result: "error", message: clean(ev.message) });
        } else {
          lastError = errorMessage(line) ?? lastError;
        }
      }, ac.signal);
    } finally {
      clearInterval(flushTimer);
      if (!sawStats) progress.errors = errorLines;
      flush();
    }

    if (real.aborted || abortReason) return finish("cancelled", abortReason || "Đã huỷ");
    const errors = Math.max(progress.errors, real.exitCode !== 0 ? 1 : 0);
    update({ errors });
    if (real.exitCode === 0 && errors === 0) return finish("success", null);
    const reason = statsLastError || lastError || `rclone thoát với mã ${real.exitCode}`;
    return finish(copied + deleted > 0 ? "partial" : "failed", reason);
  } catch (e) {
    try {
      if (e instanceof AbortedError || abortReason) finish("cancelled", abortReason || "Đã huỷ");
      else finish("failed", e instanceof Error ? e.message : String(e));
    } catch {}
  } finally {
    clearInterval(timer);
    opts.signal?.removeEventListener("abort", onAppStop);
  }
}
