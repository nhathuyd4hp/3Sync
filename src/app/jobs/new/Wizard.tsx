"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { checkDeleteGuard } from "@/sync/guard";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { ACTIVE, type RunData } from "@/lib/run-view";
import type { JobInput } from "@/server/jobs";
import { Icon } from "@/components/icons/Icon";
import { ProviderBadge, s3Url } from "@/components/ProviderBadge";
import { createJob, startPreview } from "./actions";

type Conn = { id: number; name: string; provider: string; region: string; endpoint: string | null };
type Form = {
  srcConn: string; srcBucket: string; srcPrefix: string; dstConn: string; dstBucket: string; dstPrefix: string;
  name: string; mode: "copy" | "mirror"; compare: JobInput["compare"]; transfers: string;
  include: string; exclude: string; threshold: string;
};

const STEPS = [["Nguồn", "Lấy dữ liệu từ đâu"], ["Đích", "Đồng bộ tới đâu"], ["Chế độ & bộ lọc", "Copy, mirror, bộ lọc"], ["Xem trước", "Dry run trước khi tạo"]];
const EST_SPEED = 46 * 1024 * 1024; // ước tính thô, như prototype
const input = "h-11 w-full rounded-lg border border-[#D0D5DD]/80 bg-white/70 px-3 text-ink placeholder:text-[#98A2B3] focus:outline-2 focus:outline-[#84ADFF]";
const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2";

/** Lỗi ở field nào thì quay về bước chứa field đó. */
const stepOf = (field: string) => (field.startsWith("src") ? 0 : field.startsWith("dst") ? 1 : 2);
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function Wizard({ connections }: { connections: Conn[] }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>({
    srcConn: String(connections[0]?.id ?? ""), srcBucket: "", srcPrefix: "",
    dstConn: String(connections[1]?.id ?? connections[0]?.id ?? ""), dstBucket: "", dstPrefix: "",
    name: "", mode: "copy", compare: "checksum", transfers: "8", include: "", exclude: "", threshold: "5",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ jobId: string; runId: number } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  if (!connections.length)
    return (
      <section className="flex flex-col items-start gap-3 glass p-6">
        <span className="text-base font-semibold">Chưa có connection nào</span>
        <p className="text-muted">Thêm ít nhất một connection S3 trước khi tạo job.</p>
        <Link href="/connections" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 font-semibold text-white hover:bg-primary-dark">
          <Icon name="plus" size={16} /> Thêm connection S3
        </Link>
      </section>
    );

  const toInput = (): JobInput => ({
    name: f.name.trim(), mode: f.mode, compare: f.compare,
    src: { connectionId: Number(f.srcConn), bucket: f.srcBucket, prefix: f.srcPrefix },
    dst: { connectionId: Number(f.dstConn), bucket: f.dstBucket, prefix: f.dstPrefix },
    transfers: Number(f.transfers), deleteThresholdPct: Number(f.threshold),
    include: lines(f.include), exclude: lines(f.exclude),
  });

  const next = () => {
    if (step < 2) return setStep(step + 1);
    start(async () => {
      const r = await startPreview(toInput());
      if (!r.ok) { setErrors({ [r.field]: r.message }); setStep(stepOf(r.field)); return; }
      setErrors({});
      setPreview({ jobId: r.jobId, runId: r.runId });
      setStep(3);
    });
  };
  const back = () => { setPreview(null); setStep(step - 1); };

  return (
    <div className="flex flex-wrap items-start gap-6">
      <ol className="flex flex-[1_1_220px] flex-col gap-1 glass-soft rounded-2xl border border-white/70 p-2">
        {STEPS.map(([title, desc], i) => (
          <li key={title} aria-current={i === step ? "step" : undefined}
            className={`flex items-center gap-3 rounded-[10px] p-2.5 ${i === step ? "bg-white/70 shadow-sm" : ""}`}>
            <span className={`flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-bold ${i === step ? "bg-primary text-white" : i < step ? "bg-[#D1E0FF] text-primary-dark" : "bg-line text-muted"}`}>
              {i < step ? "✓" : i + 1}
            </span>
            <span className="flex flex-col">
              <span className={`font-semibold ${i <= step ? "text-ink" : "text-muted"}`}>{title}</span>
              <span className="text-xs text-muted">{desc}</span>
            </span>
          </li>
        ))}
      </ol>

      <section className="flex min-w-0 flex-[999_1_480px] flex-col gap-5 glass p-5 sm:p-6">
        {step === 0 && <Endpoint side="src" f={f} set={set} errors={errors} connections={connections} />}
        {step === 1 && <Endpoint side="dst" f={f} set={set} errors={errors} connections={connections} />}
        {step === 2 && <Options f={f} set={set} errors={errors} />}
        {step === 3 && preview && <Preview key={preview.runId} preview={preview} f={f} connections={connections} back={back} />}

        {step < 3 && (
          <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-5">
            {step > 0 ? (
              <button type="button" onClick={back} className="h-11 rounded-lg border border-[#D0D5DD]/80 px-4 font-semibold text-ink-2 hover:bg-white">Quay lại</button>
            ) : (
              <Link href="/" className="inline-flex h-11 items-center rounded-lg border border-[#D0D5DD]/80 px-4 font-semibold text-ink-2 hover:bg-white">Huỷ</Link>
            )}
            <button type="button" onClick={next} disabled={pending}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-white hover:bg-primary-dark disabled:opacity-50">
              {step === 2 ? "Xem trước (dry run)" : "Tiếp tục"} <Icon name="arrow-right" size={16} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

type FieldProps = { f: Form; set: <K extends keyof Form>(k: K, v: Form[K]) => void; errors: Record<string, string> };

function Err({ msg, id }: { msg?: string; id: string }) {
  return msg ? <span id={id} role="alert" className="text-[13px] font-normal text-danger">{msg}</span> : null;
}

function Endpoint({ side, f, set, errors, connections }: FieldProps & { side: "src" | "dst"; connections: Conn[] }) {
  const k = (s: "Conn" | "Bucket" | "Prefix") => `${side}${s}` as const;
  const overlapErr = side === "dst" ? errors.dst : undefined;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{side === "src" ? "Nguồn" : "Đích"}</h2>
        <p className="text-muted">{side === "src" ? "Dữ liệu được đọc từ đây." : "Dữ liệu được ghi vào đây. Với Mirror, file ở đây không còn ở nguồn sẽ bị xoá."}</p>
      </div>
      {overlapErr && <p role="alert" className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-[13px] text-danger">{overlapErr}</p>}
      <label className={label}>
        <span className="flex flex-wrap items-center justify-between gap-2">
          Connection <Link href="/connections" className="font-semibold text-primary hover:text-primary-dark">+ Thêm connection S3</Link>
        </span>
        <select value={f[k("Conn")]} onChange={(e) => set(k("Conn"), e.target.value)} className={input} aria-describedby={`${side}ConnectionId-err`}>
          {connections.map((c) => (
            <option key={c.id} value={c.id}>{c.name} · {c.endpoint ?? c.region}</option>
          ))}
        </select>
        <Err id={`${side}ConnectionId-err`} msg={errors[`${side}ConnectionId`]} />
      </label>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={label}>
          Bucket
          <input value={f[k("Bucket")]} onChange={(e) => set(k("Bucket"), e.target.value)} className={`${input} font-mono`}
            placeholder="ten-bucket" autoComplete="off" spellCheck={false} aria-invalid={!!errors[`${side}Bucket`]} aria-describedby={`${side}Bucket-err`} />
          <Err id={`${side}Bucket-err`} msg={errors[`${side}Bucket`]} />
        </label>
        <label className={label}>
          Prefix (thư mục)
          <input value={f[k("Prefix")]} onChange={(e) => set(k("Prefix"), e.target.value)} className={`${input} font-mono`}
            placeholder="2026/" autoComplete="off" spellCheck={false} />
          <span className="text-xs font-normal text-muted">Để trống = toàn bộ bucket</span>
        </label>
      </div>
    </>
  );
}

function Radio<T extends string>({ name, value, current, onPick, title, desc }: { name: string; value: T; current: T; onPick: (v: T) => void; title: string; desc?: string }) {
  const on = value === current;
  return (
    <label className={`flex cursor-pointer gap-3 rounded-[10px] border p-3.5 ${on ? "border-2 border-primary bg-primary-soft/70" : "border-[#D0D5DD]/80 hover:bg-white"}`}>
      <input type="radio" name={name} value={value} checked={on} onChange={() => onPick(value)} className="mt-0.5 size-4 accent-primary" />
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{title}</span>
        {desc && <span className="text-[13px] text-muted">{desc}</span>}
      </span>
    </label>
  );
}

function Options({ f, set, errors }: FieldProps) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Chế độ và bộ lọc</h2>
        <p className="text-muted">Quy định cách so sánh và xử lý khác biệt giữa nguồn và đích.</p>
      </div>
      <label className={label}>
        Tên job
        <input value={f.name} onChange={(e) => set("name", e.target.value)} className={`${input} font-mono`} placeholder="invoices-backup"
          autoComplete="off" spellCheck={false} aria-invalid={!!errors.name} aria-describedby="name-err" />
        <span className="text-xs font-normal text-muted">Chữ thường, số và dấu “-”.</span>
        <Err id="name-err" msg={errors.name} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Chế độ sync</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Radio name="mode" value="copy" current={f.mode} onPick={(v) => set("mode", v)} title="Copy (một chiều)" desc="Chép file mới/đã đổi từ nguồn sang đích. Không bao giờ xoá ở đích." />
          <Radio name="mode" value="mirror" current={f.mode} onPick={(v) => set("mode", v)} title="Mirror" desc="Đích giống hệt nguồn: copy file thay đổi và xoá file ở đích không còn ở nguồn." />
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">So sánh file bằng</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Radio name="compare" value="checksum" current={f.compare} onPick={(v) => set("compare", v)} title="Size + ETag" desc="Mặc định, chính xác" />
          <Radio name="compare" value="modtime" current={f.compare} onPick={(v) => set("compare", v)} title="Size + thời gian sửa" />
          <Radio name="compare" value="size" current={f.compare} onPick={(v) => set("compare", v)} title="Chỉ size" desc="Nhanh nhất" />
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={label}>
          Số luồng song song
          <input type="number" min={1} max={64} value={f.transfers} onChange={(e) => set("transfers", e.target.value)} className={input} aria-describedby="transfers-err" />
          <Err id="transfers-err" msg={errors.transfers} />
        </label>
        {f.mode === "mirror" && (
          <label className={label}>
            Ngưỡng bảo vệ xoá (%)
            <input type="number" min={0} max={100} step="0.1" value={f.threshold} onChange={(e) => set("threshold", e.target.value)} className={input} aria-describedby="thr-err" />
            <span className="text-xs font-normal text-muted">Xoá nhiều hơn ngưỡng này → run dừng lại, chờ bạn duyệt.</span>
            <Err id="thr-err" msg={errors.deleteThresholdPct} />
          </label>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={label}>
          Include
          <textarea rows={3} value={f.include} onChange={(e) => set("include", e.target.value)} className={`${input} h-auto py-2 font-mono text-[13px]`} placeholder="**/*.pdf" spellCheck={false} />
          <span className="text-xs font-normal text-muted">Mỗi dòng một pattern. Để trống = mọi file.</span>
        </label>
        <label className={label}>
          Exclude
          <textarea rows={3} value={f.exclude} onChange={(e) => set("exclude", e.target.value)} className={`${input} h-auto py-2 font-mono text-[13px]`} placeholder="**/tmp/**" spellCheck={false} />
          <span className="text-xs font-normal text-muted">Mỗi dòng một pattern.</span>
        </label>
      </div>
    </>
  );
}

function Preview({ preview, f, connections, back }: { preview: { jobId: string; runId: number }; f: Form; connections: Conn[]; back: () => void }) {
  const [data, setData] = useState<RunData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const running = !data || ACTIVE.includes(data.run.status);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const res = await fetch(`/api/runs/${preview.runId}`, { cache: "no-store" });
      if (!stop && res.ok) setData(await res.json());
    };
    load();
    if (!running) return () => { stop = true; };
    const t = setInterval(load, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [preview.runId, running]);

  const conn = (id: string) => connections.find((c) => String(c.id) === id)!;
  const run = data?.run;
  const guard = run && run.status === "success"
    ? checkDeleteGuard({ mode: f.mode, plannedDelete: run.plannedDelete ?? 0, dstTotal: run.dstTotal ?? 0, thresholdPct: Number(f.threshold), approvedDelete: null })
    : null;
  const needApproval = guard && !guard.ok ? run!.plannedDelete! : undefined;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Xem trước (dry run)</h2>
        <p className="text-muted">Chưa có file nào bị thay đổi. Đây là những gì run đầu tiên sẽ làm.</p>
      </div>
      <div className="flex flex-col gap-1 rounded-[10px] bg-white/40 px-4 py-3 font-mono text-[13px]">
        <span className="flex items-center gap-2"><ProviderBadge provider={conn(f.srcConn).provider} /> {s3Url(f.srcBucket.trim(), f.srcPrefix.replace(/^\/+|\/+$/g, ""))}</span>
        <span className="flex items-center gap-2"><ProviderBadge provider={conn(f.dstConn).provider} /> {s3Url(f.dstBucket.trim(), f.dstPrefix.replace(/^\/+|\/+$/g, ""))}
          <span className="font-sans text-muted">· {f.mode === "mirror" ? "Mirror" : "Copy"}</span></span>
      </div>

      {running && (
        <p className="flex items-center gap-2 text-muted" role="status">
          <Icon name="clock" size={16} /> Đang kiểm tra… (bucket lớn có thể mất vài phút)
        </p>
      )}
      {run && run.status === "failed" && (
        <p role="alert" className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-[13px] text-danger">Dry run lỗi: {run.statusReason}. Quay lại để sửa nguồn/đích, hoặc kiểm tra connection.</p>
      )}
      {run && run.status === "cancelled" && (
        <p role="alert" className="rounded-lg bg-[#F2F4F7] px-3 py-2 text-[13px] text-ink-2">Dry run đã dừng: {run.statusReason}. Quay lại rồi bấm xem trước lần nữa.</p>
      )}

      {run && run.status === "success" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card label="COPY" value={formatCount(run.plannedCopy ?? 0)} sub={formatBytes(run.bytesTotal)} />
            <Card label="DELETE" value={formatCount(run.plannedDelete ?? 0)} sub={f.mode === "copy" ? "Copy không xoá" : undefined} danger={!!needApproval} />
            <Card label="SKIP" value={formatCount(run.plannedSkip ?? 0)} sub="đã giống nhau" />
            {run.bytesTotal > 0 && <Card label="ƯỚC TÍNH" value={`~${formatDuration((run.bytesTotal / EST_SPEED) * 1000 + 1000)}`} sub={`${f.transfers} luồng · ~46 MB/s`} />}
          </div>
          {needApproval !== undefined && guard && !guard.ok && (
            <p className="flex items-center gap-2 rounded-[10px] border border-[#FEC84B] bg-[#FFFAEB] px-4 py-3 text-[#93370D]">
              <Icon name="triangle-alert" size={18} /> Bảo vệ xoá: {guard.reason} — ngưỡng {f.threshold}%. Xem danh sách bên dưới trước khi cho phép.
            </p>
          )}
          {data!.files.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-ink-2">Mẫu thay đổi</span>
              <ul className="flex max-h-72 flex-col overflow-y-auto rounded-[10px] border border-line">
                {[...data!.files].sort((a, b) => (a.op === b.op ? 0 : a.op === "delete" ? -1 : 1)).map((x) => (
                  <li key={x.id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
                    <b className={`w-14 text-xs ${x.op === "delete" ? "text-danger" : "text-[#067647]"}`}>{x.op?.toUpperCase()}</b>
                    <span className="min-w-0 flex-1 break-all font-mono text-xs">{x.path}</span>
                    {x.size !== null && <span className="text-xs text-muted">{formatBytes(x.size)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}

      <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-5">
        <button type="button" onClick={back} className="h-11 rounded-lg border border-[#D0D5DD]/80 px-4 font-semibold text-ink-2 hover:bg-white">Quay lại</button>
        <button type="button" disabled={run?.status !== "success" || pending}
          onClick={() => start(async () => { const r = await createJob(preview.jobId, needApproval); if (r?.error) setError(r.error); })}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-5 font-semibold text-white disabled:opacity-50 ${needApproval !== undefined ? "bg-[#DC6803] hover:bg-[#B54708]" : "bg-primary hover:bg-primary-dark"}`}>
          {needApproval !== undefined ? `Tạo job và cho phép xoá ${formatCount(needApproval)} file` : "Tạo job và chạy lần đầu"}
        </button>
      </div>
    </>
  );
}

function Card({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-line p-3.5">
      <span className="text-xs font-semibold tracking-wide text-muted">{label}</span>
      <span className={`text-xl font-bold ${danger ? "text-danger" : ""}`}>{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}
