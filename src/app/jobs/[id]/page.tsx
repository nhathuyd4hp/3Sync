import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getJob, type JobDetail } from "@/server/jobs";
import { activeRunId, countRuns, getRun, listRuns, type RunRow } from "@/server/runs";
import { pageOf } from "@/lib/paging";
import { Pager } from "@/components/Pager";
import { formatCount, formatDuration, formatWhen } from "@/lib/format";
import { toJson, type RunData } from "@/lib/run-view";
import { StatusChip } from "@/components/StatusChip";
import { bucketsLabel, ProviderBadge, sideUrl } from "@/components/ProviderBadge";
import { JobActions } from "./JobActions";
import { RunPanel } from "./RunPanel";

export default function JobPage(props: PageProps<"/jobs/[id]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <JobContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function JobContent({ params, searchParams }: Pick<PageProps<"/jobs/[id]">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const job = getJob(db, id);
  if (!job || job.draft) notFound();
  const total = countRuns(db, id);
  const pages = Math.max(1, Math.ceil(total / RUNS_PAGE));
  const page = Math.min(pageOf(sp.rp), pages);
  const runs = listRuns(db, id, RUNS_PAGE, (page - 1) * RUNS_PAGE);
  // run đang xem có thể nằm ở trang lịch sử khác; mặc định là run mới nhất
  const picked = Number(sp.run) ? getRun(db, Number(sp.run)) : null;
  const newest = listRuns(db, id, 1)[0];
  const shown = picked?.run.jobId === id ? picked : newest ? getRun(db, newest.id) : null;
  const data = shown ? toJson<RunData>(shown) : null;
  const active = activeRunId(db, id);
  const now = new Date();

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-muted">
        <Link href="/" className="text-primary hover:text-primary-dark">Sync jobs</Link>
        <span aria-hidden="true">/</span>
        <span>{job.name}</span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] font-bold tracking-tight">{job.name}</h1>
            <StatusChip status={job.status} />
          </div>
          <span className="text-muted">
            {job.mode === "mirror" ? "Mirror" : "Copy"} · so sánh {COMPARE[job.compare]} · {job.transfers} luồng ·{" "}
            <span className="font-mono text-xs">{job.id}</span>
          </span>
        </div>
        <JobActions jobId={job.id} jobName={job.name} activeRunId={active} />
      </div>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Side title="NGUỒN" job={job} side="src" />
        <Side title="ĐÍCH" job={job} side="dst" />
      </section>
      {(job.include.length > 0 || job.exclude.length > 0) && (
        <p className="-mt-2 font-mono text-xs text-muted">
          {job.include.length > 0 && <>include: {job.include.join(", ")} </>}
          {job.exclude.length > 0 && <>exclude: {job.exclude.join(", ")}</>}
        </p>
      )}

      {data ? (
        <RunPanel
          key={data.run.id}
          initial={data}
          jobId={job.id}
          mode={job.mode}
          thresholdPct={job.deleteThresholdPct}
          filesLimit={Number(process.env.RUN_FILES_LIMIT ?? 10000)}
        />
      ) : (
        <section className="glass px-4 py-10 text-center text-muted">
          Job chưa chạy lần nào. Bấm <b className="text-ink">Chạy thử</b> để xem trước, hoặc <b className="text-ink">Chạy ngay</b>.
        </section>
      )}

      {runs.length > 0 && <History runs={runs} jobId={job.id} selectedId={data?.run.id} now={now} page={page} pages={pages} total={total} />}
    </>
  );
}

const COMPARE = { checksum: "size + ETag", modtime: "size + thời gian sửa", size: "chỉ size" };

function Side({ title, job, side }: { title: string; job: JobDetail; side: "src" | "dst" }) {
  const e = job[side];
  const multi = job.buckets.length > 0;
  return (
    <div className="flex flex-col gap-2 glass p-4">
      <span className="text-xs font-semibold tracking-wide text-muted">{title}</span>
      <span className="flex items-center gap-2 font-mono text-[13px]">
        <ProviderBadge provider={e.provider} /> {sideUrl(e, job.buckets, side)}
      </span>
      {multi && side === "src" && (
        <span className="text-[13px] text-ink-2">
          {job.buckets[0] === "*" ? "Mọi bucket của connection, kể cả bucket tạo sau này" : `${job.buckets.length} bucket: ${bucketsLabel(job.buckets, 50)}`}
        </span>
      )}
      {multi && side === "dst" && <span className="text-[13px] text-ink-2">Mỗi bucket nguồn ghi vào bucket cùng tên ở đây</span>}
      <span className="text-[13px] text-muted">Connection {e.connectionName} · {e.region}</span>
    </div>
  );
}

function resultText(r: RunRow): string {
  const dur = r.startedAt && r.finishedAt ? ` · ${formatDuration(r.finishedAt.getTime() - r.startedAt.getTime())}` : "";
  const kind = r.trigger === "dry_run" ? "Chạy thử · " : "";
  switch (r.status) {
    case "queued": return kind + "Đang chờ";
    case "checking": return kind + "Đang kiểm tra";
    case "running": return kind + "Đang chạy";
    case "success": return kind + "Success" + dur;
    case "partial": return `${kind}Partial · ${formatCount(r.errors)} lỗi`;
    case "failed": return kind + "Failed" + dur;
    case "cancelled": return kind + "Huỷ" + (r.statusReason ? ` · ${r.statusReason}` : "");
    case "blocked": return "Chờ duyệt xoá";
  }
}

const RUNS_PAGE = 10;

function History({ runs, jobId, selectedId, now, page, pages, total }: {
  runs: RunRow[]; jobId: string; selectedId?: number; now: Date; page: number; pages: number; total: number;
}) {
  const href = (q: { run?: number; rp?: number }) =>
    `/jobs/${jobId}?${new URLSearchParams({ ...(q.run && { run: String(q.run) }), ...(q.rp && q.rp > 1 && { rp: String(q.rp) }) })}`;
  const th = "whitespace-nowrap bg-white/40 px-4 py-2.5 text-xs font-semibold text-muted";
  return (
    <section className="flex flex-col overflow-hidden glass">
      <h2 className="border-b border-line px-4 py-3.5 text-base font-semibold">Lịch sử run</h2>
      <div className="overflow-x-auto">
        <table className="t min-w-[520px]">
          <thead>
            <tr>
              <th scope="col" className={th}>Run</th>
              <th scope="col" className={th}>Bắt đầu</th>
              <th scope="col" className={th}>File</th>
              <th scope="col" className={th}>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className={r.id === selectedId ? "[&>*]:bg-primary-soft" : ""}>
                <th scope="row" className="px-4 py-2.5 font-normal">
                  <Link href={href({ run: r.id, rp: page })} scroll={false} aria-current={r.id === selectedId ? "true" : undefined}
                    className="inline-flex items-center font-mono font-semibold text-primary hover:text-primary-dark">#{r.id}</Link>
                </th>
                <td className="px-4 py-2.5">{formatWhen(r.startedAt ?? r.createdAt, now)}</td>
                <td className="px-4 py-2.5">{r.trigger === "dry_run" || r.status === "blocked" ? "—" : formatCount(r.copied + r.deleted)}</td>
                <td className={`px-4 py-2.5 ${["failed", "partial", "blocked"].includes(r.status) ? "text-danger" : ""}`}>{resultText(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} total={total} unit="run" href={(p) => href({ run: selectedId, rp: p })} />
    </section>
  );
}
