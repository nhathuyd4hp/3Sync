import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { remoteEnv } from "@/sync/remote";
import { freshBucket, minioConn } from "../helpers/minio";

// Domain upload bị chặn > 100MB/request: file lớn phải đi multipart, mỗi phần ≤ 100MB.
describe("multipart upload", () => {
  it("file 40MB được tải lên nhiều phần ≤ 16MiB (cấu hình remote thật của app)", async () => {
    const bucket = await freshBucket("a", {});
    const dir = mkdtempSync(path.join(tmpdir(), "synchub-mp-"));
    const file = path.join(dir, "big.bin");
    writeFileSync(file, randomBytes(40 * 1024 * 1024));
    const c = minioConn("a");
    const r = spawnSync(process.env.RCLONE_BIN ?? "rclone", ["copyto", file, `dst:${bucket}/big.bin`, "-vv"], {
      env: { ...process.env, ...remoteEnv("DST", { ...c, endpoint: c.endpoint! }, c) }, encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/started multipart upload/);
    const sizes = [...r.stderr.matchAll(/starting chunk \d+ size (\d+)Mi/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBe(3);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(16);
  });
});
