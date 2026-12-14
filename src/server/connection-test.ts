import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { connections } from "@/db/schema";
import { redact } from "@/lib/crypto";
import { errorMessage, runRclone } from "@/sync/rclone";
import { remoteEnv, remotePath } from "@/sync/remote";
import { loadConnectionWithSecret } from "./connections";

const TIMEOUT_MS = 15_000;

type Ls = { ok: true; paths: string[] } | { ok: false; message: string };

/** rclone lsjson với credential của connection; lỗi đã được che secret. */
async function lsjson(db: DB, id: number, bucket: string | undefined, prefix: string): Promise<Ls> {
  const { conn, secret } = loadConnectionWithSecret(db, id);
  const target = bucket ? remotePath("CHK", bucket, prefix) : "chk:";
  const args = ["lsjson", ...(bucket ? ["--max-depth", "1"] : ["--dirs-only"]), "--use-json-log", "--low-level-retries", "2", "--contimeout", "10s", target];
  const paths: string[] = [];
  let lastError = "";
  const hide = (m: string) => redact(m, [secret.secretAccessKey]);
  try {
    const { exitCode, aborted } = await runRclone(args, remoteEnv("CHK", conn, secret), (line) => {
      if (line.startsWith('{"Path"')) paths.push(JSON.parse(line.replace(/,$/, "")).Path);
      else lastError = errorMessage(line) ?? lastError;
    }, AbortSignal.timeout(TIMEOUT_MS));
    if (aborted) return { ok: false, message: "Hết thời gian chờ (15s)" };
    if (exitCode !== 0) return { ok: false, message: hide(lastError || `rclone thoát với mã ${exitCode}`) };
    return { ok: true, paths };
  } catch (e) {
    return { ok: false, message: hide(e instanceof Error ? e.message : String(e)) };
  }
}

/** Kiểm tra quyền đọc: liệt kê bucket (không có bucket) hoặc cấp đầu của bucket/prefix. */
export async function testConnection(db: DB, id: number, bucket?: string, prefix = ""): Promise<{ ok: boolean; message: string }> {
  const b = bucket?.trim();
  const ls = await lsjson(db, id, b, prefix);
  const result = ls.ok
    ? { ok: true, message: b ? `Đọc được bucket · ${ls.paths.length} object ở cấp đầu` : `Kết nối OK · ${ls.paths.length} bucket` }
    : ls;
  db.update(connections)
    .set({ lastCheckAt: new Date(), lastCheckOk: result.ok, lastCheckError: result.ok ? null : result.message })
    .where(eq(connections.id, id)).run();
  return result;
}

/** Danh sách bucket cho ô chọn bucket ở wizard (không ghi last_check). */
export async function listBuckets(db: DB, id: number): Promise<{ ok: true; buckets: string[] } | { ok: false; message: string }> {
  const ls = await lsjson(db, id, undefined, "");
  return ls.ok ? { ok: true, buckets: ls.paths.sort() } : ls;
}
