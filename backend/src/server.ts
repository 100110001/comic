import { createServer } from "node:http";
import { config, validateConfig } from "./config";
import app from "./app";
import { db } from "./db/knex";
import { invalidateProjectCache, redis } from "./db/redis";

process.on("uncaughtException", (err) =>
  console.error("[uncaughtException]", err),
);
process.on("unhandledRejection", (err) =>
  console.error("[unhandledRejection]", err),
);

try {
  validateConfig();
} catch (err) {
  console.error("[Config Error]", (err as Error).message);
  process.exit(1);
}

async function start() {
  await db.raw("SELECT 1");
  console.log("Database connected");

  try {
    await redis.connect();
    console.log("Redis connected");
    await invalidateProjectCache();
    console.log("Project cache invalidated");
  } catch {
    console.warn("Redis unavailable — caching disabled");
  }

  const server = createServer(app);
  try {
    // listen() 返回不等于监听成功；端口绑定结果通过事件通知。
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(config.port);
    });
  } catch (err) {
    const { code, syscall } = err as NodeJS.ErrnoException;
    if (code === "EADDRINUSE") {
      console.error(
        `[Listen Error] 端口 ${config.port} 已被占用（EADDRINUSE）。请确认占用者后手动停止旧服务，或修改 PORT 后重试；不会自动结束进程或切换端口。`,
      );
    } else {
      // 只记录定位监听错误所需字段，避免输出配置或连接凭据。
      console.error(`[Listen Error] 端口 ${config.port} 监听失败`, {
        code,
        syscall,
      });
    }
    throw err;
  }
  console.log(
    `Server running on http://localhost:${config.port} (pid ${process.pid}, started ${new Date().toISOString()})`,
  );
}

start().catch(async (err: NodeJS.ErrnoException) => {
  console.error("启动失败，正在清理连接并退出。", {
    code: err.code,
    syscall: err.syscall,
  });
  // 仅覆盖启动失败；清理卡住也不能让失败实例永久存活。
  const deadline = setTimeout(() => {
    console.error("启动失败后的连接清理超过 5 秒，退出进程。");
    process.exit(1);
  }, 5_000);
  try {
    redis.disconnect();
  } catch {
    console.error("启动失败后的 Redis 连接清理失败。");
  }
  try {
    await db.destroy();
  } catch {
    console.error("启动失败后的数据库连接清理失败。");
  } finally {
    clearTimeout(deadline);
    process.exit(1);
  }
});
