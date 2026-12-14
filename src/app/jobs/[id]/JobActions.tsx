"use client";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cancelRun, dryRun, removeJob, runNow, type ActionResult } from "./actions";

const secondary = "btn btn-secondary";

export function JobActions({ jobId, jobName, activeRunId }: { jobId: string; jobName: string; activeRunId: number | null }) {
  const [pending, start] = useTransition();
  const [confirm, dialog] = useConfirm();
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
          <Btn pending={pending} icon="circle-stop" label="Huỷ run" cls="btn btn-danger"
            onClick={() => run(() => cancelRun(activeRunId))} />
        ) : (
          <>
            <Btn pending={pending} icon="flask-conical" label="Chạy thử" cls={secondary} onClick={() => run(() => dryRun(jobId))} />
            <Btn pending={pending} icon="play" label="Chạy ngay" cls="btn btn-primary" onClick={() => run(() => runNow(jobId))} />
          </>
        )}
        <Btn pending={pending} icon="trash" label="Xoá job" cls={secondary} onClick={async () => {
          const ok = await confirm({
            title: `Xoá job "${jobName}"?`,
            message: "Toàn bộ lịch sử run của job sẽ bị xoá. Dữ liệu trong bucket không bị đụng tới.",
            confirmLabel: "Xoá job",
          });
          if (ok) run(() => removeJob(jobId));
        }} />
        {dialog}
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
