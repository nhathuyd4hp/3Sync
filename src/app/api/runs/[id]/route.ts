import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getRun, type RunOp } from "@/server/runs";
import { pageOf } from "@/lib/paging";

const OPS: RunOp[] = ["all", "copy", "delete", "error"];

export async function GET(req: NextRequest, ctx: RouteContext<"/api/runs/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const opParam = req.nextUrl.searchParams.get("op") as RunOp | null;
  const op = opParam && OPS.includes(opParam) ? opParam : "all";
  const data = getRun(getDb(), Number(id), op, pageOf(req.nextUrl.searchParams.get("page") ?? undefined));
  if (!data) return Response.json({ error: "Không tìm thấy run" }, { status: 404 });
  return Response.json(data);
}
