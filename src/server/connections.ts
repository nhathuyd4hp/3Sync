import { and, eq, or, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { connections, jobs, PROVIDERS } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { cleanName, isUniqueViolation, ValidationError } from "@/lib/errors";

export type Provider = (typeof PROVIDERS)[number];
export type S3Secret = { accessKeyId: string; secretAccessKey: string };
export type ConnectionInput = {
  name: string; provider: Provider; region: string; endpoint?: string; pathStyle: boolean;
  accessKeyId: string; secretAccessKey: string;
};
export type ConnectionView = {
  id: number; name: string; provider: Provider; region: string; endpoint: string | null; pathStyle: boolean;
  keyHint: string; lastCheckAt: Date | null; lastCheckOk: boolean | null; lastCheckError: string | null;
  /** job thật (không tính nháp của wizard bỏ dở) đang dùng connection này */
  jobs: { id: string; name: string }[];
};

export class ConnectionInUseError extends Error {
  constructor(public jobCount: number) {
    super(`Đang được ${jobCount} job dùng`);
    this.name = "ConnectionInUseError";
  }
}


function validate(input: Omit<ConnectionInput, "secretAccessKey">) {
  if (!PROVIDERS.includes(input.provider)) throw new ValidationError("provider", "Nhà cung cấp không hợp lệ");
  if (!input.region.trim()) throw new ValidationError("region", "Cần nhập region");
  if (!input.accessKeyId.trim()) throw new ValidationError("accessKeyId", "Cần nhập Access key ID");
  const endpoint = input.endpoint?.trim();
  if (input.provider !== "AWS" || endpoint) {
    if (!endpoint) throw new ValidationError("endpoint", "Cần nhập endpoint");
    let ok = false;
    try { ok = ["http:", "https:"].includes(new URL(endpoint).protocol); } catch {}
    if (!ok) throw new ValidationError("endpoint", "Endpoint phải là URL http(s)");
  }
}

const viewCols = {
  id: connections.id, name: connections.name, provider: connections.provider, region: connections.region,
  endpoint: connections.endpoint, pathStyle: connections.pathStyle, keyHint: connections.keyHint,
  lastCheckAt: connections.lastCheckAt, lastCheckOk: connections.lastCheckOk, lastCheckError: connections.lastCheckError,
};
const usedBy = (id: number) => and(eq(jobs.draft, false), or(eq(jobs.srcConnectionId, id), eq(jobs.dstConnectionId, id)));

function withJobs(db: DB, row: Omit<ConnectionView, "jobs">): ConnectionView {
  return { ...row, jobs: db.select({ id: jobs.id, name: jobs.name }).from(jobs).where(usedBy(row.id)).orderBy(jobs.name).all() };
}

function getView(db: DB, id: number): ConnectionView {
  const row = db.select(viewCols).from(connections).where(eq(connections.id, id)).get();
  if (!row) throw new ValidationError("id", "Không tìm thấy connection");
  return withJobs(db, row);
}

function fields(input: Omit<ConnectionInput, "secretAccessKey">) {
  return {
    name: input.name,
    provider: input.provider,
    region: input.region.trim(),
    endpoint: input.endpoint?.trim() || null,
    pathStyle: input.pathStyle,
    keyHint: "…" + input.accessKeyId.trim().slice(-4),
  };
}

function uniqueName<T>(fn: () => T): T {
  try { return fn(); } catch (e) {
    if (isUniqueViolation(e)) throw new ValidationError("name", "Tên connection đã tồn tại");
    throw e;
  }
}

export function createConnection(db: DB, input: ConnectionInput): ConnectionView {
  input = { ...input, name: cleanName(input.name) };
  validate(input);
  if (!input.secretAccessKey) throw new ValidationError("secretAccessKey", "Cần nhập Secret access key");
  const secret: S3Secret = { accessKeyId: input.accessKeyId.trim(), secretAccessKey: input.secretAccessKey };
  const row = uniqueName(() =>
    db.insert(connections).values({ ...fields(input), secretEnc: encryptSecret(secret) }).returning({ id: connections.id }).get(),
  );
  return getView(db, row.id);
}

export function updateConnection(
  db: DB, id: number, input: Omit<ConnectionInput, "secretAccessKey"> & { secretAccessKey?: string },
): ConnectionView {
  input = { ...input, name: cleanName(input.name) };
  validate(input);
  const { secret: old } = loadConnectionWithSecret(db, id);
  const secret: S3Secret = { accessKeyId: input.accessKeyId.trim(), secretAccessKey: input.secretAccessKey || old.secretAccessKey };
  uniqueName(() =>
    db.update(connections).set({ ...fields(input), secretEnc: encryptSecret(secret) }).where(eq(connections.id, id)).run(),
  );
  return getView(db, id);
}

export function listConnections(db: DB): ConnectionView[] {
  return db.select(viewCols).from(connections).orderBy(connections.name).all().map((r) => withJobs(db, r));
}

export function deleteConnection(db: DB, id: number): void {
  db.transaction((tx) => {
    const n = tx.select({ n: sql<number>`count(*)` }).from(jobs).where(usedBy(id)).get()!.n;
    if (n > 0) throw new ConnectionInUseError(n);
    // nháp của wizard bỏ dở: không hiện ở đâu cả nên không được chặn việc xoá (run của nó xoá theo cascade)
    tx.delete(jobs).where(and(eq(jobs.draft, true), or(eq(jobs.srcConnectionId, id), eq(jobs.dstConnectionId, id)))).run();
    tx.delete(connections).where(eq(connections.id, id)).run();
  });
}

export function loadConnectionWithSecret(db: DB, id: number): { conn: typeof connections.$inferSelect; secret: S3Secret } {
  const conn = db.select().from(connections).where(eq(connections.id, id)).get();
  if (!conn) throw new ValidationError("connectionId", "Không tìm thấy connection");
  return { conn, secret: decryptSecret<S3Secret>(conn.secretEnc) };
}
