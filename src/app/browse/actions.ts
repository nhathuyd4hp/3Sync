"use server";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { deleteBuckets, deleteEntries } from "@/server/browse";

export async function deleteItems(connectionId: number, bucket: string, prefix: string, items: { name: string; isDir: boolean }[]) {
  const r = await deleteEntries(getDb(), connectionId, bucket, prefix, items);
  refresh();
  return r;
}

export async function removeBuckets(connectionId: number, buckets: string[]) {
  const r = await deleteBuckets(getDb(), connectionId, buckets);
  refresh();
  return r;
}
