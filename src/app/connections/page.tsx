import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { linkedJobNames, listConnections } from "@/server/connections";
import { toJson } from "@/lib/run-view";
import { ConnectionsView, type ConnJson } from "./ConnectionsView";

export default function ConnectionsPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Loader />
    </Suspense>
  );
}

async function Loader() {
  await connection();
  const db = getDb();
  const jobs = linkedJobNames(db);
  const rows = listConnections(db).map((c) => ({ ...c, jobNames: jobs[c.id] ?? [] }));
  return <ConnectionsView connections={toJson<ConnJson[]>(rows)} />;
}
