import "./check-version";
import "./telemetry";
import { createServer } from "node:http";
import { writeSync } from "node:fs";
import { config, validateConfig } from "./config";
import app from "./app";
import { db } from "./db/knex";
import { invalidateProjectCache, redis } from "./db/redis";
import { superResolution } from "./services/super-resolution";
import { localLog } from "./utils/local-log";
import { stopMaintenance, forceStopMaintenance } from "./services/maintenance";

try {
  validateConfig();
} catch (err) {
  console.error("[Config Error]", (err as Error).message);
  process.exit(1);
}

let stopping = false;
const server = createServer((req, res) => {
  if (stopping) {
    res.writeHead(503, {
      "Content-Type": "application/json; charset=utf-8",
      Connection: "close",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({ code: 503, message: "服务正在停止", data: null }));
    return;
  }
  app(req, res);
});

function fatalExit(origin: "uncaughtException" | "unhandledRejection"): never {
  stopping = true;
  try {
    // 不序列化异常对象：其 message、stack 或 getter 可能包含凭据或再次抛错。
    writeSync(2, `[Fatal] ${origin}，pid=${process.pid}，停止服务并退出 1。\n`);
  } catch {
    // 日志不可写也不能阻止失败退出。
  }
  // 致命异常后不恢复业务执行、不等待异步收尾；单项失败不阻止其余释放。
  for (const release of [
    () => server.close(),
    () => server.closeAllConnections(),
    () => superResolution.forceStop(),
    () => forceStopMaintenance(),
    () => redis.disconnect(),
  ]) {
    try {
      release();
    } catch {
      // 进程退出负责回收剩余连接；不能在此继续排队业务或等待数据库。
    }
  }
  process.exit(1);
}

process.on("uncaughtException", (_err, origin) => fatalExit(origin));
process.on("unhandledRejection", () => fatalExit("unhandledRejection"));

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[Shutdown] 收到 ${signal}，停止接收新工作。`);
  let failed = false;
  const httpDone = new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  const workDone = Promise.all([
    httpDone,
    superResolution.stop(),
    stopMaintenance(),
  ]);
  let workTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      workDone,
      new Promise<void>((resolve) => {
        workTimer = setTimeout(() => {
          failed = true;
          console.error("[Shutdown] 在途工作等待超过 10 秒，取消剩余工作。");
          server.closeAllConnections();
          superResolution.forceStop();
          resolve();
        }, 10_000);
      }),
    ]);
  } catch {
    failed = true;
    console.error("[Shutdown] 工作收尾失败。");
    server.closeAllConnections();
    superResolution.forceStop();
  } finally {
    clearTimeout(workTimer);
  }

  // 先等业务收尾，再断开业务依赖；数据库销毁不能无限等待。
  const cleanupStarted = Date.now();
  const deadline = setTimeout(() => {
    console.error("[Shutdown] 连接或任务清理超过 5 秒，退出进程。");
    server.closeAllConnections();
    superResolution.forceStop();
    process.exit(1);
  }, 5_000);
  try {
    redis.disconnect();
  } catch {
    failed = true;
    console.error("[Shutdown] Redis 连接清理失败。");
  }
  const results = await Promise.allSettled([
    Promise.resolve().then(() => db.destroy()),
    workDone,
  ]);
  if (results.some((result) => result.status === "rejected")) {
    failed = true;
    console.error("[Shutdown] 数据库或任务清理失败。");
  }
  clearTimeout(deadline);
  // 业务已收尾；日志只使用剩余预算，超时不改变业务退出状态。
  await localLog.flush(Math.max(0, 5000 - (Date.now() - cleanupStarted)));
  console.log(`[Shutdown] 收尾完成，退出状态 ${failed ? 1 : 0}。`);
  if (signal === "SIGUSR2" && !failed) {
    // 非 Windows nodemon 通过原信号识别重启；避免再次进入本处理器。
    process.removeAllListeners("SIGUSR2");
    process.kill(process.pid, "SIGUSR2");
    return;
  }
  process.exit(failed ? 1 : 0);
}

const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
signals.push(process.platform === "win32" ? "SIGBREAK" : "SIGUSR2");
for (const signal of signals) {
  process.on(signal, () => {
    void shutdown(signal);
  });
}

async function start() {
  await db.raw("SELECT 1");
  if (stopping) return;
  console.log("Database connected");

  try {
    await redis.connect();
    if (stopping) return;
    console.log("Redis connected");
    await invalidateProjectCache();
    console.log("Project cache invalidated");
  } catch {
    console.warn("Redis unavailable — caching disabled");
  }

  if (stopping) return;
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
  if (stopping) return;
  console.log(
    `Server running on http://localhost:${config.port} (pid ${process.pid}, started ${new Date().toISOString()})`,
  );
}

start().catch(async (err: NodeJS.ErrnoException) => {
  if (stopping) return;
  stopping = true;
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
