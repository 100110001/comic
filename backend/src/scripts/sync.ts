import { runSync } from "../services/maintenance/sync.ts";
import { parseMissingConfirmation } from "../utils/missing-confirmation.ts";
import { printScan } from "./scan.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { progress, done } from "../utils/progress.ts";
async function main() {
  let input: Parameters<typeof runSync>[0];
  try {
    input = { confirmation: parseMissingConfirmation(process.argv.slice(2)) };
  } catch {
    input = { invalid: true };
  }
  const record = await runSync(input, undefined, (event) => {
    printScan(event);
    if (event.type === "import")
      progress("导入", event.current, event.total, event.title.slice(0, 35));
    if (event.type === "missing")
      console.log(
        `\n[missing] 磁盘上未找到: ${event.title}${event.author ? ` (${event.author})` : ""}`,
      );
    if (event.type === "unknown")
      console.log(`\n[skip] 无法确认漫画库归属，保留: ${event.title}`);
    if (event.type === "history-error")
      console.warn(
        "同步历史写入或清理未完整完成；业务结果不变，请检查本地历史目录及磁盘状态",
      );
    if (event.type === "completed") {
      const {
        newComicCount,
        newChapterCount,
        newImageCount,
        missingCount,
        marked,
      } = event;
      done(
        `导入完成 — 新增漫画: ${newComicCount}  新增章节: ${newChapterCount}  新增图片: ${newImageCount}` +
          (missingCount > 0
            ? `  磁盘缺失${marked ? "（已软删除）" : "（未标记）"}: ${missingCount}`
            : ""),
      );
    }
  });
  if (record.status === "failed") process.exitCode = 1;
  // CLI与worker共用同一份结果，历史仅由runSync保存一次。
  try {
    if (record.cache === "skipped")
      console.warn("缓存清理已跳过，请检查 SQLite 写权限和数据库状态");
    const serialized = JSON.stringify(record);
    if (record.status === "failed") console.error(`\n${serialized}`);
    else console.log(`\n${serialized}`);
  } catch {
    // 输出故障不改变业务结果或退出状态。
  }
}

if (import.meta.main)
  void main()
    .catch((error) => {
      process.exitCode = 1;
      logFailure("maintenance.sync", error);
    })
    .finally(async () => {
      await localLog.flush();
      if (process.exitCode === 1) process.exit(1);
    });
