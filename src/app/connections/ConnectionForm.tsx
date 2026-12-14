"use client";
import { useState, useTransition } from "react";
import type { ConnJson } from "./ConnectionsView";
import { checkConnection, saveConnection } from "./actions";

const input = "field";
const label = "flex flex-col gap-1.5 text-sm font-medium text-ink-2";
const PROVIDERS = [
  ["AWS", "AWS S3"],
  ["Minio", "MinIO"],
  ["Cloudflare", "Cloudflare R2"],
  ["Other", "S3-compatible khác"],
] as const;

export function ConnectionForm({ initial, onClose }: { initial: ConnJson | null; onClose: () => void }) {
  const [provider, setProvider] = useState(initial?.provider ?? "AWS");
  const [pathStyle, setPathStyle] = useState(initial?.pathStyle ?? false);
  const [err, setErr] = useState<{ field: string; message: string } | null>(null);
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  function submit(form: FormData, thenCheck: boolean) {
    setErr(null);
    setCheck(null);
    start(async () => {
      const r = await saveConnection(initial?.id ?? null, form);
      if (!r.ok) return setErr(r);
      if (thenCheck) setCheck(await checkConnection(r.id));
      else onClose();
    });
  }

  const fieldErr = (f: string) => err?.field === f && <span id={`${f}-err`} className="text-[13px] font-normal text-danger">{err.message}</span>;

  return (
    <form noValidate action={(fd) => submit(fd, false)}
      className="glass flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">{initial ? `Sửa ${initial.name}` : "Thêm connection S3"}</h2>
        <button type="button" onClick={onClose} className="btn btn-ghost">Đóng</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
      <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Nhà cung cấp</legend>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {PROVIDERS.map(([v, text]) => (
            <label key={v} className={`flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-[10px] px-3 text-[13px] ${provider === v ? "bg-primary-soft/80 font-semibold text-primary-dark shadow-[inset_0_0_0_1.5px_var(--color-primary)]" : "bg-white/60 shadow-[inset_0_0_0_1px_rgb(16_24_40/0.1)] hover:bg-white"}`}>
              <input type="radio" name="provider" value={v} checked={provider === v} className="radio"
                onChange={() => { setProvider(v); if (v === "Minio") setPathStyle(true); }} />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>Tên
        <input name="name" defaultValue={initial?.name} required className={`${input} font-mono`} placeholder="aws-backup" aria-describedby="name-err" />
        {fieldErr("name")}
      </label>
      <label className={label}>Region
        <input name="region" defaultValue={initial?.region ?? (provider === "Cloudflare" ? "auto" : "us-east-1")} required className={`${input} font-mono`} aria-describedby="region-err" />
        {fieldErr("region")}
      </label>
      {provider !== "AWS" && (
        <>
          <label className={label}>Endpoint
            <input name="endpoint" type="url" defaultValue={initial?.endpoint ?? ""} required className={`${input} font-mono`}
              placeholder={provider === "Cloudflare" ? "https://<account>.r2.cloudflarestorage.com" : "http://10.0.0.21:9000"} aria-describedby="endpoint-err" />
            {fieldErr("endpoint")}
          </label>
          <label className="flex items-center gap-2 self-end text-sm text-ink-2 sm:h-9">
            <input type="checkbox" name="pathStyle" checked={pathStyle} onChange={(e) => setPathStyle(e.target.checked)} className="check" />
            Path-style URL
          </label>
        </>
      )}
      <label className={label}>Access key ID
        <input name="accessKeyId" required autoComplete="off" spellCheck={false} className={`${input} font-mono`}
          placeholder={initial ? `Hiện tại kết thúc bằng ${initial.keyHint}` : ""} aria-describedby="accessKeyId-err" />
        {fieldErr("accessKeyId")}
      </label>
      <label className={label}>Secret access key
        <input name="secretAccessKey" type="password" required={!initial} autoComplete="new-password" className={`${input} font-mono`}
          placeholder={initial ? "Để trống = giữ nguyên" : ""} aria-describedby="secretAccessKey-err" />
        {fieldErr("secretAccessKey")}
      </label>
      </div>
      {err && !["name", "region", "endpoint", "accessKeyId", "secretAccessKey"].includes(err.field) && (
        <p role="alert" className="text-[13px] text-danger">{err.message}</p>
      )}
      {check && <p role="status" className={`break-all text-[13px] ${check.ok ? "text-[#067647]" : "text-danger"}`}>{check.message}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={pending}
          onClick={(e) => { submit(new FormData(e.currentTarget.form!), true); }}
          className="btn btn-secondary">
          {pending ? "Đang xử lý…" : "Kiểm tra kết nối"}
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary">Lưu</button>
      </div>
    </form>
  );
}
