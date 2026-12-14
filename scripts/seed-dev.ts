// Dữ liệu mẫu cho dev: 2 connection tới MinIO dev, bucket mẫu, 3 job. Chạy: npm run seed:dev
import { execFileSync } from "node:child_process";
import { getDb, migrateDb } from "../src/db/client";
import { createConnection, listConnections, type ConnectionInput } from "../src/server/connections";
import { createDraftJob, finalizeJob, listJobs } from "../src/server/jobs";
import { remoteEnv } from "../src/sync/remote";
import { runs } from "../src/db/schema";
import { eq } from "drizzle-orm";

const conn = (n: "a" | "b", port: number): ConnectionInput => ({
  name: `minio-${n}`, provider: "Minio", region: "us-east-1", endpoint: `http://localhost:${port}`,
  pathStyle: true, accessKeyId: "minioadmin", secretAccessKey: "minioadmin",
});

function rclone(c: ConnectionInput, args: string[], input?: string) {
  const env = { ...process.env, ...remoteEnv("CHK", { ...c, endpoint: c.endpoint! }, c) };
  execFileSync(process.env.RCLONE_BIN ?? "rclone", args, { env, input, stdio: [input ? "pipe" : "ignore", "ignore", "inherit"] });
}

const db = getDb();
migrateDb(db);
const a = conn("a", 9101), b = conn("b", 9102);
const existing = new Map(listConnections(db).map((c) => [c.name, c.id]));
const idA = existing.get(a.name) ?? createConnection(db, a).id;
const idB = existing.get(b.name) ?? createConnection(db, b).id;

for (const bucket of ["invoices", "logs", "media"]) {
  rclone(a, ["mkdir", `chk:${bucket}`]);
  for (let i = 0; i < 30; i++) rclone(a, ["rcat", `chk:${bucket}/2026/file-${i}.txt`], `sample ${bucket} ${i}\n`.repeat(200));
}
rclone(b, ["mkdir", "chk:backup"]);

const jobsWanted = [
  { name: "invoices-backup", mode: "mirror" as const, src: "invoices", dst: "invoices" },
  { name: "logs-archive", mode: "copy" as const, src: "logs", dst: "logs" },
  { name: "media-copy", mode: "copy" as const, src: "media", dst: "media" },
];
const have = new Set(listJobs(db, "all").map((j) => j.name));
for (const j of jobsWanted) {
  if (have.has(j.name)) continue;
  const { jobId, runId } = createDraftJob(db, {
    name: j.name, mode: j.mode, compare: "checksum", include: [], exclude: [], transfers: 8, deleteThresholdPct: 5,
    src: { connectionId: idA, bucket: j.src, prefix: "2026" }, dst: { connectionId: idB, bucket: "backup", prefix: j.dst },
  });
  // seed không chờ dry run: đánh dấu xong để tạo job ngay, run đầu tiên do người dùng bấm
  db.update(runs).set({ status: "success", finishedAt: new Date() }).where(eq(runs.id, runId)).run();
  const { runId: first } = finalizeJob(db, jobId);
  db.delete(runs).where(eq(runs.id, first)).run();
}
console.log("seed xong:", listJobs(db, "all").map((j) => j.name).join(", "));
