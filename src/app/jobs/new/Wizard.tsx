"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { checkDeleteGuard } from "@/sync/guard";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { ACTIVE, type RunData } from "@/lib/run-view";
import type { JobInput } from "@/server/jobs";
import { Icon } from "@/components/icons/Icon";
import { bucketsLabel, ProviderBadge, ProviderLogo, s3Url } from "@/components/ProviderBadge";
import { Select } from "@/components/Select";
import { NumberField } from "@/components/NumberField";
import { Combobox } from "@/components/Combobox";
import { BucketChecklist } from "@/components/BucketChecklist";
import { createJob, fetchBuckets, startPreview } from "./actions";

type Conn = { id: number; name: string; provider: string; region: string; endpoint: string | null };
type Form = {
  srcConn: string; srcBucket: string; srcBuckets: string[]; srcAll: boolean; srcPrefix: string; dstConn: string; dstBucket: string; dstPrefix: string;
  name: string; mode: "copy" | "mirror"; transfers: string;
  include: string; exclude: string; threshold: string;
};

const STEPS = [["Nguồn", "Lấy dữ liệu từ đâu"], ["Đích", "Đồng bộ tới đâu"], ["Chế độ & bộ lọc", "Copy, mirror, bộ lọc"], ["Xem trước", "Chạy thử trước khi tạo"]];
const EST_SPEED = 46 * 1024 * 1024; // ước tính thô, như prototype
const input = "field";
const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2";

/** Lỗi ở field nào thì quay về bước chứa field đó. */
const stepOf = (field: string) => (field.startsWith("src") ? 0 : field.startsWith("dst") ? 1 : 2);
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
/** Nhiều bucket (tick ≥ 2 hoặc "Tất cả"): mỗi bucket sang bucket cùng tên ở đích. */
const isMulti = (f: Form) => f.srcAll || f.srcBuckets.length > 1;
const trimSlash = (p: string) => p.replace(/^\/+|\/+$/g, "");

export function Wizard({ connections }: { connections: Conn[] }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>({
    srcConn: String(connections[0]?.id ?? ""), srcBucket: "", srcBuckets: [], srcAll: false, srcPrefix: "",
    dstConn: String(connections[1]?.id ?? connections[0]?.id ?? ""), dstBucket: "", dstPrefix: "",
    name: "", mode: "copy", transfers: "8", include: "", exclude: "", threshold: "5",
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
        <Link href="/connections" className="btn btn-primary">
          <Icon name="plus" size={16} /> Thêm connection S3
        </Link>
      </section>
    );

  const toInput = (): JobInput => ({
    name: f.name.trim(), mode: f.mode,
    src: { connectionId: Number(f.srcConn), bucket: f.srcBuckets.length === 1 ? f.srcBuckets[0] : f.srcBucket, prefix: f.srcPrefix },
    dst: { connectionId: Number(f.dstConn), bucket: f.dstBucket, prefix: f.dstPrefix },
    buckets: f.srcAll ? ["*"] : f.srcBuckets.length > 1 ? f.srcBuckets : undefined,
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
              <button type="button" onClick={back} className="btn btn-secondary">Quay lại</button>
            ) : (
              <Link href="/" className="btn btn-secondary">Huỷ</Link>
            )}
            <button type="button" onClick={next} disabled={pending}
              className="btn btn-primary">
              {step === 2 ? "Xem trước (chạy thử)" : "Tiếp tục"} <Icon name="arrow-right" size={16} />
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
  const connId = f[k("Conn")];
  const [buckets, setBuckets] = useState<{ conn: string; list?: string[]; error?: string } | null>(null);
  useEffect(() => {
    let stale = false;
    fetchBuckets(Number(connId)).then((r) => {
      if (!stale) setBuckets(r.ok ? { conn: connId, list: r.buckets } : { conn: connId, error: r.message });
    });
    return () => { stale = true; };
  }, [connId]);
  const loaded = buckets?.conn === connId ? buckets : null;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{side === "src" ? "Nguồn" : "Đích"}</h2>
        <p className="text-muted">{side === "src" ? "Dữ liệu được đọc từ đây." : "Dữ liệu được ghi vào đây. Với Mirror, file ở đây không còn ở nguồn sẽ bị xoá."}</p>
      </div>
      {overlapErr && <p role="alert" className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-[13px] text-danger">{overlapErr}</p>}
      <div className={label}>
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span id={`${side}Conn-label`}>Connection</span> <Link href="/connections" className="font-semibold text-primary hover:text-primary-dark">+ Thêm connection S3</Link>
        </span>
        <Select value={f[k("Conn")]} onChange={(v) => {
          set(k("Conn"), v);
          if (side === "src") { set("srcBuckets", []); set("srcAll", false); }
        }} labelledBy={`${side}Conn-label`}
          describedBy={`${side}ConnectionId-err`} invalid={!!errors[`${side}ConnectionId`]}
          options={connections.map((c) => ({
            value: String(c.id),
            label: <><ProviderLogo provider={c.provider} /><span className="font-semibold text-ink">{c.name}</span>
              <span className="truncate font-mono text-xs font-normal text-muted">{c.endpoint ?? c.region}</span></>,
          }))} />
        <Err id={`${side}ConnectionId-err`} msg={errors[`${side}ConnectionId`]} />
      </div>
      {side === "src" && loaded?.list && (
        <div className={label}>
          <span id="srcBucket-label" className="flex flex-wrap items-center justify-between gap-2">
            Bucket
            <span className="text-xs font-normal text-muted">
              {f.srcAll ? "Tất cả bucket" : f.srcBuckets.length ? `Đã chọn ${f.srcBuckets.length}` : "Chọn một hoặc nhiều bucket"}
            </span>
          </span>
          <BucketChecklist id="srcBucket" buckets={loaded.list} selected={f.srcBuckets} all={f.srcAll}
            onChange={(v) => set("srcBuckets", v)} onAll={(v) => set("srcAll", v)}
            invalid={!!errors.srcBucket} describedBy="srcBucket-err" />
          <Err id="srcBucket-err" msg={errors.srcBucket} />
        </div>
      )}
      {side === "dst" && isMulti(f) && (
        <p className="flex items-start gap-2 rounded-[10px] bg-white/50 px-3.5 py-3 text-[13px] text-ink-2">
          <Icon name="info" size={16} className="mt-px shrink-0 text-primary" />
          <span>
            Mỗi bucket nguồn được ghi vào <b>bucket cùng tên</b> ở đích; bucket chưa có sẽ được tạo với cấu hình mặc định.
            {connections.find((c) => String(c.id) === f.dstConn)?.provider === "AWS" && " Tên bucket trên AWS là duy nhất toàn cầu: tên đã có người dùng sẽ báo lỗi."}
          </span>
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!(side === "src" ? loaded?.list : isMulti(f)) && <div className={label}>
          <label htmlFor={`${side}Bucket`}>Bucket</label>
          <Combobox id={`${side}Bucket`} value={f[k("Bucket")]} onChange={(v) => set(k("Bucket"), v)}
            options={loaded?.list ?? []} placeholder={loaded ? "Chọn hoặc gõ tên bucket" : "Đang tải bucket…"}
            empty={loaded?.list ? (loaded.list.length ? "Không có bucket khớp — vẫn dùng tên đã gõ" : "Connection chưa có bucket nào") : undefined}
            invalid={!!errors[`${side}Bucket`]} describedBy={`${side}Bucket-err ${side}Bucket-hint`} />
          {loaded?.error && <span id={`${side}Bucket-hint`} className="text-xs font-normal text-[#B54708]">Không liệt kê được bucket ({loaded.error}) — gõ tên bucket.</span>}
          <Err id={`${side}Bucket-err`} msg={errors[`${side}Bucket`]} />
        </div>}
        <label className={label}>
          Prefix (thư mục)
          <input value={f[k("Prefix")]} onChange={(e) => set(k("Prefix"), e.target.value)} className={`${input} font-mono`}
            placeholder="2026/" autoComplete="off" spellCheck={false} />
          <span className="text-xs font-normal text-muted">{isMulti(f) ? "Áp dụng cho từng bucket. Để trống = toàn bộ bucket" : "Để trống = toàn bộ bucket"}</span>
        </label>
      </div>
    </>
  );
}

function Radio<T extends string>({ name, value, current, onPick, title, desc }: { name: string; value: T; current: T; onPick: (v: T) => void; title: string; desc?: string }) {
  const on = value === current;
  return (
    <label className={`flex cursor-pointer gap-3 rounded-[10px] border p-3.5 ${on ? "border-2 border-primary bg-primary-soft/70" : "border-[#D0D5DD]/80 hover:bg-white"}`}>
      <input type="radio" name={name} value={value} checked={on} onChange={() => onPick(value)} className="radio mt-0.5" />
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
        <input value={f.name} onChange={(e) => set("name", e.target.value)} className={input} placeholder="Backup hoá đơn"
          autoComplete="off" spellCheck={false} aria-invalid={!!errors.name} aria-describedby="name-err" />
        <Err id="name-err" msg={errors.name} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Chế độ sync</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Radio name="mode" value="copy" current={f.mode} onPick={(v) => set("mode", v)} title="Copy (một chiều)" desc="Chép file mới/đã đổi từ nguồn sang đích. Không bao giờ xoá ở đích." />
          <Radio name="mode" value="mirror" current={f.mode} onPick={(v) => set("mode", v)} title="Mirror" desc="Đích giống hệt nguồn: copy file thay đổi và xoá file ở đích không còn ở nguồn." />
        </div>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <Icon name="circle-check" size={14} /> File được so sánh bằng size + ETag (checksum): chậm hơn với bucket lớn nhưng chính xác.
        </span>
      </fieldset>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className={label}>
          <label htmlFor="transfers">Số luồng song song</label>
          <NumberField id="transfers" min={1} max={64} value={f.transfers} onChange={(v) => set("transfers", v)} describedBy="transfers-err" invalid={!!errors.transfers} />
          <Err id="transfers-err" msg={errors.transfers} />
        </div>
        {f.mode === "mirror" && (
          <div className={label}>
            <label htmlFor="threshold">Ngưỡng bảo vệ xoá (%)</label>
            <NumberField id="threshold" min={0} max={100} value={f.threshold} onChange={(v) => set("threshold", v)} suffix="%" describedBy="thr-err" invalid={!!errors.deleteThresholdPct} />
            <span className="text-xs font-normal text-muted">Xoá nhiều hơn ngưỡng này → run dừng lại, chờ bạn duyệt.</span>
            <Err id="thr-err" msg={errors.deleteThresholdPct} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={label}>
          Include
          <textarea rows={3} value={f.include} onChange={(e) => set("include", e.target.value)} className={`${input} font-mono`} placeholder="**/*.pdf" spellCheck={false} />
          <span className="text-xs font-normal text-muted">Mỗi dòng một pattern. Để trống = mọi file.</span>
        </label>
        <label className={label}>
          Exclude
          <textarea rows={3} value={f.exclude} onChange={(e) => set("exclude", e.target.value)} className={`${input} font-mono`} placeholder="**/tmp/**" spellCheck={false} />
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
  const srcName = isMulti(f) ? `[${bucketsLabel(f.srcAll ? ["*"] : f.srcBuckets)}]` : (f.srcBuckets[0] ?? f.srcBucket).trim();
  const run = data?.run;
  const guard = run && run.status === "success"
    ? checkDeleteGuard({ mode: f.mode, plannedDelete: run.plannedDelete ?? 0, dstTotal: run.dstTotal ?? 0, thresholdPct: Number(f.threshold), approvedDelete: null })
    : null;
  const needApproval = guard && !guard.ok ? run!.plannedDelete! : undefined;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Xem trước (chạy thử)</h2>
        <p className="text-muted">Chưa có file nào bị thay đổi. Đây là những gì run đầu tiên sẽ làm.</p>
      </div>
      <div className="flex flex-col gap-1 rounded-[10px] bg-white/40 px-4 py-3 font-mono text-[13px]">
        <span className="flex items-center gap-2"><ProviderBadge provider={conn(f.srcConn).provider} /> {s3Url(srcName, trimSlash(f.srcPrefix))}</span>
        <span className="flex items-center gap-2"><ProviderBadge provider={conn(f.dstConn).provider} /> {s3Url(isMulti(f) ? "[cùng tên]" : f.dstBucket.trim(), trimSlash(f.dstPrefix))}
          <span className="font-sans text-muted">· {f.mode === "mirror" ? "Mirror" : "Copy"}</span></span>
      </div>

      {running && (
        <p className="flex items-center gap-2 text-muted" role="status">
          <Icon name="clock" size={16} /> Đang kiểm tra… (bucket lớn có thể mất vài phút)
        </p>
      )}
      {run && run.status === "failed" && (
        <p role="alert" className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-[13px] text-danger">Chạy thử lỗi: {run.statusReason}. Quay lại để sửa nguồn/đích, hoặc kiểm tra connection.</p>
      )}
      {run && run.status === "cancelled" && (
        <p role="alert" className="rounded-lg bg-[#F2F4F7] px-3 py-2 text-[13px] text-ink-2">Chạy thử đã dừng: {run.statusReason}. Quay lại rồi bấm xem trước lần nữa.</p>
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
        <button type="button" onClick={back} className="btn btn-secondary">Quay lại</button>
        <button type="button" disabled={run?.status !== "success" || pending}
          onClick={() => start(async () => { const r = await createJob(preview.jobId, needApproval !== undefined); if (r?.error) setError(r.error); })}
          className={`btn ${needApproval !== undefined ? "btn-warn" : "btn-primary"}`}>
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
