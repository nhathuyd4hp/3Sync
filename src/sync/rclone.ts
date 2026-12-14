import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

// Chỉ truyền những biến cần để chạy, không kế thừa AWS_* hay biến khác của tiến trình cha.
// SystemRoot: trên Windows thiếu biến này thì networking của Go không chạy.
const PASS_ENV = ["PATH", "Path", "HOME", "USERPROFILE", "TEMP", "TMP", "SystemRoot", "TZ"];

export const rcloneBin = () => process.env.RCLONE_BIN ?? "rclone";

function childEnv(env: Record<string, string>): NodeJS.ProcessEnv {
  const base: Record<string, string> = {};
  for (const k of PASS_ENV) if (process.env[k] !== undefined) base[k] = process.env[k]!;
  return { ...base, ...env } as NodeJS.ProcessEnv;
}

/** `rclone cat` dạng stream byte (tải file về); huỷ stream hoặc signal thì dừng rclone. */
export function rcloneCat(path: string, env: Record<string, string>, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const child = spawn(/*turbopackIgnore: true*/ rcloneBin(), ["cat", path], { env: childEnv(env), windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  signal?.addEventListener("abort", () => child.kill(), { once: true });
  return Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>;
}

export function runRclone(
  args: string[], env: Record<string, string>, onLine: (line: string) => void, signal?: AbortSignal,
): Promise<{ exitCode: number; aborted: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(/*turbopackIgnore: true*/ rcloneBin(), args, { env: childEnv(env), windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let aborted = false;
    const onAbort = () => { aborted = true; child.kill(); };
    if (signal?.aborted) onAbort(); else signal?.addEventListener("abort", onAbort, { once: true });
    createInterface({ input: child.stdout }).on("line", onLine);
    createInterface({ input: child.stderr }).on("line", onLine);
    child.on("error", (e) => { signal?.removeEventListener("abort", onAbort); reject(e); });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      resolve({ exitCode: code ?? -1, aborted });
    });
  });
}

/** Thông báo lỗi có ý nghĩa trong một dòng log JSON của rclone (null nếu không phải dòng lỗi). */
export function errorMessage(line: string): string | null {
  try {
    const j = JSON.parse(line) as { level?: string; msg?: string };
    if (j.level === "error" || (typeof j.msg === "string" && j.msg.startsWith("Failed to"))) return j.msg ?? null;
  } catch {
    if (/\b(ERROR|CRITICAL)\b/.test(line)) return line;
  }
  return null;
}

export class RcloneError extends Error {
  constructor(message: string, public exitCode: number) { super(message); this.name = "RcloneError"; }
}

export class AbortedError extends Error {
  constructor() { super("aborted"); this.name = "AbortedError"; }
}

export async function rcloneSize(
  path: string, env: Record<string, string>, filters: string[], signal?: AbortSignal,
): Promise<{ count: number; bytes: number }> {
  let result: { count: number; bytes: number } | null = null;
  let lastError = "";
  const { exitCode, aborted } = await runRclone(["size", "--json", "--use-json-log", ...filters, path], env, (line) => {
    try {
      const j = JSON.parse(line);
      if (typeof j?.count === "number" && typeof j?.bytes === "number") { result = { count: j.count, bytes: j.bytes }; return; }
    } catch {}
    lastError = errorMessage(line) ?? lastError;
  }, signal);
  if (aborted) throw new AbortedError();
  if (exitCode !== 0 || !result) throw new RcloneError(lastError || `rclone size thoát với mã ${exitCode}`, exitCode);
  return result;
}

/** Tên các bucket của một remote S3 (`src:`). */
export async function rcloneBuckets(remote: string, env: Record<string, string>, signal?: AbortSignal): Promise<string[]> {
  const names: string[] = [];
  let lastError = "";
  const { exitCode, aborted } = await runRclone(["lsf", "--dirs-only", "--use-json-log", remote], env, (line) => {
    if (line.endsWith("/") && !line.startsWith("{")) names.push(line.slice(0, -1));
    else lastError = errorMessage(line) ?? lastError;
  }, signal);
  if (aborted) throw new AbortedError();
  if (exitCode !== 0) throw new RcloneError(lastError || `rclone lsf thoát với mã ${exitCode}`, exitCode);
  return names.sort();
}
