"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { ConnectionView } from "@/server/connections";
import { formatWhen } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { ProviderLogo } from "@/components/ProviderBadge";
import { Chip } from "@/components/StatusChip";
import { useConfirm } from "@/components/ConfirmDialog";
import { ConnectionForm } from "./ConnectionForm";
import { checkConnection, removeConnection } from "./actions";

export type ConnJson = Omit<ConnectionView, "lastCheckAt"> & { lastCheckAt: string | null };

const PROVIDER_NAME: Record<string, string> = { AWS: "AWS", Minio: "MinIO", Cloudflare: "Cloudflare R2", Other: "S3-compatible" };
const th = "whitespace-nowrap bg-white/40 px-4 py-2.5 text-xs font-semibold text-muted";

export function ConnectionsView({ connections }: { connections: ConnJson[] }) {
  const [editing, setEditing] = useState<ConnJson | "new" | null>(connections.length ? null : "new");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-bold tracking-tight">Connections</h1>
          <p className="text-muted">Thông tin truy cập tới từng kho lưu trữ. Credential được mã hoá, không bao giờ hiển thị lại.</p>
        </div>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-primary">
          <Icon name="plus" size={16} /> Thêm connection
        </button>
      </div>

      {editing && (
        <ConnectionForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}

      <section className="flex flex-col overflow-hidden glass">
        <h2 className="border-b border-line px-4 py-3.5 text-base font-semibold">Đã kết nối · {connections.length}</h2>
        {connections.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted">Chưa có connection nào. Thêm connection S3 đầu tiên ở phía trên.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="t min-w-[940px]">
              <thead>
                <tr>
                  <th scope="col" className={`${th} w-[16%]`}>Tên</th>
                  <th scope="col" className={`${th} w-[23%]`}>Endpoint</th>
                  <th scope="col" className={`${th} w-[9%]`}>Access key</th>
                  <th scope="col" className={`${th} w-[13%]`}>Dùng bởi</th>
                  <th scope="col" className={`${th} w-[15%]`}>Trạng thái</th>
                  <th scope="col" className={`${th} w-[12%]`}>Kiểm tra lần cuối</th>
                  <th scope="col" className={`${th} w-[11%]`}><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {connections.map((c) => <Row key={c.id} c={c} onEdit={() => setEditing(c)} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function Row({ c, onEdit }: { c: ConnJson; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, dialog] = useConfirm();
  const note = msg ?? (c.lastCheckOk === false && c.lastCheckError ? { ok: false, text: c.lastCheckError } : null);

  return (
    <tr>
      <th scope="row" className="px-4 py-3.5 font-normal">
        <div className="flex min-w-0 items-center gap-2">
          <ProviderLogo provider={c.provider} />
          <span className="truncate font-semibold text-ink">{c.name}</span>
        </div>
      </th>
      <td className="px-4 py-3.5">
        <div className="flex flex-col gap-0.5">
          <span className="break-all font-mono text-xs">{c.endpoint ?? "s3.amazonaws.com"}</span>
          <span className="whitespace-nowrap text-xs text-muted">{PROVIDER_NAME[c.provider]} · {c.region}{c.pathStyle && " · path-style"}</span>
        </div>
      </td>
      <td className="px-4 py-3.5 font-mono text-xs">{c.keyHint}</td>
      <td className="px-4 py-3.5">
        {c.jobs.length === 0 ? <span className="text-muted">—</span> : (
          <div className="flex flex-col items-start gap-0.5">
            {c.jobs.slice(0, 3).map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}`} className="max-w-full truncate text-[13px] font-medium text-ink hover:text-primary">{j.name}</Link>
            ))}
            {c.jobs.length > 3 && <span className="text-xs text-muted">+{c.jobs.length - 3} job khác</span>}
          </div>
        )}
      </td>
      <td className="px-4 py-3.5">
        <div className="flex flex-col items-start gap-1" data-tip={note?.text || undefined}>
          {pending ? <Chip label="Đang kiểm tra" tone="blue" />
            : c.lastCheckOk === false ? <Chip label="Cần xem lại" tone="red" />
            : c.lastCheckOk ? <Chip label="Hoạt động" tone="green" />
            : <Chip label="Chưa kiểm tra" tone="gray" />}
          {note && <span role="status" className={`line-clamp-2 break-all text-xs ${note.ok ? "text-[#067647]" : "text-danger"}`}>{note.text}</span>}
        </div>
      </td>
      <td className="px-4 py-3.5 text-muted">{c.lastCheckAt ? formatWhen(c.lastCheckAt) : "—"}</td>
      <td className="px-4 py-3.5">
        <div className="flex justify-end gap-1.5">
          <button type="button" className="btn btn-secondary btn-icon" disabled={pending} data-tip="Kiểm tra kết nối" data-tip-end aria-label={`Kiểm tra ${c.name}`}
            onClick={() => start(async () => { const r = await checkConnection(c.id); setMsg({ ok: r.ok, text: r.message }); })}>
            <Icon name="plug" size={15} />
          </button>
          <button type="button" className="btn btn-secondary btn-icon" data-tip="Sửa" data-tip-end aria-label={`Sửa ${c.name}`} onClick={onEdit}>
            <Icon name="pencil" size={15} />
          </button>
          <button type="button" className="btn btn-danger btn-icon" disabled={pending} data-tip="Xoá" data-tip-end aria-label={`Xoá connection ${c.name}`}
            onClick={async () => {
              const ok = await confirm({
                title: `Xoá connection "${c.name}"?`,
                message: "Credential đã lưu sẽ bị xoá vĩnh viễn. Connection đang được job dùng thì không xoá được.",
                confirmLabel: "Xoá connection",
              });
              if (!ok) return;
              start(async () => { const r = await removeConnection(c.id); if (r.error) setMsg({ ok: false, text: `Không xoá được: ${r.error}` }); });
            }}>
            <Icon name="trash" size={15} />
          </button>
          {dialog}
        </div>
      </td>
    </tr>
  );
}
