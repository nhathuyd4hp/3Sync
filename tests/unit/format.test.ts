import { describe, expect, it } from "vitest";
import { formatBytes, formatCount, formatDuration, formatWhen } from "@/lib/format";

describe("format", () => {
  it("formatBytes", () => {
    expect(formatBytes(38.2 * 1024 ** 3)).toBe("38.2 GB");
    expect(formatBytes(984 * 1024)).toBe("984 KB");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1.5 * 1024 ** 4)).toBe("1.5 TB");
  });
  it("formatCount", () => {
    expect(formatCount(12418)).toBe("12,418");
    expect(formatCount(0)).toBe("0");
  });
  it("formatWhen theo múi giờ truyền vào", () => {
    const now = new Date("2026-12-14T05:00:00Z"); // 12:00 giờ VN
    expect(formatWhen(new Date("2026-12-14T03:15:00Z"), now, "Asia/Ho_Chi_Minh")).toBe("10:15 hôm nay");
    expect(formatWhen(new Date("2026-12-12T03:15:00Z"), now, "Asia/Ho_Chi_Minh")).toBe("12/12/2026");
    expect(formatWhen(new Date("2026-12-13T18:30:00Z"), now, "Asia/Ho_Chi_Minh")).toBe("01:30 hôm nay"); // đã sang ngày 14 ở VN
    expect(formatWhen(null, now)).toBe("—");
  });
  it("formatDuration", () => {
    expect(formatDuration(72000)).toBe("1m 12s");
    expect(formatDuration(8000)).toBe("8s");
    expect(formatDuration(3_900_000)).toBe("1h 5m");
    expect(formatDuration(400)).toBe("0s");
  });
});
