import type { S3Secret } from "@/server/connections";

export type RemoteName = "SRC" | "DST" | "CHK";
export type RemoteConn = { provider: string; region: string; endpoint: string | null; pathStyle: boolean };

export const trimPrefix = (prefix: string) => prefix.replace(/^\/+|\/+$/g, "");

/** Khai báo remote rclone bằng biến môi trường: không ghi file config, không để secret trong argv. */
export function remoteEnv(name: RemoteName, conn: RemoteConn, secret: S3Secret): Record<string, string> {
  const p = `RCLONE_CONFIG_${name}_`;
  return {
    [`${p}TYPE`]: "s3",
    [`${p}PROVIDER`]: conn.provider,
    [`${p}ACCESS_KEY_ID`]: secret.accessKeyId,
    [`${p}SECRET_ACCESS_KEY`]: secret.secretAccessKey,
    [`${p}REGION`]: conn.region,
    ...(conn.endpoint ? { [`${p}ENDPOINT`]: conn.endpoint } : {}),
    [`${p}FORCE_PATH_STYLE`]: String(conn.pathStyle),
    [`${p}ENV_AUTH`]: "false",
    // Proxy/domain thường chặn request > 100MB: file > 32MiB đi multipart, mỗi phần 16MiB
    // (rclone tự tăng cỡ phần chỉ khi file > ~156GiB để không vượt 10.000 phần).
    [`${p}UPLOAD_CUTOFF`]: "32M",
    [`${p}CHUNK_SIZE`]: "16M",
  };
}

export function remotePath(name: RemoteName, bucket: string, prefix: string): string {
  // bucket rỗng = gốc tài khoản: rclone sẽ sync mọi bucket, không bao giờ là điều job muốn
  if (!bucket) throw new Error("remotePath: thiếu tên bucket");
  const p = trimPrefix(prefix);
  return `${name.toLowerCase()}:${bucket}${p ? "/" + p : ""}`;
}

export type SyncPair = { bucket: string | null; src: string; dst: string };
type PairJob = { srcBucket: string; srcPrefix: string; dstBucket: string; dstPrefix: string; srcBuckets: string[] };

/** Các cặp nguồn→đích của một run. Nhiều bucket: bucket cùng tên ở đích; "*" = `allSrc` (bucket đang có ở nguồn). */
export function syncPairs(job: PairJob, allSrc: string[] = []): SyncPair[] {
  if (!job.srcBuckets.length)
    return [{ bucket: null, src: remotePath("SRC", job.srcBucket, job.srcPrefix), dst: remotePath("DST", job.dstBucket, job.dstPrefix) }];
  const names = job.srcBuckets.includes("*") ? allSrc : job.srcBuckets;
  return names.map((b) => ({ bucket: b, src: remotePath("SRC", b, job.srcPrefix), dst: remotePath("DST", b, job.dstPrefix) }));
}
