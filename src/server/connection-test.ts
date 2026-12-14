import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { connections } from "@/db/schema";
import { redact } from "@/lib/crypto";
import { errorMessage, runRclone } from "@/sync/rclone";
import { remoteEnv, remotePath } from "@/sync/remote";
import { loadConnectionWithSecret } from "./connections";

const TIMEOUT_MS = 15_000;

/** Kiểm tra quyền đọc: liệt kê bucket (không có bucket) hoặc cấp đầu của bucket/prefix. */
export async function testConnection(db: DB, id: number, bucket?: string, prefix = ""): Promise<{ ok: boolean; message: string }> {
  const { conn, secret } = loadConnectionWithSecret(db, id);
  const b = bucket?.trim();
  const target = b ? remotePath("CHK", b, prefix) : "chk:";
  const args = ["lsjson", ...(b ? ["--max-depth", "1"] : ["--dirs-only"]), "--use-json-log", "--low-level-retries", "2", "--contimeout", "10s", target];
  let entries = 0, lastError = "";
  let result: { ok: boolean; message: string };
  try {
    const { exitCode, aborted } = await runRclone(args, remoteEnv("CHK", conn, secret), (line) => {
      if (line.startsWith('{"Path"')) entries++;
      else lastError = errorMessage(line) ?? lastError;
    }, AbortSignal.timeout(TIMEOUT_MS));
    if (aborted) result = { ok: false, message: "Hết thời gian chờ (15s)" };
    else if (exitCode !== 0) result = { ok: false, message: redact(lastError || `rclone thoát với mã ${exitCode}`, [secret.secretAccessKey]) };
    else result = { ok: true, message: b ? `Đọc được bucket · ${entries} object ở cấp đầu` : `Kết nối OK · ${entries} bucket` };
  } catch (e) {
    result = { ok: false, message: redact(e instanceof Error ? e.message : String(e), [secret.secretAccessKey]) };
  }
  db.update(connections)
    .set({ lastCheckAt: new Date(), lastCheckOk: result.ok, lastCheckError: result.ok ? null : result.message })
    .where(eq(connections.id, id)).run();
  return result;
}
