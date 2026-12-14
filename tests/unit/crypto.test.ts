import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, loadAppKey, redact } from "@/lib/crypto";

describe("crypto", () => {
  it("mã hoá rồi giải mã ra đúng giá trị", () => {
    expect(decryptSecret(encryptSecret({ a: "x+/=" }))).toEqual({ a: "x+/=" });
  });
  it("dữ liệu bị sửa thì giải mã lỗi", () => {
    const buf = encryptSecret({ a: 1 }); buf[buf.length - 1] ^= 1;
    expect(() => decryptSecret(buf)).toThrow();
  });
  it("redact thay secret bằng ***, bỏ qua chuỗi rỗng", () => {
    expect(redact("key SECRET123 bad SECRET123", ["SECRET123", ""])).toBe("key *** bad ***");
  });
});

describe("loadAppKey", () => {
  it("tự sinh khoá lần đầu, lần sau dùng lại", () => {
    const dir = mkdtempSync(join(tmpdir(), "key-"));
    const k1 = loadAppKey(dir);
    expect(k1.length).toBe(32);
    expect(loadAppKey(dir).equals(k1)).toBe(true);
    if (process.platform !== "win32") expect(statSync(join(dir, "app_secret")).mode & 0o777).toBe(0o600);
  });
  it("env thắng file", () => {
    const dir = mkdtempSync(join(tmpdir(), "key-"));
    const k1 = loadAppKey(dir);
    const env = randomBytes(32);
    expect(loadAppKey(dir, env.toString("base64")).equals(env)).toBe(true);
    expect(loadAppKey(dir, env.toString("base64")).equals(k1)).toBe(false);
  });
  it("env sai độ dài thì báo lỗi", () => {
    expect(() => loadAppKey(mkdtempSync(join(tmpdir(), "key-")), "short")).toThrow("APP_SECRET phải là 32 byte base64");
  });
  it("file khoá hỏng thì báo lỗi, không ghi đè", () => {
    const dir = mkdtempSync(join(tmpdir(), "key-"));
    writeFileSync(join(dir, "app_secret"), "garbage");
    expect(() => loadAppKey(dir)).toThrow();
    expect(() => loadAppKey(dir)).toThrow();
  });
});
