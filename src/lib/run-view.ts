import type { RunFileRow, RunRow } from "@/server/runs";

/** Dạng JSON của run như /api/runs/[id] trả về (Date → chuỗi ISO). Trang và RunPanel dùng chung. */
type Jsonify<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K] };
export type RunJson = Jsonify<RunRow>;
export type RunFileJson = Jsonify<RunFileRow>;
export type RunData = { run: RunJson; files: RunFileJson[]; filesTotal: number };

export const toJson = <R>(x: unknown): R => JSON.parse(JSON.stringify(x)) as R;
export const ACTIVE = ["queued", "checking", "running"];
