import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { openObject, statObject } from "@/server/browse";

/** Tải một object: stream từ rclone qua server, không giữ cả file trong bộ nhớ. */
export async function GET(req: NextRequest) {
  await connection();
  const q = req.nextUrl.searchParams;
  const id = Number(q.get("c")), bucket = q.get("b") ?? "", key = q.get("k") ?? "";
  const db = getDb();
  const stat = Number.isInteger(id) ? await statObject(db, id, bucket, key).catch(() => null) : null;
  if (!stat) return Response.json({ error: "Không tìm thấy file" }, { status: 404 });
  return new Response(openObject(db, id, bucket, key, req.signal), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(stat.name)}`,
    },
  });
}
