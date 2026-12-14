import type { ReactNode } from "react";
import Link from "next/link";
import { formatCount } from "@/lib/format";
import { pageList } from "@/lib/paging";
import { Icon } from "./icons/Icon";

/** Thanh phân trang dưới bảng. `href` → link (trang có URL riêng); `onPage` → nút (danh sách phía client). */
export function Pager({ page, pages, total, unit, href, onPage }: {
  page: number; pages: number; total: number; unit: string;
  href?: (p: number) => string; onPage?: (p: number) => void;
}) {
  const item = "flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-[13px] font-semibold";
  const to = (p: number, label: ReactNode, aria: string, disabled = false) => {
    if (disabled) return <span className={`${item} text-muted/40`} aria-hidden="true">{label}</span>;
    const cls = `${item} text-ink-2 hover:bg-white/70 hover:text-ink`;
    return href
      ? <Link href={href(p)} scroll={false} className={cls} aria-label={aria}>{label}</Link>
      : <button type="button" onClick={() => onPage?.(p)} className={cls} aria-label={aria}>{label}</button>;
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
      <span className="text-xs text-muted">{formatCount(total)} {unit}</span>
      {pages > 1 && (
        <nav aria-label="Phân trang" className="flex items-center gap-0.5">
          {to(page - 1, <Icon name="chevron-right" size={14} className="rotate-180" />, "Trang trước", page === 1)}
          {pageList(page, pages).map((p, i) => p === null
            ? <span key={`gap${i}`} className="px-1 text-xs text-muted">…</span>
            : p === page
              ? <span key={p} aria-current="page" className={`${item} bg-primary text-white`}>{p}</span>
              : <span key={p}>{to(p, p, `Trang ${p}`)}</span>)}
          {to(page + 1, <Icon name="chevron-right" size={14} />, "Trang sau", page === pages)}
        </nav>
      )}
    </div>
  );
}
