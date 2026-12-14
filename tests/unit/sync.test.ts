import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { remoteEnv, remotePath, syncPairs } from "@/sync/remote";
import { filterArgs, syncArgs, type SyncSpec } from "@/sync/args";
import { parseLogLine, type LogEvent } from "@/sync/log";
import { checkDeleteGuard } from "@/sync/guard";
import { overlaps } from "@/sync/overlap";

const sec = { accessKeyId: "AK", secretAccessKey: "SK" };
const aws = { provider: "AWS", region: "ap-southeast-1", endpoint: null, pathStyle: false };
const minio = { provider: "Minio", region: "us-east-1", endpoint: "http://10.0.0.21:9000", pathStyle: true };
const spec: SyncSpec = { mode: "copy", compare: "modtime", include: [], exclude: [], transfers: 8 };
const fixture = (n: string): LogEvent[] =>
  readFileSync(`tests/fixtures/rclone/${n}.jsonl`, "utf8").split(/\r?\n/).filter(Boolean).map(parseLogLine);

describe("remote", () => {
  it("bỏ / ở đầu và cuối prefix, prefix rỗng là cả bucket", () => {
    expect(remotePath("SRC", "prod-invoices", "/2026/")).toBe("src:prod-invoices/2026");
    expect(remotePath("SRC", "b", "2026")).toBe("src:b/2026");
    expect(remotePath("SRC", "b", "2026/")).toBe("src:b/2026");
    expect(remotePath("DST", "b", "")).toBe("dst:b");
    expect(remotePath("CHK", "b", "/")).toBe("chk:b");
  });
  it("remoteEnv cho AWS: không endpoint, ENV_AUTH=false", () => {
    const env = remoteEnv("SRC", aws, sec);
    expect(env).toMatchObject({
      RCLONE_CONFIG_SRC_TYPE: "s3", RCLONE_CONFIG_SRC_PROVIDER: "AWS", RCLONE_CONFIG_SRC_ACCESS_KEY_ID: "AK",
      RCLONE_CONFIG_SRC_SECRET_ACCESS_KEY: "SK", RCLONE_CONFIG_SRC_REGION: "ap-southeast-1",
      RCLONE_CONFIG_SRC_ENV_AUTH: "false", RCLONE_CONFIG_SRC_FORCE_PATH_STYLE: "false",
    });
    expect(env).not.toHaveProperty("RCLONE_CONFIG_SRC_ENDPOINT");
  });
  it("remoteEnv bật multipart sớm, mỗi phần nhỏ hơn hẳn giới hạn 100MB của proxy", () => {
    expect(remoteEnv("DST", aws, sec)).toMatchObject({
      RCLONE_CONFIG_DST_UPLOAD_CUTOFF: "32M", RCLONE_CONFIG_DST_CHUNK_SIZE: "16M",
    });
  });
  it("remoteEnv cho MinIO: có endpoint, path style", () => {
    expect(remoteEnv("DST", minio, sec)).toMatchObject({
      RCLONE_CONFIG_DST_ENDPOINT: "http://10.0.0.21:9000", RCLONE_CONFIG_DST_FORCE_PATH_STYLE: "true",
    });
  });
});

describe("args", () => {
  it("exclude trước, include sau, thêm - ** khi có include", () => {
    expect(filterArgs({ ...spec, include: ["**/*.pdf"], exclude: ["**/tmp/**"] }))
      .toEqual(["--filter", "- **/tmp/**", "--filter", "+ **/*.pdf", "--filter", "- **"]);
    expect(filterArgs({ ...spec, exclude: ["*.tmp"] })).toEqual(["--filter", "- *.tmp"]);
    expect(filterArgs(spec)).toEqual([]);
  });
  it("mirror thật: sync, --checksum, --max-delete", () => {
    const a = syncArgs({ ...spec, mode: "mirror", compare: "checksum" }, "src:a", "dst:b", { dryRun: false, maxDelete: 140 });
    expect(a.slice(0, 3)).toEqual(["sync", "src:a", "dst:b"]);
    expect(a).toContain("--checksum");
    expect(a.join(" ")).toContain("--max-delete 140");
    expect(a.join(" ")).toContain("--use-json-log --log-level INFO --stats 2s --stats-log-level NOTICE --transfers 8 --retries 3 --low-level-retries 10");
    expect(a).not.toContain("--dry-run");
  });
  it("copy: không bao giờ có --max-delete; size → --size-only", () => {
    const a = syncArgs({ ...spec, mode: "copy", compare: "size" }, "s", "d", { dryRun: true, maxDelete: 5 });
    expect(a[0]).toBe("copy");
    expect(a).not.toContain("--max-delete");
    expect(a).toContain("--dry-run");
    expect(a).toContain("--size-only");
    expect(syncArgs(spec, "s", "d", { dryRun: false })).not.toContain("--checksum");
  });
  it("mirror với maxDelete 0 vẫn truyền --max-delete 0", () => {
    expect(syncArgs({ ...spec, mode: "mirror" }, "s", "d", { dryRun: false, maxDelete: 0 }).join(" ")).toContain("--max-delete 0");
  });
});

describe("parseLogLine", () => {
  it("dry run: file dự kiến copy và delete", () => {
    const files = fixture("dry-run").filter((e) => e.kind === "file");
    expect(files).toEqual([
      { kind: "file", op: "copy", path: "a/1.txt", size: 3, dryRun: true },
      { kind: "file", op: "copy", path: "2.txt", size: 3, dryRun: true },
      { kind: "file", op: "delete", path: "gone.txt", size: 1, dryRun: true },
    ]);
  });
  it("chạy thật: copy new/replaced, delete, stats", () => {
    const ev = fixture("real-run");
    expect(ev.filter((e) => e.kind === "file")).toEqual([
      { kind: "file", op: "copy", path: "a/1.txt", size: 3, dryRun: false },
      { kind: "file", op: "copy", path: "2.txt", size: 3, dryRun: false },
      { kind: "file", op: "delete", path: "gone.txt", size: null, dryRun: false },
    ]);
    expect(ev.find((e) => e.kind === "stats")).toMatchObject({ kind: "stats", transfers: 2, deletes: 1, errors: 0, fatal: false, bytes: 6, totalBytes: 6, eta: null, lastError: null });
    expect(ev.filter((e) => e.kind === "error")).toEqual([]);
  });
  it("vượt --max-delete: error có path, stats fatal", () => {
    const ev = fixture("max-delete");
    expect(ev).toContainEqual({ kind: "error", path: "g2.txt", message: "Got fatal error on delete: --max-delete threshold reached" });
    expect(ev.find((e) => e.kind === "stats")).toMatchObject({ fatal: true, lastError: "failed to delete 1 files", errors: 2 });
  });
  it("file lớn chép bằng multi-thread vẫn tính là copy", () => {
    const line = '{"time":"2026-12-14T11:25:30+07:00","level":"info","msg":"Multi-thread Copied (new)","size":1572864000,"object":"big.bin","objectType":"*s3.Object","source":"operations/copy.go:387"}';
    expect(parseLogLine(line)).toEqual({ kind: "file", op: "copy", path: "big.bin", size: 1572864000, dryRun: false });
  });
  it("dòng không phải JSON là other", () => {
    expect(parseLogLine("2026/12/14 03:35:03 ERROR : x")).toEqual({ kind: "other" });
    expect(parseLogLine("")).toEqual({ kind: "other" });
    expect(parseLogLine("null")).toEqual({ kind: "other" });
  });
});

describe("checkDeleteGuard", () => {
  const big = { mode: "mirror" as const, plannedDelete: 4000, dstTotal: 51370, thresholdPct: 5, approvedDelete: null };
  it("dưới ngưỡng thì qua", () => {
    expect(checkDeleteGuard({ ...big, plannedDelete: 140 })).toEqual({ ok: true });
  });
  it("vượt ngưỡng thì chặn, có lý do", () => {
    expect(checkDeleteGuard(big)).toEqual({ ok: false, reason: "vượt ngưỡng xoá: 4000 file (7.8%)" });
  });
  it("đã duyệt đủ số thì qua, duyệt thiếu thì chặn", () => {
    expect(checkDeleteGuard({ ...big, approvedDelete: 4000 })).toEqual({ ok: true });
    expect(checkDeleteGuard({ ...big, approvedDelete: 3999 }).ok).toBe(false);
  });
  it("đúng bằng ngưỡng vẫn qua", () => {
    expect(checkDeleteGuard({ mode: "mirror", plannedDelete: 5, dstTotal: 100, thresholdPct: 5, approvedDelete: null }).ok).toBe(true);
  });
  it("đích rỗng: 0 file xoá thì qua; có file xoá thì coi là 100%", () => {
    expect(checkDeleteGuard({ mode: "mirror", plannedDelete: 0, dstTotal: 0, thresholdPct: 5, approvedDelete: null }).ok).toBe(true);
    expect(checkDeleteGuard({ mode: "mirror", plannedDelete: 2, dstTotal: 0, thresholdPct: 5, approvedDelete: null }))
      .toEqual({ ok: false, reason: "vượt ngưỡng xoá: 2 file (100.0%)" });
  });
  it("copy không bao giờ bị chặn", () => {
    expect(checkDeleteGuard({ mode: "copy", plannedDelete: 999, dstTotal: 1, thresholdPct: 5, approvedDelete: null }).ok).toBe(true);
  });
});

describe("overlaps", () => {
  const e = (connectionId: number, bucket: string, prefix: string) => ({ connectionId, bucket, prefix });
  it("prefix lồng nhau, có / thừa", () => expect(overlaps(e(1, "b", "logs/"), e(1, "b", "/logs/app"))).toBe(true));
  it("prefix rỗng chồng mọi prefix", () => expect(overlaps(e(1, "b", ""), e(1, "b", "x"))).toBe(true));
  it("cùng prefix", () => expect(overlaps(e(1, "b", "x"), e(1, "b", "x/"))).toBe(true));
  it("prefix chung chuỗi nhưng khác thư mục", () => expect(overlaps(e(1, "b", "logs"), e(1, "b", "logs2"))).toBe(false));
  it("khác connection hoặc bucket", () => {
    expect(overlaps(e(1, "b", "a"), e(2, "b", "a"))).toBe(false);
    expect(overlaps(e(1, "b", "a"), e(1, "c", "a"))).toBe(false);
  });
});

describe("syncPairs", () => {
  const job = { srcBucket: "", srcPrefix: "", dstBucket: "", dstPrefix: "", srcBuckets: [] as string[] };
  it("một bucket: một cặp, không gắn tên bucket", () => {
    expect(syncPairs({ ...job, srcBucket: "a", srcPrefix: "p", dstBucket: "b" })).toEqual([{ bucket: null, src: "src:a/p", dst: "dst:b" }]);
  });
  it("nhiều bucket: bucket cùng tên ở đích, prefix áp cho từng bucket", () => {
    expect(syncPairs({ ...job, srcBuckets: ["x", "y"], srcPrefix: "2026", dstPrefix: "bk" })).toEqual([
      { bucket: "x", src: "src:x/2026", dst: "dst:x/bk" }, { bucket: "y", src: "src:y/2026", dst: "dst:y/bk" },
    ]);
  });
  it('"*": lấy mọi bucket đang có ở nguồn', () => {
    expect(syncPairs({ ...job, srcBuckets: ["*"] }, ["m", "n"]).map((p) => p.bucket)).toEqual(["m", "n"]);
  });
});
