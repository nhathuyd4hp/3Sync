export class ValidationError extends Error {
  constructor(public field: string, message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Tên hiển thị (connection, job): chữ tự do, bỏ khoảng trắng hai đầu, 1–80 ký tự. */
export function cleanName(raw: string): string {
  const name = raw.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw new ValidationError("name", "Tên từ 1 đến 80 ký tự");
  return name;
}

export function isUniqueViolation(e: unknown): boolean {
  for (let cur = e as { code?: unknown; cause?: unknown } | undefined; cur; cur = cur.cause as typeof cur) {
    if (cur.code === "SQLITE_CONSTRAINT_UNIQUE") return true;
  }
  return false;
}
