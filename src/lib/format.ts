const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];
const TZ = () => process.env.TZ || "Asia/Ho_Chi_Minh";

export function formatBytes(n: number): string {
  let i = 0;
  while (n >= 1024 && i < UNITS.length - 1) { n /= 1024; i++; }
  return `${i === 0 ? Math.round(n) : Number(n.toFixed(1))} ${UNITS[i]}`;
}

export const formatCount = (n: number) => n.toLocaleString("en-US");

export function formatWhen(d: Date | string | null | undefined, now: Date = new Date()): string {
  if (!d) return "—";
  const date = new Date(d);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ() });
  if (day(date) === day(now))
    return `${date.toLocaleTimeString("en-GB", { timeZone: TZ(), hour: "2-digit", minute: "2-digit", hour12: false })} hôm nay`;
  return date.toLocaleDateString("en-GB", { timeZone: TZ(), day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}
