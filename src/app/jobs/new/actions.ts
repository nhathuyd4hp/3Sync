"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { ValidationError } from "@/lib/errors";
import { listBuckets } from "@/server/connection-test";
import { createDraftJob, finalizeJob, RunActiveError, type JobInput } from "@/server/jobs";

export type PreviewResult = { ok: true; jobId: string; runId: number } | { ok: false; field: string; message: string };

/** Lưu job nháp và xếp hàng dry run cho bước Xem trước. */
export async function startPreview(input: JobInput): Promise<PreviewResult> {
  try {
    return { ok: true, ...createDraftJob(getDb(), input) };
  } catch (e) {
    if (e instanceof ValidationError) return { ok: false, field: e.field, message: e.message };
    throw e;
  }
}

export async function createJob(jobId: string, approveDelete: boolean): Promise<{ error: string }> {
  try {
    finalizeJob(getDb(), jobId, approveDelete === true);
  } catch (e) {
    if (e instanceof RunActiveError) return { error: "Chạy thử chưa xong, đợi một chút rồi thử lại" };
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  redirect(`/jobs/${jobId}`);
}

/** Bucket của một connection, để người dùng chọn thay vì gõ tay. */
export async function fetchBuckets(connectionId: number) {
  return listBuckets(getDb(), connectionId);
}
