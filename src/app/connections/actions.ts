"use server";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { ValidationError } from "@/lib/errors";
import { testConnection } from "@/server/connection-test";
import { ConnectionInUseError, createConnection, deleteConnection, updateConnection, type Provider } from "@/server/connections";

export type SaveResult = { ok: true; id: number } | { ok: false; field: string; message: string };

const str = (form: FormData, k: string) => String(form.get(k) ?? "");

export async function saveConnection(id: number | null, form: FormData): Promise<SaveResult> {
  const input = {
    name: str(form, "name").trim(),
    provider: str(form, "provider") as Provider,
    region: str(form, "region").trim(),
    endpoint: str(form, "endpoint").trim() || undefined,
    pathStyle: form.get("pathStyle") === "on",
    accessKeyId: str(form, "accessKeyId").trim(),
    secretAccessKey: str(form, "secretAccessKey"),
  };
  if (input.provider === "AWS") input.endpoint = undefined;
  try {
    const db = getDb();
    const v = id === null ? createConnection(db, input) : updateConnection(db, id, input);
    refresh();
    return { ok: true, id: v.id };
  } catch (e) {
    if (e instanceof ValidationError) return { ok: false, field: e.field, message: e.message };
    throw e;
  }
}

export async function removeConnection(id: number): Promise<{ error?: string }> {
  try {
    deleteConnection(getDb(), id);
  } catch (e) {
    if (e instanceof ConnectionInUseError) return { error: e.message };
    throw e;
  }
  refresh();
  return {};
}

export async function checkConnection(id: number, bucket?: string, prefix?: string): Promise<{ ok: boolean; message: string }> {
  const r = await testConnection(getDb(), id, bucket, prefix);
  refresh();
  return r;
}
