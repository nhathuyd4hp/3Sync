/** Khung chờ dạng bảng thay cho chữ "Đang tải…": giữ chỗ đúng hình để trang không nhảy khi dữ liệu về. */
export function Skeleton({ rows = 6, kpis = 0 }: { rows?: number; kpis?: number }) {
  const bar = "rounded-md bg-[rgb(16_24_40/0.07)]";
  return (
    <div role="status" className="flex flex-col gap-6 motion-safe:animate-pulse">
      <span className="sr-only">Đang tải…</span>
      {kpis > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: kpis }, (_, i) => (
            <div key={i} className="flex flex-col gap-3 p-4 glass">
              <div className={`${bar} h-3 w-24`} />
              <div className={`${bar} h-6 w-16`} />
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col overflow-hidden glass">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <div className={`${bar} h-7 w-40`} />
          <div className={`${bar} ml-auto h-7 w-56`} />
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-6 border-b border-line px-4 py-3.5 last:border-0">
            <div className={`${bar} h-3.5 w-1/4`} />
            <div className={`${bar} h-3.5 w-1/3`} />
            <div className={`${bar} ml-auto h-3.5 w-20`} />
          </div>
        ))}
      </div>
    </div>
  );
}
