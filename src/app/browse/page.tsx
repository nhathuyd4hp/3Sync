import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { listConnections } from "@/server/connections";
import { listBuckets } from "@/server/connection-test";
import { listEntries, type Entry } from "@/server/browse";
import { Icon } from "@/components/icons/Icon";
import { Browser } from "./Browser";

export default function BrowsePage(props: PageProps<"/browse">) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[26px] font-bold tracking-tight">Duyệt S3</h1>
        <p className="text-muted">Xem bucket, thư mục và file của một connection; tải hoặc xoá file.</p>
      </div>
      <Suspense fallback={<Skeleton />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/browse">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const db = getDb();
  const conns = listConnections(db);
  if (!conns.length)
    return (
      <section className="flex flex-col items-start gap-3 glass p-6">
        <span className="text-base font-semibold">Chưa có connection nào</span>
        <Link href="/connections" className="btn btn-primary"><Icon name="plus" size={16} /> Thêm connection S3</Link>
      </section>
    );
  const conn = conns.find((c) => String(c.id) === str(sp.c)) ?? conns[0];
  const bucket = str(sp.b), prefix = str(sp.p).replace(/^\/+|\/+$/g, "");
  let entries: Entry[] = [], truncated = false, error: string | null = null;
  if (bucket) {
    const r = await listEntries(db, conn.id, bucket, prefix);
    if (r.ok) ({ entries, truncated } = r); else error = r.message;
  } else {
    const r = await listBuckets(db, conn.id);
    if (r.ok) entries = r.buckets.map((name) => ({ name, isDir: true, size: 0, modTime: null })); else error = r.message;
  }
  return (
    <Browser key={`${conn.id}/${bucket}/${prefix}`} connections={conns.map(({ id, name, provider, endpoint, region }) => ({ id, name, provider, endpoint, region }))}
      connId={conn.id} bucket={bucket} prefix={prefix} entries={entries} truncated={truncated} error={error} />
  );
}
