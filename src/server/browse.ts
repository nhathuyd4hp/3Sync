import type { DB } from "@/db/client";
import { redact } from "@/lib/crypto";
import { errorMessage, rcloneCat, runRclone } from "@/sync/rclone";
import { remoteEnv, remotePath, trimPrefix } from "@/sync/remote";
import { loadConnectionWithSecret } from "./connections";

export type Entry = { name: string; isDir: boolean; size: number; modTime: string | null };
type Fail = { ok: false; message: string };

// shortcut: liệt kê cả cấp thư mục rồi mới cắt; thư mục cỡ trăm nghìn object sẽ chậm, khi cần thì phân trang bằng prefix
const MAX_ENTRIES = 5000;

class BadPath extends Error {}

/** Ghép bucket + prefix (+ tên) thành path rclone; chặn ".", "..", đoạn rỗng để không thoát khỏi thư mục đang xem. */
function target(bucket: string, prefix: string, name?: string): string {
  const segs = trimPrefix(prefix.trim()).split("/").filter(Boolean);
  if (name !== undefined) {
    if (!name || name.includes("/")) throw new BadPath();
    segs.push(name);
  }
  if (!bucket || bucket.includes("/") || bucket === "." || bucket === ".." || segs.some((s) => s === "." || s === "..")) throw new BadPath();
  return remotePath("CHK", bucket, segs.join("/"));
}

/** Chạy rclone với credential của connection; trả về các dòng output (trừ log), lỗi đã che secret. */
async function chk(db: DB, id: number, args: string[]): Promise<{ ok: true; out: string[] } | Fail> {
  const { conn, secret } = loadConnectionWithSecret(db, id);
  const hide = (m: string) => redact(m, [secret.secretAccessKey]);
  const out: string[] = [];
  let lastError = "";
  try {
    const { exitCode } = await runRclone([...args, "--use-json-log", "--low-level-retries", "2", "--contimeout", "10s"], remoteEnv("CHK", conn, secret), (line) => {
      if (line.startsWith('{"time"')) lastError = errorMessage(line) ?? lastError;
      else out.push(line);
    }, AbortSignal.timeout(60_000));
    return exitCode === 0 ? { ok: true, out } : { ok: false, message: hide(lastError || `rclone thoát với mã ${exitCode}`) };
  } catch (e) {
    return { ok: false, message: hide(e instanceof Error ? e.message : String(e)) };
  }
}

const badPath: Fail = { ok: false, message: "Đường dẫn không hợp lệ" };

export async function listEntries(db: DB, id: number, bucket: string, prefix: string): Promise<{ ok: true; entries: Entry[]; truncated: boolean } | Fail> {
  let path: string;
  try { path = target(bucket, prefix); } catch { return badPath; }
  const r = await chk(db, id, ["lsjson", "--max-depth", "1", "--no-mimetype", path]);
  if (!r.ok) return r;
  const entries = r.out.filter((l) => l.startsWith('{"Path"')).map((l) => {
    const j = JSON.parse(l.replace(/,$/, "")) as { Name: string; Size: number; ModTime?: string; IsDir: boolean };
    return { name: j.Name, isDir: j.IsDir, size: j.IsDir ? 0 : j.Size, modTime: j.IsDir ? null : j.ModTime ?? null };
  });
  entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
  return { ok: true, entries: entries.slice(0, MAX_ENTRIES), truncated: entries.length > MAX_ENTRIES };
}

/** Size của một object; null nếu không có (rclone trả về "thư mục" rỗng cho key không tồn tại). */
export async function statObject(db: DB, id: number, bucket: string, key: string): Promise<{ name: string; size: number } | null> {
  const name = key.split("/").pop() ?? "";
  let path: string;
  try { path = target(bucket, key.slice(0, key.length - name.length), name); } catch { return null; }
  const r = await chk(db, id, ["lsjson", "--stat", "--no-mimetype", path]);
  if (!r.ok) return null;
  try {
    const j = JSON.parse(r.out.join("\n")) as { IsDir: boolean; Size: number };
    return j.IsDir ? null : { name, size: j.Size };
  } catch { return null; }
}

/** Stream nội dung object; gọi statObject trước để biết object có tồn tại. */
export function openObject(db: DB, id: number, bucket: string, key: string, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const { conn, secret } = loadConnectionWithSecret(db, id);
  const name = key.split("/").pop() ?? "";
  return rcloneCat(target(bucket, key.slice(0, key.length - name.length), name), remoteEnv("CHK", conn, secret), signal);
}

/** Xoá các mục đã chọn trong một thư mục: file thì xoá file, thư mục thì xoá mọi object bên trong. */
export async function deleteEntries(db: DB, id: number, bucket: string, prefix: string, items: { name: string; isDir: boolean }[]): Promise<{ ok: true; deleted: number } | Fail> {
  let paths: { path: string; isDir: boolean }[];
  try { paths = items.map((i) => ({ path: target(bucket, prefix, i.name), isDir: i.isDir })); } catch { return badPath; }
  let deleted = 0;
  for (const p of paths) {
    const r = await chk(db, id, [p.isDir ? "purge" : "deletefile", p.path]);
    if (!r.ok) return { ok: false, message: `Đã xoá ${deleted}/${paths.length}; lỗi: ${r.message}` };
    deleted++;
  }
  return { ok: true, deleted };
}

/** Xoá hẳn các bucket (cả object bên trong). Kiểm tra mọi tên trước, có tên sai thì không xoá gì. */
export async function deleteBuckets(db: DB, id: number, buckets: string[]): Promise<{ ok: true; deleted: number } | Fail> {
  let paths: string[];
  try { paths = buckets.map((b) => target(b, "")); } catch { return badPath; }
  let deleted = 0;
  for (const p of paths) {
    const r = await chk(db, id, ["purge", p]);
    if (!r.ok) return { ok: false, message: `Đã xoá ${deleted}/${paths.length} bucket; lỗi: ${r.message}` };
    deleted++;
  }
  return { ok: true, deleted };
}
