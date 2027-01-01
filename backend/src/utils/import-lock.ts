import { transaction } from "../db/sqlite.ts";
import { realpathSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import {
  bumpGeneration,
  closeStorage,
  getStorage,
  openStorage,
  databasePath,
  isReadOnly,
} from "../db/storage.ts";
import { acquireLocalMaintenanceLock } from "./local-maintenance-lock.ts";

// 必须在扫描之前持锁，不能仅依赖最后一次 SQLite 写事务防止过期扫描。
export async function withImportLock<T>(
  mode: "read" | "write",
  work: (sqlite: DatabaseSync) => T | Promise<T>,
  stage?: (value: "lock" | "connect") => void,
): Promise<T> {
  stage?.("lock");
  const release = acquireLocalMaintenanceLock();
  let result: T;
  let cleanupError: unknown;
  let close: (() => void) | undefined;
  try {
    stage?.("connect");
    if (mode === "write" && isReadOnly())
      throw new Error("只读模式禁止维护写入");
    const { sqlite, readOnly } =
      mode === "read" ? openStorage(databasePath(), true) : getStorage();
    close = mode === "read" ? () => sqlite.close() : closeStorage;
    if (mode === "write" && readOnly) throw new Error("只读模式禁止维护写入");
    result = await work(sqlite);
  } finally {
    // 正文失败时保留原错误；收尾失败仍要尝试释放本次的文件锁。
    try {
      close?.();
    } catch (error) {
      cleanupError = error;
    }
    try {
      release();
    } catch (error) {
      cleanupError ??= error;
    }
  }
  if (cleanupError) throw cleanupError;
  return result;
}

// 所有已提交批次都必须使主服务可观察到代际变化，包括后续失败的任务。
export function writeBatch<T>(sqlite: DatabaseSync, write: () => T): T {
  return transaction(
    sqlite,
    () => {
      const result = write();
      bumpGeneration(sqlite);
      return result;
    },
    "immediate",
  );
}

export function databaseIdentity(sqlite: DatabaseSync) {
  const identity = sqlite
    .prepare("SELECT identity FROM library_state WHERE id=1")
    .get()?.identity;
  if (typeof identity !== "string" || !identity)
    throw new Error("数据库缺少身份标识");
  // 恢复的副本沿用原身份。绑定实际连接文件，避免把旧预览用于另一份副本。
  const file = databasePath();
  const opened = sqlite.location();
  if (!opened || path.relative(realpathSync(file), realpathSync(opened)))
    throw new Error("目标数据库已变化，请重新预览");
  return createHash("sha256")
    .update(JSON.stringify([identity, file]))
    .digest("hex");
}
