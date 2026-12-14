"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { deleteJob, enqueueRun, RunActiveError } from "@/server/jobs";
import { getRun, requestCancel } from "@/server/runs";

export type ActionResult = { error?: string };

function guard(fn: () => void): ActionResult {
  try {
    fn();
  } catch (e) {
    if (e instanceof RunActiveError) return { error: e.message };
    throw e;
  }
  refresh();
  return {};
}

export async function runNow(jobId: string): Promise<ActionResult> {
  return guard(() => enqueueRun(getDb(), jobId, "manual"));
}

export async function dryRun(jobId: string): Promise<ActionResult> {
  return guard(() => enqueueRun(getDb(), jobId, "dry_run"));
}

export async function cancelRun(runId: number): Promise<ActionResult> {
  return guard(() => requestCancel(getDb(), runId));
}

/** Duyệt đúng số file xoá mà run bị chặn đã đếm, rồi chạy lại (run mới vẫn tự kiểm tra lại số này). */
export async function approveAndRun(jobId: string, runId: number): Promise<ActionResult> {
  const blocked = getRun(getDb(), runId)?.run;
  if (!blocked || blocked.jobId !== jobId || blocked.status !== "blocked" || blocked.plannedDelete === null)
    return { error: "Run này không còn chờ duyệt" };
  return guard(() => enqueueRun(getDb(), jobId, "manual", blocked.plannedDelete!));
}

export async function removeJob(jobId: string): Promise<ActionResult> {
  try {
    deleteJob(getDb(), jobId);
  } catch (e) {
    if (e instanceof RunActiveError) return { error: e.message };
    throw e;
  }
  redirect("/");
}
