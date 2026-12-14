"use client";
import { useState, useTransition } from "react";
import type { ConnectionView } from "@/server/connections";
import { formatWhen } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { ProviderBadge } from "@/components/ProviderBadge";
import { ConnectionForm } from "./ConnectionForm";
import { checkConnection, removeConnection } from "./actions";

export type ConnJson = Omit<ConnectionView, "lastCheckAt"> & { lastCheckAt: string | null };

const PROVIDER_NAME: Record<string, string> = { AWS: "AWS", Minio: "MinIO", Cloudflare: "Cloudflare R2", Other: "S3-compatible" };

export function ConnectionsView({ connections }: { connections: ConnJson[] }) {
  const [editing, setEditing] = useState<ConnJson | "new" | null>(connections.length ? null : "new");

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-bold tracking-tight">Connections</h1>
          <p className="text-muted">Thông tin truy cập tới từng kho lưu trữ. Credential được mã hoá, không bao giờ hiển thị lại.</p>
        </div>
        <button type="button" onClick={() => setEditing("new")}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4.5 font-semibold text-white hover:bg-primary-dark">
          <Icon name="plus" size={16} /> Thêm connection
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section className="flex min-w-0 flex-[999_1_480px] flex-col overflow-hidden glass">
          <h2 className="border-b border-line px-4 py-3.5 text-base font-semibold">Đã kết nối · {connections.length}</h2>
          {connections.length === 0 ? (
            <p className="px-4 py-10 text-center text-muted">Chưa có connection nào. Thêm connection S3 đầu tiên ở bên cạnh.</p>
          ) : (
            <ul>
              {connections.map((c) => <Row key={c.id} c={c} onEdit={() => setEditing(c)} />)}
            </ul>
          )}
        </section>
        {editing && (
          <ConnectionForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
        )}
      </div>
    </>
  );
}

function Row({ c, onEdit }: { c: ConnJson; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const status = c.lastCheckOk === false ? ["Cần xem lại", "bg-[#FEF3F2] text-[#B42318]"] : c.lastCheckOk ? ["Hoạt động", "bg-[#ECFDF3] text-[#067647]"] : ["Chưa kiểm tra", "bg-[#F2F4F7] text-[#344054]"];
  const btn = "inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#D0D5DD]/80 bg-white/70 px-3 text-[13px] font-semibold text-ink-2 hover:bg-white disabled:opacity-50";

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-4 last:border-b-0">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <ProviderBadge provider={c.provider} />
          <span className="font-semibold">{c.name}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status[1]}`}>{status[0]}</span>
        </span>
        <span className="break-all text-[13px] text-muted">
          {PROVIDER_NAME[c.provider]} · {c.region}
          {c.endpoint && <> · <span className="font-mono">{c.endpoint}</span></>}
          {c.pathStyle && " · path-style"} · Access key <span className="font-mono">{c.keyHint}</span>
        </span>
        <span className="text-[13px] text-muted">
          Dùng bởi {c.jobCount} job{c.lastCheckAt && <> · kiểm tra lúc {formatWhen(c.lastCheckAt)}</>}
        </span>
        {c.lastCheckOk === false && c.lastCheckError && !msg && (
          <span title={c.lastCheckError} className="line-clamp-2 break-all text-[13px] text-danger">Lỗi lần kiểm tra cuối: {c.lastCheckError}</span>
        )}
        {msg && <span role="status" title={msg.text} className={`line-clamp-2 break-all text-[13px] ${msg.ok ? "text-[#067647]" : "text-danger"}`}>{msg.text}</span>}
      </div>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={pending}
          onClick={() => start(async () => { const r = await checkConnection(c.id); setMsg({ ok: r.ok, text: r.message }); })}>
          <Icon name="plug" size={15} /> {pending ? "Đang kiểm tra…" : "Kiểm tra"}
        </button>
        <button type="button" className={btn} onClick={onEdit}><Icon name="pencil" size={15} /> Sửa</button>
        <button type="button" className={btn} disabled={pending} aria-label={`Xoá connection ${c.name}`}
          onClick={() => {
            if (!confirm(`Xoá connection "${c.name}"?`)) return;
            start(async () => { const r = await removeConnection(c.id); if (r.error) setMsg({ ok: false, text: `Không xoá được: ${r.error}` }); });
          }}>
          <Icon name="trash" size={15} />
        </button>
      </div>
    </li>
  );
}
