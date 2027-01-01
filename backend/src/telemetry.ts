import type { DatabaseSync, StatementSync } from "node:sqlite";
import {
  enableQueryObservation,
  observeQuery,
} from "./utils/query-observation.ts";

const installed = new WeakSet<DatabaseSync>();

// 仅包装本项目的连接和语句实例。Drizzle 预编译的语句在实际执行时归属当前请求。
function measure<T extends (...args: never[]) => unknown>(fn: T): T {
  return new Proxy(fn, {
    apply(target, receiver, args) {
      return observeQuery(() => Reflect.apply(target, receiver, args));
    },
  });
}

export function observeDatabase(sqlite: DatabaseSync) {
  if (installed.has(sqlite)) return;
  sqlite.prepare = new Proxy(sqlite.prepare, {
    apply(target, receiver, args) {
      const statement = Reflect.apply(target, receiver, args) as StatementSync;
      statement.get = measure(statement.get);
      statement.all = measure(statement.all);
      statement.run = measure(statement.run);
      return statement;
    },
  });
  sqlite.exec = measure(sqlite.exec);
  installed.add(sqlite);
  enableQueryObservation();
}
