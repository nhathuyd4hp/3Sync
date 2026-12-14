import { describe, expect, it } from "vitest";
import { testDb } from "../helpers/db";
import { freshBucket, listBucket, minioConn } from "../helpers/minio";
import { createConnection } from "@/server/connections";
import { deleteBuckets, deleteEntries, listEntries, openObject, statObject } from "@/server/browse";
import { listBuckets } from "@/server/connection-test";

async function setup(files: Record<string, string>) {
  const db = testDb();
  const c = createConnection(db, minioConn("a"));
  const bucket = await freshBucket("a", files);
  return { db, id: c.id, bucket };
}
const FILES = { "a.txt": "A", "dir/b.txt": "BB", "dir/sub/c.txt": "CCC" };

describe("browse", () => {
  it("liệt kê một cấp: thư mục trước, rồi file theo tên", async () => {
    const { db, id, bucket } = await setup({ ...FILES, "0.txt": "" });
    const root = await listEntries(db, id, bucket, "");
    expect(root.ok && root.entries.map((e) => [e.name, e.isDir, e.size])).toEqual([["dir", true, 0], ["0.txt", false, 0], ["a.txt", false, 1]]);
    const dir = await listEntries(db, id, bucket, "/dir/");
    expect(dir.ok && dir.entries.map((e) => e.name)).toEqual(["sub", "b.txt"]);
  });

  it("đọc file: stat cho size, stream đúng nội dung; file không có thì null", async () => {
    const { db, id, bucket } = await setup(FILES);
    expect(await statObject(db, id, bucket, "dir/b.txt")).toEqual({ name: "b.txt", size: 2 });
    expect(await statObject(db, id, bucket, "nope.txt")).toBeNull();
    expect(await new Response(openObject(db, id, bucket, "dir/sub/c.txt")).text()).toBe("CCC");
  });

  it("xoá file và cả thư mục trong prefix đang xem", async () => {
    const { db, id, bucket } = await setup(FILES);
    expect(await deleteEntries(db, id, bucket, "dir", [{ name: "sub", isDir: true }])).toEqual({ ok: true, deleted: 1 });
    expect(await listBucket("a", bucket)).toEqual(["a.txt", "dir/b.txt"]);
    await deleteEntries(db, id, bucket, "", [{ name: "a.txt", isDir: false }, { name: "dir", isDir: true }]);
    expect(await listBucket("a", bucket)).toEqual([]);
  });

  it("chặn đường dẫn thoát ra ngoài (. / .. / '/') và bucket rỗng", async () => {
    const { db, id, bucket } = await setup(FILES);
    for (const name of ["..", ".", "x/y", ""])
      expect((await deleteEntries(db, id, bucket, "dir", [{ name, isDir: true }])).ok).toBe(false);
    expect((await listEntries(db, id, bucket, "dir/../..")).ok).toBe(false);
    expect((await deleteEntries(db, id, "", "", [{ name: "x", isDir: true }])).ok).toBe(false);
    expect(await listBucket("a", bucket)).toEqual(["a.txt", "dir/b.txt", "dir/sub/c.txt"]);
  });

  it("xoá nhiều bucket một lần, kể cả file bên trong; tên bucket không hợp lệ thì không xoá gì", async () => {
    const { db, id, bucket } = await setup(FILES);
    const other = await freshBucket("a", { "x.txt": "X" });
    const keep = await freshBucket("a", { "k.txt": "K" });
    expect((await deleteBuckets(db, id, [bucket, "../" + keep])).ok).toBe(false);
    expect(await deleteBuckets(db, id, [bucket, other])).toEqual({ ok: true, deleted: 2 });
    const r = await listBuckets(db, id);
    expect(r.ok && r.buckets.filter((b) => [bucket, other, keep].includes(b))).toEqual([keep]);
  });

  it("secret sai: lỗi không chứa secret", async () => {
    const db = testDb();
    const c = createConnection(db, minioConn("a", { secretAccessKey: "WRONGSECRET123" }));
    const r = await listEntries(db, c.id, "whatever", "");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("WRONGSECRET123");
  });
});
