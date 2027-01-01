import { localLog } from "./local-log.ts";

type Operation =
  | "maintenance.preview"
  | "maintenance.write"
  | "maintenance.scan"
  | "maintenance.organize"
  | "maintenance.sync"
  | "maintenance.preview-missing"
  | "maintenance.clear-cache"
  | "maintenance.stop"
  | "maintenance.fix-chapter-order"
  | "db.initialize"
  | "http.unhandled"
  | "comic.open-directory"
  | "comic.detail"
  | "comic.list"
  | "comic.random"
  | "comic.progress"
  | "comic.progress-version"
  | "comic.favorite"
  | "comic.unfavorite"
  | "author.list"
  | "author.favorite"
  | "author.unfavorite"
  | "mine.recent"
  | "mine.favorites"
  | "chapter.images"
  | "image.dimensions";

const codes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "ENOENT",
  "EACCES",
  "EPERM",
  "ENOSPC",
]);

// 仅将 SQLite 数值结果码映射到固定名称，不读取包含 SQL 的错误文本。
const sqliteCodes = new Map<number, string>([
  [5, "SQLITE_BUSY"],
  [6, "SQLITE_LOCKED"],
  [8, "SQLITE_READONLY"],
  [10, "SQLITE_IOERR"],
  [11, "SQLITE_CORRUPT"],
  [13, "SQLITE_FULL"],
  [14, "SQLITE_CANTOPEN"],
  [787, "SQLITE_CONSTRAINT_FOREIGNKEY"],
  [2067, "SQLITE_CONSTRAINT_UNIQUE"],
]);
for (const name of sqliteCodes.values()) codes.add(name);

// 只读取异常自身的数据属性，避免触发 getter。
export function logFailure(
  operation: Operation,
  error: unknown,
  requestId?: unknown,
): void {
  let code = "UNKNOWN";
  try {
    if (
      error !== null &&
      (typeof error === "object" || typeof error === "function")
    ) {
      const descriptor = Object.getOwnPropertyDescriptor(error, "code");
      const value: unknown = descriptor?.value;
      if (typeof value === "string" && codes.has(value)) code = value;
      if (value === "ERR_SQLITE_ERROR") {
        const number: unknown = Object.getOwnPropertyDescriptor(
          error,
          "errcode",
        )?.value;
        if (
          typeof number === "number" &&
          Number.isSafeInteger(number) &&
          number > 0
        )
          code =
            sqliteCodes.get(number) ??
            sqliteCodes.get(number & 255) ??
            "UNKNOWN";
      }
    }
  } catch {
    // Proxy 等不可信异常对象不能阻止原错误路径继续响应。
  }
  try {
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      event: "backend_failure",
      operation,
      requestId:
        typeof requestId === "string" &&
        requestId.length === 36 &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          requestId,
        )
          ? requestId
          : null,
      code,
    });
    localLog.write("error", line);
    console.error(line);
  } catch {
    // 日志输出失败不改变原响应或任务收尾。
  }
}
