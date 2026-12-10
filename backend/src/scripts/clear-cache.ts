import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";
import { invalidateProjectCache, redis } from "../db/redis";

function printResult(message: string, warning = false) {
  try {
    if (warning) console.warn(message);
    else console.log(message);
  } catch {
    // 输出失败不能把已完成的缓存失效误报为跳过。
  }
}

export async function clearCache(
  optional = false,
): Promise<"cleared" | "skipped"> {
  try {
    await redis.connect();
    const generation = await invalidateProjectCache();
    printResult(`缓存已清理（代际 ${generation}）`);
    return "cleared";
  } catch (err) {
    logFailure("maintenance.clear-cache", err);
    printResult(
      `Redis 不可用，缓存清理${optional ? "已跳过" : "失败"}；请检查 Redis 服务与连接配置`,
      true,
    );
    if (!optional) throw err;
    return "skipped";
  } finally {
    redis.disconnect();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--optional")) {
    console.error("用法: cache:clear [--optional]");
    process.exitCode = 1;
  } else {
    void clearCache(args.includes("--optional"))
      .catch(() => {
        process.exitCode = 1;
      })
      .finally(async () => {
        await localLog.flush();
        process.exit(process.exitCode === 1 ? 1 : 0);
      });
  }
}
