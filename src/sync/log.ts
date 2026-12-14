export type LogEvent =
  | { kind: "file"; op: "copy" | "delete"; path: string; size: number | null; dryRun: boolean }
  | { kind: "error"; path: string | null; message: string }
  | {
      kind: "stats"; bytes: number; totalBytes: number; speed: number; eta: number | null;
      transfers: number; deletes: number; errors: number; fatal: boolean; lastError: string | null;
    }
  | { kind: "other" };

type Raw = {
  level?: string; msg?: string; object?: string; size?: number; skipped?: string;
  stats?: Record<string, unknown>;
};

const num = (v: unknown) => (typeof v === "number" ? v : 0);

export function parseLogLine(line: string): LogEvent {
  let j: Raw;
  try { j = JSON.parse(line); } catch { return { kind: "other" }; }
  if (!j || typeof j !== "object") return { kind: "other" };
  const path = typeof j.object === "string" ? j.object : null;
  const size = typeof j.size === "number" ? j.size : null;
  if ((j.skipped === "copy" || j.skipped === "delete") && path !== null)
    return { kind: "file", op: j.skipped, path, size, dryRun: true };
  if (j.stats && typeof j.stats === "object") {
    const s = j.stats;
    return {
      kind: "stats", bytes: num(s.bytes), totalBytes: num(s.totalBytes), speed: num(s.speed),
      eta: typeof s.eta === "number" ? s.eta : null, transfers: num(s.transfers), deletes: num(s.deletes),
      errors: num(s.errors), fatal: s.fatalError === true, lastError: typeof s.lastError === "string" ? s.lastError : null,
    };
  }
  if (j.level === "error") return { kind: "error", path, message: j.msg ?? "" };
  // "Copied (new)", "Copied (replaced existing)", và "Multi-thread Copied (new)" với file lớn
  if (path !== null && /\bCopied \(/.test(j.msg ?? "")) return { kind: "file", op: "copy", path, size, dryRun: false };
  if (path !== null && j.msg === "Deleted") return { kind: "file", op: "delete", path, size, dryRun: false };
  return { kind: "other" };
}
