"use client";
import { useState } from "react";
import { Icon } from "./icons/Icon";

/** Chọn nhiều bucket: ô lọc, "Tất cả bucket" (gồm bucket tạo sau này) và danh sách checkbox. */
export function BucketChecklist({ id, buckets, selected, all, onChange, onAll, invalid, describedBy }: {
  id: string; buckets: string[]; selected: string[]; all: boolean;
  onChange: (v: string[]) => void; onAll: (v: boolean) => void; invalid?: boolean; describedBy?: string;
}) {
  const [q, setQ] = useState("");
  const shown = buckets.filter((b) => b.toLowerCase().includes(q.trim().toLowerCase()));
  const on = new Set(selected);
  const toggle = (b: string) => onChange(on.has(b) ? selected.filter((x) => x !== b) : [...selected, b]);
  const allShown = shown.length > 0 && shown.every((b) => on.has(b));
  const pickShown = () => onChange(allShown ? selected.filter((b) => !shown.includes(b)) : [...new Set([...selected, ...shown])]);

  return (
    <div id={id} role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}
      className={`flex flex-col overflow-hidden rounded-[10px] border bg-white/60 ${invalid ? "border-danger" : "border-[#D0D5DD]/80"}`}>
      <label className="flex cursor-pointer items-start gap-3 border-b border-line px-3 py-2.5">
        <input type="checkbox" checked={all} onChange={(e) => onAll(e.target.checked)} className="check mt-0.5" />
        <span className="flex flex-col gap-0.5">
          <span className="font-semibold text-ink">Tất cả bucket</span>
          <span className="text-xs font-normal text-muted">Sync toàn bộ connection, kể cả bucket tạo sau này.</span>
        </span>
      </label>
      {!all && (
        <>
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Icon name="search" size={14} className="shrink-0 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc bucket…" aria-label="Lọc bucket"
              autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent py-1 font-mono text-[13px] font-normal outline-none" />
            {shown.length > 0 && (
              <button type="button" onClick={pickShown} className="shrink-0 text-xs font-semibold text-primary hover:text-primary-dark">
                {allShown ? "Bỏ chọn" : q.trim() ? "Chọn các bucket khớp" : "Chọn hết"}
              </button>
            )}
          </div>
          <ul className="flex max-h-64 flex-col overflow-y-auto p-1">
            {shown.length === 0 && <li className="px-2.5 py-2 text-[13px] font-normal text-muted">{buckets.length ? "Không có bucket khớp" : "Connection chưa có bucket nào"}</li>}
            {shown.map((b) => (
              <li key={b}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 font-mono text-[13px] font-normal text-ink hover:bg-primary-soft/60">
                  <input type="checkbox" checked={on.has(b)} onChange={() => toggle(b)} className="check" />
                  <Icon name="database" size={14} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{b}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
