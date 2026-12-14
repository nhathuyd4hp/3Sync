import type { JobStatus, RunStatus } from "@/server/jobs";

const STYLE = {
  blue: "bg-[#EFF8FF] text-[#175CD3]",
  green: "bg-[#ECFDF3] text-[#067647]",
  red: "bg-[#FEF3F2] text-[#B42318]",
  amber: "bg-[#FFFAEB] text-[#B54708]",
  gray: "bg-[#F2F4F7] text-[#344054]",
};
const DOT = { blue: "#2E90FA", green: "#17B26A", red: "#F04438", amber: "#F79009", gray: "#667085" };

const MAP: Record<JobStatus | RunStatus, [string, keyof typeof STYLE]> = {
  running: ["Running", "blue"],
  checking: ["Đang kiểm tra", "blue"],
  queued: ["Queued", "gray"],
  success: ["Success", "green"],
  failed: ["Failed", "red"],
  partial: ["Partial", "amber"],
  blocked: ["Chờ duyệt xoá", "amber"],
  cancelled: ["Cancelled", "gray"],
  never: ["Chưa chạy", "gray"],
};

export function StatusChip({ status }: { status: JobStatus | RunStatus }) {
  const [label, tone] = MAP[status];
  return <Chip label={label} tone={tone} />;
}

export function Chip({ label, tone }: { label: string; tone: keyof typeof STYLE }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE[tone]}`}>
      <span className="size-1.5 rounded-full" style={{ background: DOT[tone] }} aria-hidden="true" />
      {label}
    </span>
  );
}
