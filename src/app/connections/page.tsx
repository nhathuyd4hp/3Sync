import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { listConnections } from "@/server/connections";
import { toJson } from "@/lib/run-view";
import { ConnectionsView, type ConnJson } from "./ConnectionsView";

export default function ConnectionsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <Loader />
    </Suspense>
  );
}

async function Loader() {
  await connection();
  return <ConnectionsView connections={toJson<ConnJson[]>(listConnections(getDb()))} />;
}
