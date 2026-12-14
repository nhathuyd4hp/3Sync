"use client";
import { useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cancelRun, dryRun, removeJob, runNow, type ActionResult } from "./actions";

const btn = "inline-flex h-11 items-center gap-2 rounded-lg px-4 font-semibold disabled:opacity-50";
const secondary = `${btn} border border-[#D0D5DD]/80 bg-white/70 text-ink-2 hover:bg-white`;

export function JobActions({ jobId, jobName, activeRunId }: { jobId: string; jobName: string; activeRunId: number | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    setError(null);
    const r = await fn();
    if (r?.error) setError(r.error);
  });

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {activeRunId !== null ? (
          <Btn pending={pending} icon="circle-stop" label="Huỷ run" cls={`${btn} border border-[#FDA29B] bg-white/70 text-danger hover:bg-[#FEF3F2]`}
            onClick={() => run(() => cancelRun(activeRunId))} />
        ) : (
          <>
            <Btn pending={pending} icon="flask-conical" label="Dry run" cls={secondary} onClick={() => run(() => dryRun(jobId))} />
            <Btn pending={pending} icon="play" label="Chạy ngay" cls={`${btn} bg-primary text-white hover:bg-primary-dark`} onClick={() => run(() => runNow(jobId))} />
          </>
        )}
        <Btn pending={pending} icon="trash" label="Xoá job" cls={secondary} onClick={() => {
          if (confirm(`Xoá job "${jobName}" và toàn bộ lịch sử run? Dữ liệu trong bucket không bị đụng tới.`)) run(() => removeJob(jobId));
        }} />
      </div>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}

function Btn({ icon, label, onClick, cls, pending }: { icon: IconName; label: string; onClick: () => void; cls: string; pending: boolean }) {
  return (
    <button type="button" disabled={pending} onClick={onClick} className={cls}>
      <Icon name={icon} size={16} />{label}
    </button>
  );
}
