import { and, eq, inArray, or } from "drizzle-orm";
import type { DB } from "@/db/client";
import { ACTIVE_STATUSES, connections, jobs, PROVIDERS, runs } from "@/db/schema";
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
};

/** Connection có job liên quan đang chờ/chạy: phải huỷ hoặc đợi run xong rồi mới xoá được. */
export class ConnectionInUseError extends Error {
  constructor(public jobCount: number) {
    super(`Có ${jobCount} job liên quan đang chạy, hãy huỷ hoặc đợi chạy xong rồi xoá lại`);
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
/** mọi job (kể cả nháp) dùng connection này làm nguồn hoặc đích */
const linkedTo = (id: number) => or(eq(jobs.srcConnectionId, id), eq(jobs.dstConnectionId, id));

/** Tên các job thật (không tính nháp của wizard bỏ dở) liên kết với từng connection, theo id connection. */
export function linkedJobNames(db: DB): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const j of db.select({ name: jobs.name, src: jobs.srcConnectionId, dst: jobs.dstConnectionId }).from(jobs).where(eq(jobs.draft, false)).orderBy(jobs.name).all())
    for (const id of new Set([j.src, j.dst])) (out[id] ??= []).push(j.name);
  return out;
}

function getView(db: DB, id: number): ConnectionView {
  const row = db.select(viewCols).from(connections).where(eq(connections.id, id)).get();
  if (!row) throw new ValidationError("id", "Không tìm thấy connection");
  return row;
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
  return db.select(viewCols).from(connections).orderBy(connections.name).all();
}

/**
 * Xoá connection cùng mọi job liên kết (run và file log của job xoá theo cascade).
 * Từ chối nếu có job liên quan đang chờ/chạy: xoá lúc rclone đang dùng credential sẽ làm run hỏng giữa chừng.
 */
export function deleteConnection(db: DB, id: number): { deletedJobs: number } {
  return db.transaction((tx) => {
    const linked = tx.select({ id: jobs.id, draft: jobs.draft }).from(jobs).where(linkedTo(id)).all();
    const ids = linked.map((j) => j.id);
    if (ids.length) {
      const busy = tx.selectDistinct({ jobId: runs.jobId }).from(runs)
        .where(and(inArray(runs.jobId, ids), inArray(runs.status, [...ACTIVE_STATUSES]))).all();
      if (busy.length) throw new ConnectionInUseError(busy.length);
      tx.delete(jobs).where(inArray(jobs.id, ids)).run();
    }
    tx.delete(connections).where(eq(connections.id, id)).run();
    return { deletedJobs: linked.filter((j) => !j.draft).length };
  });
}

export function loadConnectionWithSecret(db: DB, id: number): { conn: typeof connections.$inferSelect; secret: S3Secret } {
  const conn = db.select().from(connections).where(eq(connections.id, id)).get();
  if (!conn) throw new ValidationError("connectionId", "Không tìm thấy connection");
  return { conn, secret: decryptSecret<S3Secret>(conn.secretEnc) };
}
