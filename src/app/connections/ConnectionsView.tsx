"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { ConnectionView } from "@/server/connections";
import { When } from "@/components/When";
import { Icon } from "@/components/icons/Icon";
import { ProviderLogo } from "@/components/ProviderBadge";
import { Chip } from "@/components/StatusChip";
import { useConfirm } from "@/components/ConfirmDialog";
import { ConnectionForm } from "./ConnectionForm";
import { checkConnection, removeConnection } from "./actions";

export type ConnJson = Omit<ConnectionView, "lastCheckAt"> & { lastCheckAt: string | null; jobNames: string[] };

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
            <table className="t min-w-[1000px] table-fixed">
              <thead>
                <tr>
                  <th scope="col" className={`${th} w-[15%]`}>Tên</th>
                  <th scope="col" className={`${th} w-[9%]`}>Provider</th>
                  <th scope="col" className={`${th}`}>Endpoint</th>
                  <th scope="col" className={`${th} w-[9%]`}>Region</th>
                  <th scope="col" className={`${th} w-[8%]`}>Path-style</th>
                  <th scope="col" className={`${th} w-[12%]`}>Trạng thái</th>
                  <th scope="col" className={`${th} w-[11%]`}>Kiểm tra lần cuối</th>
                  <th scope="col" className={`${th} w-[196px]`}><span className="sr-only">Thao tác</span></th>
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

const SHOWN_JOBS = 5;

function DeleteWarning({ jobNames }: { jobNames: string[] }) {
  if (!jobNames.length) return <>Credential đã lưu sẽ bị xoá vĩnh viễn.</>;
  return (
    <div className="flex flex-col gap-2">
      <p>Credential đã lưu sẽ bị xoá vĩnh viễn.</p>
      <p className="font-semibold text-danger">
        {jobNames.length} job đang dùng connection này sẽ bị xoá theo, cùng toàn bộ lịch sử chạy của chúng. Dữ liệu trên kho S3 không bị ảnh hưởng.
      </p>
      <ul className="list-disc pl-5">
        {jobNames.slice(0, SHOWN_JOBS).map((n) => <li key={n} className="break-all">{n}</li>)}
        {jobNames.length > SHOWN_JOBS && <li>và {jobNames.length - SHOWN_JOBS} job khác</li>}
      </ul>
      <p>Không xoá được nếu có job đang chạy.</p>
    </div>
  );
}

function Row({ c, onEdit }: { c: ConnJson; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [confirm, dialog] = useConfirm();
  // chỉ hiện chữ khi có lỗi; OK thì báo bằng màu của cả dòng
  const note = msg ?? (c.lastCheckOk === false ? c.lastCheckError : null);

  return (
    <tr className={flash ? "flash-ok" : undefined}>
      <th scope="row" className="px-4 py-3.5 font-normal">
        <div className="flex min-w-0 items-center gap-2">
          <ProviderLogo provider={c.provider} />
          <span className="truncate font-semibold text-ink">{c.name}</span>
        </div>
      </th>
      <td className="px-4 py-3.5 whitespace-nowrap">{PROVIDER_NAME[c.provider]}</td>
      <td className="px-4 py-3.5">
        <div className="truncate font-mono text-xs" data-tip={c.endpoint ?? "s3.amazonaws.com"}>{c.endpoint ?? "s3.amazonaws.com"}</div>
      </td>
      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs">{c.region}</td>
      <td className="px-4 py-3.5">{c.pathStyle ? <Icon name="circle-check" size={16} className="text-[#067647]" label="Có" /> : <span className="text-muted">—</span>}</td>
      <td className="px-4 py-3.5">
        <div className="flex flex-col items-start gap-1" data-tip={note || undefined}>
          {pending ? <Chip label="Đang kiểm tra" tone="blue" />
            : c.lastCheckOk === false ? <Chip label="Cần xem lại" tone="red" />
            : c.lastCheckOk ? <Chip label="Hoạt động" tone="green" />
            : <Chip label="Chưa kiểm tra" tone="gray" />}
          {note && <span role="status" className="line-clamp-2 break-all text-xs text-danger">{note}</span>}
        </div>
      </td>
      <td className="px-4 py-3.5 whitespace-nowrap text-muted"><When value={c.lastCheckAt} /></td>
      <td className="px-4 py-3.5">
        <div className="flex justify-end gap-1.5">
          <Link href={`/browse?c=${c.id}`} className="btn btn-secondary btn-icon" data-tip="Duyệt file" data-tip-end aria-label={`Duyệt ${c.name}`}>
            <Icon name="folder" size={15} />
          </Link>
          <button type="button" className="btn btn-secondary btn-icon" disabled={pending} data-tip="Kiểm tra kết nối" data-tip-end aria-label={`Kiểm tra ${c.name}`}
            onClick={() => start(async () => {
              const r = await checkConnection(c.id);
              setMsg(r.ok ? null : r.message);
              if (r.ok) { setFlash(true); setTimeout(() => setFlash(false), 1500); }
            })}>
            <Icon name="plug" size={15} />
          </button>
          <button type="button" className="btn btn-secondary btn-icon" data-tip="Sửa" data-tip-end aria-label={`Sửa ${c.name}`} onClick={onEdit}>
            <Icon name="pencil" size={15} />
          </button>
          <button type="button" className="btn btn-danger btn-icon" disabled={pending} data-tip="Xoá" data-tip-end aria-label={`Xoá connection ${c.name}`}
            onClick={async () => {
              const ok = await confirm({
                title: `Xoá connection "${c.name}"?`,
                message: <DeleteWarning jobNames={c.jobNames} />,
                confirmLabel: c.jobNames.length ? `Xoá connection và ${c.jobNames.length} job` : "Xoá connection",
              });
              if (!ok) return;
              start(async () => { const r = await removeConnection(c.id); if (r.error) setMsg(`Không xoá được: ${r.error}`); });
            }}>
            <Icon name="trash" size={15} />
          </button>
          {dialog}
        </div>
      </td>
    </tr>
  );
}
