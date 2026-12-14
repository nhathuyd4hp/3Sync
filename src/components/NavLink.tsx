"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons/Icon";

export function NavLink({ href, match, icon, children }: { href: string; match: string; icon: IconName; children: React.ReactNode }) {
  const path = usePathname();
  const active = match === "/" ? path === "/" || path.startsWith("/jobs") : path.startsWith(match);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 ${active ? "bg-primary-soft font-semibold text-primary-dark" : "text-ink-2 hover:bg-[#F2F4F7] hover:text-ink"}`}
    >
      <Icon name={icon} />
      {children}
    </Link>
  );
}
