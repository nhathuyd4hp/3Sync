"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons/Icon";

const LINKS: { href: string; icon: IconName; label: string; active: (p: string) => boolean }[] = [
  // theo thứ tự dùng: thêm connection → xem dữ liệu → tạo job sync
  { href: "/connections", icon: "database", label: "Connections", active: (p) => p.startsWith("/connections") },
  { href: "/browse", icon: "folder", label: "Duyệt S3", active: (p) => p.startsWith("/browse") },
  { href: "/", icon: "refresh-cw", label: "Sync jobs", active: (p) => p === "/" || p.startsWith("/jobs") },
];

/** Danh sách link; `path` rỗng = chưa biết trang hiện tại (bản tĩnh lúc prerender). */
export function NavLinks({ path = "" }: { path?: string }) {
  return LINKS.map((l) => {
    const active = !!path && l.active(path);
    return (
      <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
        className={`flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] ${active ? "bg-primary-soft font-semibold text-primary-dark" : "text-ink-2 hover:bg-[#F2F4F7] hover:text-ink"}`}>
        <Icon name={l.icon} />
        {l.label}
      </Link>
    );
  });
}

export function LiveNavLinks() {
  return <NavLinks path={usePathname()} />;
}
