import type { DatabaseSync, SQLInputValue } from "node:sqlite";

// 调用者声明参数与投影列的类型，执行仍使用原生预编译语句。
export function prepareRows<Args extends SQLInputValue[], Row>(
  sqlite: DatabaseSync,
  sql: string,
) {
  return sqlite.prepare(sql) as unknown as {
    get(...args: Args): Row | undefined;
    all(...args: Args): Row[];
  };
}

// 维护批次与 Drizzle 共用同一连接。嵌套事务只回滚自己的保存点。
export function transaction<T>(
  sqlite: DatabaseSync,
  work: () => T,
  mode: "deferred" | "immediate" | "exclusive" = "deferred",
): T {
  const nested = sqlite.isTransaction;
  const begin = {
    deferred: "BEGIN",
    immediate: "BEGIN IMMEDIATE",
    exclusive: "BEGIN EXCLUSIVE",
  };
  sqlite.exec(nested ? "SAVEPOINT comic_nested" : begin[mode]);
  try {
    const result = work();
    if (result instanceof Promise) throw new Error("SQLite 事务必须同步完成");
    sqlite.exec(nested ? "RELEASE comic_nested" : "COMMIT");
    return result;
  } catch (error) {
    // 约束或磁盘错误可能已经让 SQLite 自动回滚。
    if (sqlite.isTransaction)
      sqlite.exec(
        nested ? "ROLLBACK TO comic_nested; RELEASE comic_nested" : "ROLLBACK",
      );
    throw error;
  }
}
