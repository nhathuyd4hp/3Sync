import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { listConnections } from "@/server/connections";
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
  return <ConnectionsView connections={toJson<ConnJson[]>(listConnections(getDb()))} />;
}
