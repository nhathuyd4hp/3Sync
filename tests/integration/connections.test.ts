import type { DB } from "@/db/client";
import { describe, expect, it } from "vitest";
import { testDb } from "../helpers/db";
import { jobs } from "@/db/schema";
import { ValidationError } from "@/lib/errors";
import {
  ConnectionInUseError, createConnection, deleteConnection, listConnections,
  loadConnectionWithSecret, updateConnection, type ConnectionInput,
} from "@/server/connections";

const input: ConnectionInput = {
  name: "minio-a", provider: "Minio", region: "us-east-1", endpoint: "http://localhost:9101",
  pathStyle: true, accessKeyId: "minioadmin", secretAccessKey: "TOPSECRET",
};

describe("connections", () => {
  it("tạo connection, chỉ trả key hint, không lộ secret", () => {
    const db = testDb();
    const v = createConnection(db, input);
    expect(v.keyHint).toBe("…dmin");
    expect(v.jobs).toEqual([]);
    expect(JSON.stringify(listConnections(db))).not.toContain("TOPSECRET");
    expect(JSON.stringify(v)).not.toContain("TOPSECRET");
    expect(loadConnectionWithSecret(db, v.id).secret).toEqual({ accessKeyId: "minioadmin", secretAccessKey: "TOPSECRET" });
  });

  it("validate tên, endpoint, trùng tên", () => {
    const db = testDb();
    expect(() => createConnection(db, { ...input, name: "   " })).toThrow(ValidationError);
    expect(() => createConnection(db, { ...input, name: "x".repeat(81) })).toThrow(ValidationError);
    expect(createConnection(db, { ...input, name: "  Kho S3 Kế toán (prod)  " }).name).toBe("Kho S3 Kế toán (prod)");
    expect(() => createConnection(db, { ...input, endpoint: undefined })).toThrow(ValidationError);
    expect(() => createConnection(db, { ...input, endpoint: "ftp://x" })).toThrow(ValidationError);
    expect(() => createConnection(db, { ...input, provider: "AWS", endpoint: undefined })).not.toThrow();
    createConnection(db, { ...input, name: "dup" });
    try { createConnection(db, { ...input, name: "dup" }); expect.unreachable(); }
    catch (e) { expect(e).toBeInstanceOf(ValidationError); expect((e as ValidationError).field).toBe("name"); }
  });

  const addJob = (db: DB, connId: number, id: string, name: string, draft: boolean) => db.insert(jobs).values({
    id, name, mode: "copy", srcConnectionId: connId, srcBucket: "a", srcPrefix: "",
    dstConnectionId: connId, dstBucket: "b", dstPrefix: "", compare: "checksum", include: [], exclude: [], draft,
  }).run();

  it("không xoá được connection đang được job thật dùng; liệt kê tên job", () => {
    const db = testDb();
    const c = createConnection(db, input);
    addJob(db, c.id, "job_abcd", "Backup hoá đơn", false);
    try { deleteConnection(db, c.id); expect.unreachable(); }
    catch (e) { expect(e).toBeInstanceOf(ConnectionInUseError); expect((e as ConnectionInUseError).jobCount).toBe(1); }
    expect(listConnections(db)[0].jobs).toEqual([{ id: "job_abcd", name: "Backup hoá đơn" }]);
  });

  it("job nháp (wizard bỏ dở) không tính là đang dùng và bị xoá theo connection", () => {
    const db = testDb();
    const c = createConnection(db, input);
    addJob(db, c.id, "job_d1", "nháp", true);
    expect(listConnections(db)[0].jobs).toEqual([]);
    deleteConnection(db, c.id);
    expect(listConnections(db)).toEqual([]);
    expect(db.select().from(jobs).all()).toEqual([]);
  });

  it("xoá connection không dùng", () => {
    const db = testDb();
    const c = createConnection(db, input);
    deleteConnection(db, c.id);
    expect(listConnections(db)).toHaveLength(0);
  });

  it("update với secret rỗng giữ secret cũ, đổi access key thì đổi hint", () => {
    const db = testDb();
    const c = createConnection(db, input);
    const v = updateConnection(db, c.id, { ...input, accessKeyId: "NEWKEY99", secretAccessKey: "" });
    expect(v.keyHint).toBe("…EY99");
    expect(loadConnectionWithSecret(db, c.id).secret).toEqual({ accessKeyId: "NEWKEY99", secretAccessKey: "TOPSECRET" });
    updateConnection(db, c.id, { ...input, secretAccessKey: "S2" });
    expect(loadConnectionWithSecret(db, c.id).secret.secretAccessKey).toBe("S2");
  });
});
