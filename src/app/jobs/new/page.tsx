import { Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { listConnections } from "@/server/connections";
import { Wizard } from "./Wizard";

export default function NewJobPage() {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[26px] font-bold tracking-tight">Tạo sync job</h1>
        <p className="text-muted">Chọn nguồn và đích, cách đồng bộ, rồi xem trước trước khi tạo.</p>
      </div>
      <Suspense fallback={<Skeleton />}>
        <WizardLoader />
      </Suspense>
    </>
  );
}

async function WizardLoader() {
  await connection();
  const conns = listConnections(getDb()).map(({ id, name, provider, region, endpoint }) => ({ id, name, provider, region, endpoint }));
  return <Wizard connections={conns} />;
}
