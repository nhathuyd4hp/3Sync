/** Số dòng mỗi trang của file log một run (server cắt, client tính số trang). */
export const FILES_PAGE = 20;

/** Số trang từ query string; thiếu hoặc sai thì là 1. */
export const pageOf = (raw: unknown) => Math.max(1, Math.floor(Number(typeof raw === "string" ? raw : NaN)) || 1);

export function paginate<T>(rows: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((p - 1) * size, p * size), page: p, pages, total: rows.length };
}

/** Các nút trang cần hiện: trang đầu, cuối, ±1 quanh trang hiện tại; null = dấu "…". */
export function pageList(page: number, pages: number): (number | null)[] {
  const keep = [...new Set([1, page - 1, page, page + 1, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const p of keep) {
    const last = out[out.length - 1];
    if (typeof last === "number" && p - last === 2) out.push(last + 1);
    else if (typeof last === "number" && p - last > 2) out.push(null);
    out.push(p);
  }
  return out;
}
