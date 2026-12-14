import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { jobCounts, listJobs, type JobRow } from "@/server/jobs";
import { dashboardStats } from "@/server/runs";
import { formatBytes, formatCount, formatWhen } from "@/lib/format";
import { StatusChip } from "@/components/StatusChip";
import { ProviderBadge, s3Url } from "@/components/ProviderBadge";
import { Icon } from "@/components/icons/Icon";

type Tab = "all" | "running" | "failed";
const TABS: [Tab, string][] = [["all", "Tất cả"], ["running", "Đang chạy"], ["failed", "Lỗi"]];

export default function JobsPage(props: PageProps<"/">) {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-bold tracking-tight">Sync jobs</h1>
          <p className="text-muted">Đồng bộ dữ liệu giữa các kho lưu trữ. Hiện hỗ trợ Amazon S3 và S3-compatible (MinIO, R2).</p>
        </div>
        <Link href="/jobs/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4.5 font-semibold text-white hover:bg-primary-dark">
          <Icon name="plus" size={16} /> Tạo sync job
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <JobsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function JobsContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const tab: Tab = sp.tab === "running" || sp.tab === "failed" ? sp.tab : "all";
  const q = typeof sp.q === "string" ? sp.q : "";
  const db = getDb();
  const now = new Date();
  const stats = dashboardStats(db, now);
  const counts = jobCounts(db);
  const rows = listJobs(db, tab, q);
  const href = (t: Tab) => `/?${new URLSearchParams({ ...(t !== "all" && { tab: t }), ...(q && { q }) })}`;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Số job" value={formatCount(stats.jobs)} />
        <Kpi label="File đã sync (30 ngày)" value={formatCount(stats.files30d)} />
        <Kpi label="Dữ liệu đã chuyển (30 ngày)" value={formatBytes(stats.bytes30d)} />
        <Kpi label="Run lỗi (30 ngày)" value={formatCount(stats.failed30d)} danger={stats.failed30d > 0} />
      </div>

      <section className="flex flex-col rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <nav className="flex gap-1 rounded-lg bg-[#F2F4F7] p-[3px]" aria-label="Lọc job">
            {TABS.map(([t, label]) => (
              <Link key={t} href={href(t)} aria-current={t === tab ? "page" : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 text-[13px] font-semibold ${t === tab ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                {label} · {counts[t]}
              </Link>
            ))}
          </nav>
          <form action="/" className="flex h-10 min-w-0 flex-[0_1_300px] items-center gap-2 rounded-lg border border-line-strong px-3 text-muted">
            {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
            <Icon name="search" size={16} />
            <label htmlFor="q" className="sr-only">Tìm job</label>
            <input id="q" name="q" type="search" defaultValue={q} placeholder="Tìm theo tên job, bucket…"
              className="min-w-0 flex-1 bg-transparent text-ink outline-none" />
          </form>
        </div>
        {rows.length === 0 ? <Empty filtered={tab !== "all" || !!q} /> : <JobsTable rows={rows} now={now} />}
      </section>
    </>
  );
}

function Kpi({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-white p-4.5">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`text-[26px] font-bold ${danger ? "text-danger" : ""}`}>{value}</span>
    </div>
  );
}

function Empty({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      <span className="text-base font-semibold">{filtered ? "Không có job nào khớp" : "Chưa có job nào"}</span>
      {!filtered && (
        <Link href="/jobs/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 font-semibold text-white hover:bg-primary-dark">
          <Icon name="plus" size={16} /> Tạo sync job
        </Link>
      )}
    </div>
  );
}

function lastRunNote(r: JobRow): { text: string; danger?: boolean } | null {
  const l = r.lastRun;
  if (!l) return null;
  if (r.status === "running" && l.bytesTotal > 0) return { text: `đang chạy · ${Math.floor((l.bytesDone / l.bytesTotal) * 100)}%` };
  if (l.status === "blocked") return { text: `chờ duyệt xoá ${formatCount(l.plannedDelete ?? 0)} file`, danger: true };
  if (l.errors > 0) return { text: `${formatCount(l.errors)} lỗi${l.statusReason ? " · " + l.statusReason : ""}`, danger: true };
  if (l.status === "success") return { text: `${formatCount(l.copied)} copy · ${formatCount(l.deleted)} xoá` };
  return l.statusReason ? { text: l.statusReason, danger: l.status === "failed" } : null;
}

function JobsTable({ rows, now }: { rows: JobRow[]; now: Date }) {
  const th = "bg-[#F9FAFB] px-4 py-2.5 text-xs font-semibold text-muted";
  return (
    <div className="overflow-x-auto">
      <table className="t min-w-[860px]">
        <thead>
          <tr>
            <th scope="col" className={`${th} w-[24%]`}>Job</th>
            <th scope="col" className={`${th} w-[34%]`}>Nguồn → Đích</th>
            <th scope="col" className={`${th} w-[9%]`}>Chế độ</th>
            <th scope="col" className={`${th} w-[17%]`}>Lần chạy gần nhất</th>
            <th scope="col" className={`${th} w-[12%]`}>Trạng thái</th>
            <th scope="col" className={`${th} w-[4%]`}><span className="sr-only">Mở</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const note = lastRunNote(r);
            return (
              <tr key={r.id}>
                <th scope="row" className="px-4 py-3.5 font-normal">
                  <div className="flex flex-col gap-0.5">
                    <Link href={`/jobs/${r.id}`} className="font-semibold text-ink hover:text-primary">{r.name}</Link>
                    <span className="font-mono text-xs text-muted">{r.id}</span>
                  </div>
                </th>
                <td className="px-4 py-3.5">
                  <div className="flex flex-col gap-1 font-mono text-xs">
                    <span className="flex items-center gap-1.5"><ProviderBadge provider={r.src.provider} /> {s3Url(r.src.bucket, r.src.prefix)}</span>
                    <span className="flex items-center gap-1.5"><ProviderBadge provider={r.dst.provider} /> {s3Url(r.dst.bucket, r.dst.prefix)}</span>
                  </div>
                </td>
                <td className="px-4 py-3.5">{r.mode === "mirror" ? "Mirror" : "Copy"}</td>
                <td className="px-4 py-3.5">
                  <div className="flex flex-col gap-0.5">
                    <span>{r.lastRun ? formatWhen(r.lastRun.startedAt ?? r.lastRun.createdAt, now) : "—"}</span>
                    {note && <span className={`line-clamp-1 text-xs ${note.danger ? "text-danger" : "text-muted"}`}>{note.text}</span>}
                  </div>
                </td>
                <td className="px-4 py-3.5"><StatusChip status={r.status} /></td>
                <td className="px-4 py-3.5">
                  <Link href={`/jobs/${r.id}`} aria-label={`Mở job ${r.name}`} className="inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-[#F2F4F7]">
                    <Icon name="chevron-right" size={16} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
