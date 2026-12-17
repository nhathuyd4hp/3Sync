import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dbPath } from "@/db/client";

const KEY_ERROR = "APP_SECRET phải là 32 byte base64";

function decodeKey(b64: string, source: string): Buffer {
  const key = Buffer.from(b64.trim(), "base64");
  if (key.length !== 32) throw new Error(source === "env" ? KEY_ERROR : `File khoá ${source} hỏng: không phải 32 byte base64`);
  return key;
}

/** Khoá mã hoá credential: env APP_SECRET nếu có, không thì file `app_secret` trong `dir` (tự sinh lần đầu). */
export function loadAppKey(dir: string, envSecret?: string): Buffer {
  if (envSecret) return decodeKey(envSecret, "env");
  // turbopackIgnore: khoá chỉ đọc lúc chạy, không được chép vào bản build
  const file = path.join(/* turbopackIgnore: true */ dir, "app_secret");
  try {
    writeFileSync(file, randomBytes(32).toString("base64"), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return decodeKey(readFileSync(file, "utf8"), file);
}

let cachedKey: Buffer | undefined;
export function getAppKey(): Buffer {
  return (cachedKey ??= loadAppKey(path.dirname(path.resolve(dbPath())), process.env.APP_SECRET));
}

/** Định dạng: iv(12) | authTag(16) | ciphertext */
export function encryptSecret(value: unknown): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getAppKey(), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

export function decryptSecret<T>(buf: Buffer): T {
  const decipher = createDecipheriv("aes-256-gcm", getAppKey(), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8")) as T;
}

export function redact(message: string, secrets: string[]): string {
  return secrets.filter(Boolean).reduce((m, s) => m.split(s).join("***"), message);
}
