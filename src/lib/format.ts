const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

export function formatBytes(n: number): string {
  let i = 0;
  while (n >= 1024 && i < UNITS.length - 1) { n /= 1024; i++; }
  return `${i === 0 ? Math.round(n) : Number(n.toFixed(1))} ${UNITS[i]}`;
}

export const formatCount = (n: number) => n.toLocaleString("en-US");

/** Giờ hiển thị theo `timeZone`; bỏ trống = múi giờ của nơi chạy (trình duyệt). Server lưu và chạy bằng UTC. */
export function formatWhen(d: Date | string | null | undefined, now: Date = new Date(), timeZone?: string): string {
  if (!d) return "—";
  const date = new Date(d);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone });
  if (day(date) === day(now))
    return `${date.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false })} hôm nay`;
  return date.toLocaleDateString("en-GB", { timeZone, day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}
