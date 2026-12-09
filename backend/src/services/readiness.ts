import { db } from "../db/knex";

let pending: Promise<boolean> | undefined;

/** 就绪探测只检查必需数据库；超时不意味着底层查询已经取消。 */
export function databaseReady(): Promise<boolean> {
  pending ??= new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 1500);
    void Promise.resolve()
      .then(() => db.raw("SELECT 1"))
      .then(
        () => resolve(true),
        () => resolve(false),
      )
      .finally(() => {
        clearTimeout(timer);
        // 查询未结束前继续共享已超时的结果，防止探针堆积连接。
        pending = undefined;
      });
  });
  return pending;
}
