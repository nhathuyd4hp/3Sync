"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Entry } from "@/server/browse";
import { formatBytes, formatCount } from "@/lib/format";
import { When } from "@/components/When";
import { paginate } from "@/lib/paging";
import { Pager } from "@/components/Pager";
import { Icon } from "@/components/icons/Icon";
import { ProviderLogo } from "@/components/ProviderBadge";
import { Select } from "@/components/Select";
import { useConfirm } from "@/components/ConfirmDialog";
import { deleteItems, removeBuckets } from "./actions";

type Conn = { id: number; name: string; provider: string; endpoint: string | null; region: string };
const th = "whitespace-nowrap bg-white/40 px-4 py-2.5 text-xs font-semibold text-muted";

export function Browser({ connections, connId, bucket, prefix, entries, truncated, error }: {
  connections: Conn[]; connId: number; bucket: string; prefix: string; entries: Entry[]; truncated: boolean; error: string | null;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirm, dialog] = useConfirm();

  const href = (b = "", p = "") => `/browse?${new URLSearchParams({ c: String(connId), ...(b && { b }), ...(p && { p }) })}`;
  const join = (name: string) => (prefix ? `${prefix}/${name}` : name);
  const matched = entries.filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()));
  const list = paginate(matched, page, 100);
  const shown = list.rows;
  const inBucket = !!bucket;
  const allOn = shown.length > 0 && shown.every((e) => sel.has(e.name));
  const toggle = (name: string) => setSel((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const segs = prefix ? prefix.split("/") : [];

  const remove = async () => {
    const items = entries.filter((e) => sel.has(e.name));
    const dirs = items.filter((e) => e.isDir).length;
    const ok = await confirm({
      title: inBucket ? `Xoá ${items.length} mục?` : `Xoá ${items.length} bucket?`,
      message: <>
        {items.slice(0, 5).map((e) => <span key={e.name} className="block truncate font-mono text-xs text-ink">{e.isDir ? `${e.name}/` : e.name}</span>)}
        {items.length > 5 && <span className="block text-xs">… và {items.length - 5} mục khác</span>}
        <span className="mt-2 block">
          {!inBucket ? "Bucket sẽ bị xoá hẳn cùng mọi file bên trong. " : dirs > 0 ? "Thư mục sẽ bị xoá cùng mọi file bên trong. " : ""}Không hoàn tác được.
        </span>
      </>,
      confirmLabel: "Xoá",
    });
    if (!ok) return;
    start(async () => {
      const r = inBucket
        ? await deleteItems(connId, bucket, prefix, items.map(({ name, isDir }) => ({ name, isDir })))
        : await removeBuckets(connId, items.map((e) => e.name));
      setMsg(r.ok ? null : r.message);
      setSel(new Set());
    });
  };

  return (
    <section className="flex flex-col overflow-hidden glass">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3.5">
        <div className="w-64 max-w-full">
          <Select value={String(connId)} onChange={(v) => router.push(`/browse?c=${v}`)} labelledBy="browse-conn"
            options={connections.map((c) => ({
              value: String(c.id),
              label: <><ProviderLogo provider={c.provider} /><span className="truncate font-semibold text-ink">{c.name}</span></>,
            }))} />
          <span id="browse-conn" className="sr-only">Connection</span>
        </div>
        <nav aria-label="Đường dẫn" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 font-mono text-[13px]">
          <Link href={href()} className="text-primary hover:text-primary-dark">bucket</Link>
          {inBucket && <>
            <Icon name="chevron-right" size={12} className="text-muted" />
            <Link href={href(bucket)} className={segs.length ? "text-primary hover:text-primary-dark" : "font-semibold text-ink"}>{bucket}</Link>
          </>}
          {segs.map((s, i) => (
            <span key={i} className="flex items-center gap-1">
              <Icon name="chevron-right" size={12} className="text-muted" />
              {i === segs.length - 1 ? <span className="font-semibold text-ink">{s}</span>
                : <Link href={href(bucket, segs.slice(0, i + 1).join("/"))} className="text-primary hover:text-primary-dark">{s}</Link>}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <label className="relative">
            <span className="sr-only">Lọc</span>
            <Icon name="search" size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Lọc…" className="field w-44 pl-8" autoComplete="off" spellCheck={false} />
          </label>
          <button type="button" className="btn btn-secondary btn-icon" data-tip="Tải lại" data-tip-end aria-label="Tải lại"
            disabled={pending} onClick={() => start(() => router.refresh())}>
            <Icon name="refresh-cw" size={15} />
          </button>
          <button type="button" className="btn btn-danger" disabled={!sel.size || pending} onClick={remove}>
            <Icon name="trash" size={15} /> Xoá{sel.size ? ` (${sel.size})` : ""}
          </button>
        </div>
      </div>

      {(error || msg) && <p role="alert" className="border-b border-line bg-[#FEF3F2] px-4 py-2.5 text-[13px] text-danger">{error ?? msg}</p>}

      <div className="overflow-x-auto">
        <table className="t min-w-[640px]">
          <thead>
            <tr>
              <th scope="col" className={`${th} w-10`}>
                <input type="checkbox" className="check" aria-label="Chọn tất cả" checked={allOn}
                  onChange={() => setSel(allOn ? new Set() : new Set(shown.map((e) => e.name)))} />
              </th>
              <th scope="col" className={th}>Tên</th>
              <th scope="col" className={`${th} w-[14%]`}>Kích thước</th>
              <th scope="col" className={`${th} w-[18%]`}>Sửa đổi</th>
              <th scope="col" className={`${th} w-14`}><span className="sr-only">Tải</span></th>
            </tr>
          </thead>
          <tbody>
            {inBucket && prefix && (
              <tr>
                <td className="px-4 py-2.5" />
                <td className="px-4 py-2.5" colSpan={4}>
                  <Link href={href(bucket, segs.slice(0, -1).join("/"))} className="font-mono text-[13px] text-muted hover:text-ink">../</Link>
                </td>
              </tr>
            )}
            {shown.map((e) => (
              <tr key={e.name} className={sel.has(e.name) ? "bg-primary-soft/50" : undefined}>
                <td className="px-4 py-2.5">
                  <input type="checkbox" className="check" aria-label={`Chọn ${e.name}`} checked={sel.has(e.name)} onChange={() => toggle(e.name)} />
                </td>
                <th scope="row" className="px-4 py-2.5 font-normal">
                  {e.isDir ? (
                    <Link href={inBucket ? href(bucket, join(e.name)) : href(e.name)} className="flex min-w-0 items-center gap-2.5 font-mono text-[13px] font-medium text-ink hover:text-primary">
                      <Icon name={inBucket ? "folder" : "database"} size={16} className="shrink-0 text-primary" />
                      <span className="truncate">{e.name}{inBucket ? "/" : ""}</span>
                    </Link>
                  ) : (
                    <span className="flex min-w-0 items-center gap-2.5 font-mono text-[13px] text-ink">
                      <Icon name="file" size={16} className="shrink-0 text-muted" />
                      <span className="break-all">{e.name}</span>
                    </span>
                  )}
                </th>
                <td className="px-4 py-2.5 text-muted">{e.isDir ? "—" : formatBytes(e.size)}</td>
                <td className="px-4 py-2.5 text-muted"><When value={e.modTime} /></td>
                <td className="px-4 py-2.5 text-right">
                  {!e.isDir && (
                    <a href={`/api/browse/download?${new URLSearchParams({ c: String(connId), b: bucket, k: join(e.name) })}`} download
                      className="btn btn-secondary btn-icon" data-tip="Tải về" data-tip-end aria-label={`Tải ${e.name}`}>
                      <Icon name="download" size={15} />
                    </a>
                  )}
                </td>
              </tr>
            ))}
            {!error && shown.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">
                {entries.length ? "Không có mục nào khớp" : inBucket ? "Thư mục trống" : "Connection chưa có bucket nào"}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} unit={q.trim() ? `/ ${formatCount(entries.length)} mục khớp` : "mục"} onPage={setPage} />
      {truncated && <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Chỉ tải 5.000 mục đầu của thư mục này — vào thư mục con để xem tiếp.</p>}
      {dialog}
    </section>
  );
}
