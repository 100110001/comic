import { localLog } from "./local-log";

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
  | "db.driver-warning"
  | "db.driver-error"
  | "db.driver-deprecation"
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
  | "image.resolve"
  | "image.upscale-submit"
  | "image.dimensions"
  | "upscale.submit"
  | "upscale.clear"
  | "upscale.initialize"
  | "upscale.task";

const codes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "ENOENT",
  "EACCES",
  "EPERM",
  "ENOSPC",
  "ER_ACCESS_DENIED_ERROR",
  "ER_BAD_DB_ERROR",
  "ER_NO_SUCH_TABLE",
  "ER_BAD_FIELD_ERROR",
  "ER_DUP_ENTRY",
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
]);

// 异常对象可能含 SQL、凭据或有副作用的 getter；只检查自身 code 数据属性。
export function logFailure(
  operation: Operation,
  error: unknown,
  requestId?: unknown,
  taskKey?: unknown,
): void {
  let code = "UNKNOWN";
  try {
    if (
      error !== null &&
      (typeof error === "object" || typeof error === "function")
    ) {
      const descriptor = Object.getOwnPropertyDescriptor(error, "code");
      if (
        descriptor &&
        "value" in descriptor &&
        typeof descriptor.value === "string" &&
        codes.has(descriptor.value)
      )
        code = descriptor.value;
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
      ...(typeof taskKey === "string" &&
      taskKey.length === 64 &&
      !/[^a-f0-9]/.test(taskKey)
        ? { taskKey }
        : {}),
    });
    localLog.write("error", line);
    console.error(line);
  } catch {
    // 日志输出失败不改变原响应或任务收尾。
  }
}
