import { fixChapterOrder } from "../services/maintenance/fix-chapter-order.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
async function main() {
  if (process.argv.length > 2) {
    process.exitCode = 1;
    console.error("用法: comics:fix-chapter-order（不接受参数）");
    return;
  }
  const result = await fixChapterOrder();
  console.log(
    `修复完成: ${result.chaptersFixed} 个章节的排序, ${result.comicsFixed} 个漫画的封面`,
  );
  if (result.cache === "skipped")
    console.warn("缓存清理已跳过，请检查 SQLite 写权限和数据库状态");
}

if (import.meta.main)
  void main().catch(async (err) => {
    process.exitCode = 1;
    logFailure("maintenance.fix-chapter-order", err);
    try {
      console.error("章节排序修复失败，请核对数据库连接、维护锁及访问权限");
    } catch {
      // 日志输出失败不能改变失败退出状态。
    }
    await localLog.flush();
    process.exit(1);
  });
