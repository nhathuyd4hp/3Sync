import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { runnerStatus } from "@/server/runs";
import { LiveNavLinks, NavLinks } from "./NavLink";

async function RunnerBox() {
  await connection();
  const s = runnerStatus(getDb());
  return <RunnerCard running={s.running} queued={s.queued} />;
}

function RunnerCard({ running, queued }: { running: number | null; queued: number | null }) {
  const busy = !!running;
  const stat = (n: number | null, label: string) => (
    <div className="flex flex-col gap-0.5 rounded-lg bg-white/70 px-2.5 py-2 shadow-[inset_0_0_0_1px_rgb(16_24_40/0.06)]">
      <span className={`text-lg leading-none font-semibold tabular-nums ${n ? "text-ink" : "text-muted"}`}>{n ?? "–"}</span>
      <span className="text-[11px] text-muted">{label}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-white/70 bg-white/45 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-semibold text-ink">
          <span className="relative flex size-2">
            {busy && <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#17B26A] opacity-60" />}
            <span className={`relative inline-flex size-2 rounded-full ${busy ? "bg-[#17B26A]" : "bg-[#98A2B3]"}`} />
          </span>
          Runner
        </span>
        <span className={`text-[11px] font-medium ${busy ? "text-[#067647]" : "text-muted"}`}>{busy ? "Đang chạy" : "Rảnh"}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {stat(running, "đang chạy")}
        {stat(queued, "đang chờ")}
      </div>
      <span className="text-[11px] text-muted">Tối đa {Number(process.env.MAX_PARALLEL_RUNS ?? 2)} run song song</span>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="flex max-w-full flex-[1_1_220px] flex-wrap items-center gap-x-4 gap-y-2 glass-soft border-b border-white/70 px-3.5 sm:sticky sm:top-0 sm:h-screen py-3 sm:flex-col sm:flex-nowrap sm:items-stretch sm:gap-6 sm:border-r sm:border-b-0 sm:py-5">
      <div className="flex items-center gap-2.5 px-2">
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
          <rect width="28" height="28" rx="7" fill="#155EEF" />
          <path d="M8 11h10l-3-3M20 17H10l3 3" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-base font-bold">SyncHub</span>
      </div>
      <nav className="flex gap-0.5 sm:flex-col" aria-label="Điều hướng chính">
        <Suspense fallback={<NavLinks />}>
          <LiveNavLinks />
        </Suspense>
      </nav>
      <div className="mt-auto hidden sm:block">
        <Suspense fallback={<RunnerCard running={null} queued={null} />}>
          <RunnerBox />
        </Suspense>
      </div>
      <a href="https://thesvg.org" target="_blank" rel="noreferrer" className="hidden px-2 text-[11px] text-muted hover:text-ink sm:block">
        Icons: thesvg.org (CC BY 4.0)
      </a>
    </aside>
  );
}
