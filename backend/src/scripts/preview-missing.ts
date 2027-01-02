import { previewMissing } from "../services/maintenance/preview-missing.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
async function main() {
  if (process.argv.length > 2) {
    console.error("用法: comics:preview-missing（不接受参数，仅预览）");
    process.exitCode = 1;
    return;
  }
  const result = await previewMissing();
  console.log(`\n${JSON.stringify(result)}`);
  console.log(
    "仅预览，未修改数据；可用 comics:sync --confirm-missing <confirmation> 核对候选，仍受数量保护。不保证扫描完整，异常时请先检查挂载与目录。",
  );
}

if (import.meta.main)
  void main()
    .catch((error) => {
      process.exitCode = 1;
      logFailure("maintenance.preview-missing", error);
      try {
        console.error(
          "缺失预览失败；请检查维护锁、数据库连接和挂载，运行书库健康检查核对 漫画/original/章节/图片 结构。未执行导入或缺失标记。",
        );
      } catch {
        // 终端输出故障不改变退出状态。
      }
    })
    .finally(async () => {
      await localLog.flush();
      if (process.exitCode === 1) process.exit(1);
    });
