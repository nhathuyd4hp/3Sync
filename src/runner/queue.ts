import { and, asc, eq, inArray, lt } from "drizzle-orm";
import type { DB } from "@/db/client";
import { jobs, runs } from "@/db/schema";
import { executeRun } from "./execute-run";

const DAY = 86_400_000;

export function claimNextRun(db: DB): number | null {
  return db.transaction((tx) => {
    const next = tx.select({ id: runs.id }).from(runs).where(eq(runs.status, "queued")).orderBy(asc(runs.id)).limit(1).get();
    if (!next) return null;
    tx.update(runs).set({ status: "checking", startedAt: new Date() }).where(eq(runs.id, next.id)).run();
    return next.id;
  }, { behavior: "immediate" });
}

/** Lần bật app: không run nào còn "đang chạy", và không tự chạy lại những gì không ai bấm. */
export function recoverOnBoot(db: DB, now: Date): { failed: number; cancelled: number } {
  const failed = db.update(runs)
    .set({ status: "failed", statusReason: "app đã tắt khi run đang chạy", finishedAt: now, speedBps: 0, etaS: null })
    .where(inArray(runs.status, ["checking", "running"])).run().changes;
  const cancelled = db.update(runs)
    .set({ status: "cancelled", statusReason: "app đã tắt trước khi run bắt đầu", finishedAt: now })
    .where(eq(runs.status, "queued")).run().changes;
  return { failed, cancelled };
}

export function purgeOld(db: DB, now: Date, retentionDays: number): void {
  db.delete(runs).where(lt(runs.finishedAt, new Date(now.getTime() - retentionDays * DAY))).run();
  db.delete(jobs).where(and(eq(jobs.draft, true), lt(jobs.createdAt, new Date(now.getTime() - DAY)))).run();
}

type Execute = (db: DB, runId: number, opts?: { signal?: AbortSignal }) => Promise<void>;

export function createRunner(db: DB, opts: { maxParallel: number; execute?: Execute }) {
  const execute = opts.execute ?? executeRun;
  const running = new Map<number, { ac: AbortController; done: Promise<void> }>();
  let stopped = false;

  function tick() {
    while (!stopped && running.size < opts.maxParallel) {
      const id = claimNextRun(db);
      if (id === null) return;
      const ac = new AbortController();
      const done = execute(db, id, { signal: ac.signal })
        .catch((e) => console.error(`[runner] run #${id} lỗi ngoài dự kiến`, e))
        .finally(() => running.delete(id));
      running.set(id, { ac, done });
    }
  }

  async function stop() {
    stopped = true;
    const all = [...running.values()];
    for (const r of all) r.ac.abort();
    await Promise.race([Promise.all(all.map((r) => r.done)), new Promise((r) => setTimeout(r, 20_000))]);
  }

  return { tick, stop, active: () => running.size };
}
