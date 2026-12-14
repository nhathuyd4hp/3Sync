import { trimPrefix } from "./remote";

export type Endpoint = { connectionId: number; bucket: string; prefix: string };

/** Cùng connection + bucket và prefix này bằng hoặc nằm trong prefix kia (rclone không tự phát hiện vì tên remote khác nhau). */
export function overlaps(a: Endpoint, b: Endpoint): boolean {
  if (a.connectionId !== b.connectionId || a.bucket !== b.bucket) return false;
  const pa = trimPrefix(a.prefix), pb = trimPrefix(b.prefix);
  const inside = (x: string, y: string) => y === "" || x === y || x.startsWith(y + "/");
  return inside(pa, pb) || inside(pb, pa);
}
