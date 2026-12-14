import { describe, expect, it } from "vitest";
import { pageList, pageOf, paginate } from "@/lib/paging";

describe("paging", () => {
  it("pageOf: số trang hợp lệ từ query, sai thì về 1", () => {
    expect(pageOf("3")).toBe(3);
    for (const raw of [undefined, "", "0", "-2", "abc", ["2"]]) expect(pageOf(raw)).toBe(1);
    expect(pageOf("2.7")).toBe(2);
  });
  it("paginate: cắt đúng trang; trang vượt quá thì về trang cuối; rỗng vẫn có 1 trang", () => {
    const xs = Array.from({ length: 45 }, (_, i) => i);
    expect(paginate(xs, 2, 20)).toEqual({ rows: xs.slice(20, 40), page: 2, pages: 3, total: 45 });
    expect(paginate(xs, 9, 20).rows).toEqual(xs.slice(40));
    expect(paginate([], 1, 20)).toEqual({ rows: [], page: 1, pages: 1, total: 0 });
  });
  it("pageList: trang đầu, cuối, quanh trang hiện tại; khoảng trống thành null", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageList(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
    expect(pageList(1, 12)).toEqual([1, 2, null, 12]);
    expect(pageList(12, 12)).toEqual([1, null, 11, 12]);
  });
});
