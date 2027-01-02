import { scan, type Comic } from "../services/maintenance/scan.ts";
import type { Observer } from "../services/maintenance/events.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";
import { progress, done } from "../utils/progress.ts";
function printTree(comics: Comic[]) {
  let totalChapters = 0;
  let totalImages = 0;

  for (const comic of comics) {
    const authorTag = comic.author ? ` (${comic.author})` : "";
    console.log(`\n📚 ${comic.title}${authorTag}`);
    for (const chapter of comic.chapters) {
      console.log(`  📂 ${chapter.name}  (${chapter.images.length} 张)`);
      totalChapters++;
      totalImages += chapter.images.length;
    }
  }

  console.log(`\n─────────────────────────────`);
  console.log(
    `漫画: ${comics.length}  章节: ${totalChapters}  图片: ${totalImages}`,
  );
}

export const printScan: Observer = (event) => {
  if (event.type === "scan")
    progress("扫描", event.current, event.total, event.title.slice(0, 40));
  if (event.type === "snapshot") {
    done("扫描完成");
    printTree(event.comics);
    console.log(`已保存到 ${event.path}`);
  }
};
if (import.meta.main) {
  try {
    if (process.argv.length > 2) {
      process.exitCode = 1;
      console.error("用法: scan（不接受参数）");
    } else {
      const release = acquireLocalMaintenanceLock();
      try {
        scan(printScan);
      } finally {
        release();
      }
    }
  } catch (err) {
    process.exitCode = 1;
    logFailure("maintenance.scan", err);
    try {
      console.error(
        "扫描失败，请核对漫画库目录、访问权限、快照写入空间及本地维护锁；详见 docs/commands.md",
      );
    } catch {
      // 日志输出失败不能改变失败退出状态。
    }
    void localLog.flush().finally(() => process.exit(1));
  }
}
