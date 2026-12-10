import type mysql from "mysql2/promise";
import { acquireLocalMaintenanceLock } from "./local-maintenance-lock";

// 接管此连接的生命周期；调用方的所有写入必须使用同一个连接。
export async function withImportLock(
  conn: mysql.Connection,
  work: (checkConnection: () => void) => Promise<void>,
) {
  let connectionLost = false;
  const lost = () => {
    connectionLost = true;
  };
  conn.on("error", lost);
  conn.on("end", lost);
  const checkConnection = () => {
    if (connectionLost)
      throw new Error("维护连接已断开，停止本次操作；请重新运行");
  };
  let closeFailed = false;
  let closeError: unknown;
  let releaseLocal: (() => void) | undefined;
  try {
    releaseLocal = acquireLocalMaintenanceLock();
    // 同一服务的导入保守串行化，不按路径、用户名或客户端主机别名拆锁。
    // 锁与写入使用同一连接，断线后不重连；事务提交不会释放会话锁。
    const [locks] = await conn.query<mysql.RowDataPacket[]>(
      { sql: "SELECT GET_LOCK(?, 0) AS acquired", timeout: 5000 },
      ["comic:import:v1"],
    );
    if (locks[0]?.acquired !== 1) {
      throw new Error(
        locks[0]?.acquired === 0
          ? "已有数据库维护任务正在运行，本次操作已停止；请等待其结束后重试"
          : "无法取得漫画导入锁，本次操作已停止",
      );
    }
    checkConnection();
    await work(checkConnection);
    checkConnection();
  } finally {
    // 会话结束隐式释放本会话持有的锁；竞争失败者不会释放其他会话的锁。
    try {
      await closeConnection(conn);
    } catch (error) {
      closeFailed = true;
      closeError = error;
    }
    try {
      releaseLocal?.();
    } catch (error) {
      closeFailed = true;
      closeError ??= error;
    }
  }
  // 正文失败会直接向外抛出；只有正文成功时才报告关闭失败。
  if (closeFailed) throw closeError;
}

async function closeConnection(conn: mysql.Connection) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      conn.end(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("维护连接关闭超时，已强制断开；请稍后重试")),
          5000,
        );
      }),
    ]);
  } catch (error) {
    conn.destroy();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
