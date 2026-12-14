import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { runnerStatus } from "@/server/runs";
import { NavLink } from "./NavLink";

async function RunnerBox() {
  await connection();
  const s = runnerStatus(getDb());
  return (
    <span className="text-xs text-muted">
      {s.running} run đang chạy · {s.queued} đang chờ
    </span>
  );
}

export function Sidebar() {
  return (
    <aside className="flex max-w-full flex-[1_1_220px] flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-3.5 py-3 sm:flex-col sm:flex-nowrap sm:items-stretch sm:gap-6 sm:border-r sm:border-b-0 sm:py-5">
      <div className="flex items-center gap-2.5 px-2">
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
          <rect width="28" height="28" rx="7" fill="#155EEF" />
          <path d="M8 11h10l-3-3M20 17H10l3 3" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-base font-bold">SyncHub</span>
      </div>
      <nav className="flex gap-0.5 sm:flex-col" aria-label="Điều hướng chính">
        <NavLink href="/" match="/" icon="refresh-cw">Sync jobs</NavLink>
        <NavLink href="/connections" match="/connections" icon="database">Connections</NavLink>
      </nav>
      <div className="mt-auto hidden flex-col gap-1 rounded-[10px] sm:flex border border-line bg-[#F9FAFB] p-3">
        <span className="text-xs font-semibold">Runner</span>
        <Suspense fallback={<span className="text-xs text-muted">…</span>}>
          <RunnerBox />
        </Suspense>
      </div>
      <a href="https://thesvg.org" target="_blank" rel="noreferrer" className="hidden px-2 text-[11px] text-muted hover:text-ink sm:block">
        Icons: thesvg.org (CC BY 4.0)
      </a>
    </aside>
  );
}
