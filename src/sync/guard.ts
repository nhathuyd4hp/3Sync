export type GuardInput = {
  mode: "copy" | "mirror"; plannedDelete: number; dstTotal: number; thresholdPct: number; approvedDelete: number | null;
};

export function checkDeleteGuard(i: GuardInput): { ok: true } | { ok: false; reason: string } {
  if (i.mode !== "mirror" || i.plannedDelete === 0) return { ok: true };
  const pct = i.dstTotal > 0 ? (i.plannedDelete / i.dstTotal) * 100 : 100;
  if (pct <= i.thresholdPct) return { ok: true };
  if (i.approvedDelete !== null && i.approvedDelete >= i.plannedDelete) return { ok: true };
  return { ok: false, reason: `vượt ngưỡng xoá: ${i.plannedDelete} file (${pct.toFixed(1)}%)` };
}
