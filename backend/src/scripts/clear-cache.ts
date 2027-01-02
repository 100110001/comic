import "../load-env.ts";
import { clearCache } from "../services/maintenance/clear-cache.ts";
import { localLog } from "../utils/local-log.ts";
import { closeStorage } from "../db/storage.ts";

function printResult(message: string, warning = false) {
  try {
    if (warning) console.warn(message);
    else console.log(message);
  } catch {
    // 输出失败不能把已完成的缓存失效误报为跳过。
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--optional")) {
    console.error("用法: cache:clear [--optional]");
    process.exitCode = 1;
  } else {
    void clearCache(args.includes("--optional"))
      .then((status) => {
        if (status === "cleared")
          printResult("缓存代际已更新，后续查询将重新加载。");
        else
          printResult("缓存清理已跳过，请检查 SQLite 写权限和数据库状态", true);
      })
      .catch(() => {
        printResult("缓存清理失败，请检查 SQLite 写权限和数据库状态", true);
        process.exitCode = 1;
      })
      .finally(async () => {
        closeStorage();
        await localLog.flush();
        process.exit(process.exitCode === 1 ? 1 : 0);
      });
  }
}
