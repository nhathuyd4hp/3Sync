import { getDb, migrateDb } from "@/db/client";
import { getAppKey } from "@/lib/crypto";
import { createRunner, purgeOld, recoverOnBoot } from "./queue";

const g = globalThis as unknown as { __synchubBooted?: boolean };

export function bootApp(): void {
  if (g.__synchubBooted) return;
  g.__synchubBooted = true;
  const db = getDb();
  migrateDb(db);
  getAppKey(); // sinh khoá ngay lúc bật app, lỗi khoá thì lộ ra sớm
  const now = new Date();
  const rec = recoverOnBoot(db, now);
  purgeOld(db, now, Number(process.env.RUN_RETENTION_DAYS ?? 30));
  const runner = createRunner(db, { maxParallel: 1 }); // không chạy song song: các run xếp hàng, chạy lần lượt
  const timer = setInterval(() => {
    try { runner.tick(); } catch (e) { console.error("[runner] tick lỗi", e); }
  }, 1000);
  console.log(`[synchub] runner started (failed ${rec.failed}, cancelled ${rec.cancelled} run dang dở)`);

  const shutdown = async () => {
    clearInterval(timer);
    await runner.stop();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
