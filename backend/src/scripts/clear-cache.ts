import "../load-env.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { invalidateProjectCache } from "../db/cache.ts";
import { closeStorage } from "../db/storage.ts";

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
    await invalidateProjectCache();
    printResult("缓存代际已更新，后续查询将重新加载。");
    return "cleared";
  } catch (err) {
    logFailure("maintenance.clear-cache", err);
    printResult(
      `缓存清理${optional ? "已跳过" : "失败"}，请检查 SQLite 写权限和数据库状态`,
      true,
    );
    if (!optional) throw err;
    return "skipped";
  }
}

if (import.meta.main) {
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
        closeStorage();
        await localLog.flush();
        process.exit(process.exitCode === 1 ? 1 : 0);
      });
  }
}
