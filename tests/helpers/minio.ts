import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { ConnectionInput } from "@/server/connections";
import { remoteEnv } from "@/sync/remote";

const PORT = { a: 9101, b: 9102 } as const;

export function minioConn(n: "a" | "b", over: Partial<ConnectionInput> = {}): ConnectionInput {
  return {
    name: `minio-${n}`, provider: "Minio", region: "us-east-1", endpoint: `http://localhost:${PORT[n]}`,
    pathStyle: true, accessKeyId: "minioadmin", secretAccessKey: "minioadmin", ...over,
  };
}

function rclone(n: "a" | "b", args: string[]): string {
  const c = minioConn(n);
  const env = { ...process.env, ...remoteEnv("CHK", { ...c, endpoint: c.endpoint! }, c) };
  return execFileSync(process.env.RCLONE_BIN ?? "rclone", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
}

/** Tạo bucket tên ngẫu nhiên và ghi các file vào đó. */
export async function freshBucket(n: "a" | "b", files: Record<string, string>, bucket = `t-${randomBytes(6).toString("hex")}`): Promise<string> {
  rclone(n, ["mkdir", `chk:${bucket}`]);
  if (Object.keys(files).length) {
    const dir = mkdtempSync(path.join(tmpdir(), "synchub-src-"));
    for (const [p, body] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      writeFileSync(path.join(dir, p), body);
    }
    rclone(n, ["copy", dir, `chk:${bucket}`]);
  }
  return bucket;
}

export async function listBucket(n: "a" | "b", bucket: string): Promise<string[]> {
  return rclone(n, ["lsf", "-R", "--files-only", `chk:${bucket}`]).split(/\r?\n/).filter(Boolean).sort();
}
