"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { When } from "@/components/When";
import { ACTIVE, type RunData } from "@/lib/run-view";
import { FILES_PAGE } from "@/lib/paging";
import { Pager } from "@/components/Pager";
import { StatusChip } from "@/components/StatusChip";
import { Icon } from "@/components/icons/Icon";
import { approveAndRun } from "./actions";

type Op = "all" | "copy" | "delete" | "error";
const OPS: [Op, string][] = [["all", "Tất cả"], ["copy", "COPY"], ["delete", "DELETE"], ["error", "Lỗi"]];
const POLL_MS = 2000;

export function RunPanel({ initial, jobId, mode, thresholdPct, filesLimit }: {
  initial: RunData; jobId: string; mode: "copy" | "mirror"; thresholdPct: number; filesLimit: number;
}) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [op, setOp] = useState<Op>("all");
  const [page, setPage] = useState(1);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = data.run;
  const active = ACTIVE.includes(run.status);
  const wasActive = useRef(active);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const res = await fetch(`/api/runs/${initial.run.id}?op=${op}&page=${page}`, { cache: "no-store" });
      if (!stop && res.ok) setData(await res.json());
    };
    load();
    if (!active) return () => { stop = true; };
    const t = setInterval(load, POLL_MS);
    return () => { stop = true; clearInterval(t); };
  }, [initial.run.id, op, page, active]);

  // run vừa kết thúc: làm mới phần server (chip trạng thái, nút, lịch sử)
  useEffect(() => {
    if (wasActive.current && !active) router.refresh();
    wasActive.current = active;
  }, [active, router]);

  const isDry = run.trigger === "dry_run";
  const pct = run.bytesTotal > 0 ? Math.min(100, Math.floor((run.bytesDone / run.bytesTotal) * 100)) : run.status === "success" ? 100 : 0;
  const deletePct = run.plannedDelete !== null && run.dstTotal
    ? (run.plannedDelete / run.dstTotal) * 100 : run.plannedDelete ? 100 : 0;

  return (
    <>
      <section className="flex flex-col gap-5 glass p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            {isDry ? "Chạy thử" : "Run"} <span className="font-mono">#{run.id}</span>
            <span className="font-normal text-muted"> · bắt đầu <When value={run.startedAt ?? run.createdAt} /></span>
          </h2>
          <div className="flex items-center gap-3">
            {run.status === "running" && run.etaS !== null && <span className="text-[13px] text-muted">Còn khoảng {formatDuration(run.etaS * 1000)}</span>}
            <StatusChip status={run.status} />
          </div>
        </div>

        <Phases status={run.status} pct={pct} dry={isDry} />

        {run.statusReason && run.status !== "blocked" && (
          <p className={`rounded-lg px-3 py-2 text-[13px] ${run.status === "cancelled" ? "bg-[#F2F4F7] text-ink-2" : "bg-[#FEF3F2] text-danger"}`}>
            {run.statusReason}
          </p>
        )}

        {isDry && run.status === "success" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Sẽ copy" value={formatCount(run.plannedCopy ?? 0)} sub={run.bytesTotal ? formatBytes(run.bytesTotal) : undefined} />
            <Stat label="Sẽ xoá" value={formatCount(run.plannedDelete ?? 0)} danger={(run.plannedDelete ?? 0) > 0} />
            <Stat label="Giữ nguyên" value={formatCount(run.plannedSkip ?? 0)} />
          </div>
        ) : !isDry && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Copy" value={formatCount(run.copied)} sub={run.plannedCopy !== null ? `/ ${formatCount(run.plannedCopy)}` : undefined} />
            <Stat label={mode === "mirror" ? "Delete (mirror)" : "Delete"} value={formatCount(run.deleted)} sub={run.plannedDelete ? `/ ${formatCount(run.plannedDelete)}` : undefined} />
            <Stat label="Skip (không đổi)" value={run.plannedSkip !== null ? formatCount(run.plannedSkip) : "—"} />
            <Stat label="Đã chuyển" value={formatBytes(run.bytesDone)} sub={`/ ${formatBytes(run.bytesTotal)}`} />
            <Stat label="Tốc độ" value={run.status === "running" ? `${formatBytes(run.speedBps)}/s` : "—"} />
            <Stat label="Lỗi" value={formatCount(run.errors)} danger={run.errors > 0} />
          </div>
        )}

        {mode === "mirror" && !isDry && run.plannedDelete !== null && (
          run.status === "blocked" ? (
            <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#FEC84B] bg-[#FFFAEB] px-4 py-3 text-[#93370D]">
              <Icon name="triangle-alert" size={18} />
              <span className="flex-[1_1_280px]">
                Bảo vệ xoá đã chặn run này: {run.statusReason}, ngưỡng {thresholdPct}%. Kiểm tra file log bên dưới trước khi cho phép.
              </span>
              <button type="button" disabled={pending}
                onClick={() => start(async () => { const r = await approveAndRun(jobId, run.id); if (r.error) setError(r.error); })}
                className="btn btn-warn">
                Chạy và cho phép xoá {formatCount(run.plannedDelete)} file
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-[10px] border border-[#ABEFC6] bg-[#ECFDF3] px-4 py-3 text-[#067647]">
              <Icon name="circle-check" size={18} />
              <span>
                Bảo vệ xoá: {formatCount(run.plannedDelete)} file cần xoá ({deletePct.toFixed(1)}%)
                {run.approvedDelete !== null && deletePct > thresholdPct ? ` — đã được duyệt xoá ${formatCount(run.approvedDelete)} file.` : ` — dưới ngưỡng ${thresholdPct}%.`}
              </span>
            </div>
          )
        )}
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </section>

      <section className="flex flex-col overflow-hidden glass">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-base font-semibold">File log</h2>
          <div className="flex gap-0.5 rounded-[11px] bg-[rgb(16_24_40/0.05)] p-[3px]" role="group" aria-label="Lọc file log">
            {OPS.map(([o, label]) => (
              <button key={o} type="button" aria-pressed={o === op} onClick={() => { setOp(o); setPage(1); }}
                className={`h-7 rounded-lg px-3 text-[13px] font-semibold ${o === op ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <FileTable data={data} filesLimit={filesLimit} page={page} onPage={setPage} />
      </section>
    </>
  );
}

function Phases({ status, pct, dry }: { status: string; pct: number; dry: boolean }) {
  const step = status === "queued" || status === "checking" || status === "blocked" ? 0 : status === "running" ? 1 : 2;
  const failed = ["failed", "cancelled", "partial"].includes(status);
  const items = [
    ["Kiểm tra", status === "blocked" ? "chờ duyệt xoá" : "đếm và so sánh"],
    ["Chuyển dữ liệu", dry ? "bỏ qua (chạy thử)" : step >= 1 ? `${pct}%` : "copy / xoá"],
    ["Hoàn tất", step === 2 ? (failed ? "có lỗi / đã dừng" : "xong") : ""],
  ];
  return (
    <ol className="grid grid-cols-3 gap-2">
      {items.map(([title, sub], i) => {
        const done = i < step || (i === 2 && step === 2);
        const current = i === step && step < 2;
        const color = done ? (failed && i === 2 ? "bg-danger" : "bg-[#17B26A]") : current ? (status === "blocked" ? "bg-[#F79009]" : "bg-primary") : "bg-line";
        return (
          <li key={title} className="flex flex-col gap-1.5" aria-current={current ? "step" : undefined}>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div className={`h-full ${color} transition-[width]`} style={{ width: i === 1 && current && !dry ? `${pct}%` : done || current ? "100%" : "0%" }} />
            </div>
            <span className="text-[13px] font-semibold">{i + 1} · {title}</span>
            <span className="text-xs text-muted">{sub}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Stat({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-line px-3.5 py-3">
      <span className="text-xs text-muted">{label}</span>
      <span className={`text-lg font-bold ${danger ? "text-danger" : ""}`}>
        {value} {sub && <span className="text-[13px] font-medium text-muted">{sub}</span>}
      </span>
    </div>
  );
}

const RESULT = { ok: "OK", error: "Lỗi", planned: "Dự kiến" };

function FileTable({ data, filesLimit, page, onPage }: { data: RunData; filesLimit: number; page: number; onPage: (p: number) => void }) {
  const { run, files } = data;
  const th = "whitespace-nowrap bg-white/40 px-4 py-2.5 text-xs font-semibold text-muted";
  if (!files.length)
    return <p className="px-4 py-8 text-center text-muted">{ACTIVE.includes(run.status) ? "Chưa có file nào." : "Không có file nào trong mục này."}</p>;
  const truncated = run.copied + run.deleted > filesLimit;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="t min-w-[640px] table-fixed">
          <thead>
            <tr>
              <th scope="col" className={th}>Đường dẫn</th>
              <th scope="col" className={`${th} w-[92px]`}>Thao tác</th>
              <th scope="col" className={`${th} w-[104px]`}>Kích thước</th>
              <th scope="col" className={`${th} w-[96px]`}>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.id}>
                <td className="px-4 py-2"><div className="truncate font-mono text-xs" data-tip={f.path || undefined}>{f.path || "—"}</div></td>
                <td className="px-4 py-2 text-xs font-semibold">{f.op?.toUpperCase() ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{f.size !== null ? formatBytes(f.size) : "—"}</td>
                <td className={`px-4 py-2 text-xs ${f.result === "error" ? "text-danger" : ""}`}>
                  {f.result === "error"
                    ? <div className="truncate" data-tip={f.message || undefined} data-tip-end>{f.message || RESULT.error}</div>
                    : RESULT[f.result]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={Math.max(1, Math.ceil(data.filesTotal / FILES_PAGE))} total={data.filesTotal} unit="file" onPage={onPage} />
      {truncated && (
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Chỉ lưu {formatCount(filesLimit)} file đầu của run này.</p>
      )}
    </>
  );
}
