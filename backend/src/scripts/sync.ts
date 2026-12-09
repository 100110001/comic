import { scan, saveScan } from "./scan";
import { syncComics, type ImportStep } from "./seed";
import { clearCache } from "./clear-cache";
import { config } from "../config";
import { randomUUID } from "node:crypto";
import { saveSyncHistory, type SyncResult } from "../utils/sync-history";
import { MissingGuardError, type MissingGuard } from "../utils/missing-guard";

type Stage =
  Exclude<ImportStep, "database-complete"> | "validate" | "save" | "cache";
const failureHints: Record<Stage, string> = {
  validate: "用法: comics:sync（不接受参数）",
  connect: "连接数据库失败，请检查数据库服务与配置",
  lock: "取得维护锁失败，请确认其他维护任务已结束后重试",
  scan: "扫描失败或未发现漫画，请检查漫画库挂载、目录结构和扫描文件写入权限",
  "missing-check":
    "缺失预检失败，请运行 comics:preview-missing 并检查数据库、挂载与目录",
  import: "内容导入失败，已成功批次可能保留，请检查数据库后重试",
  "mark-missing": "缺失标记失败，内容批次可能已提交；标记提交结果需核实",
  save: "保存导入后扫描结果失败，请检查文件写入权限和磁盘空间",
  cache: "缓存收尾失败，数据库已完成，请检查 Redis 服务",
  close: "数据库连接收尾失败，请稍后重试并检查数据库连接",
};

async function main() {
  const started = performance.now();
  const result: {
    event: "comic_sync_result";
    runId: string;
    status: "success" | "failed";
    stage: Stage;
    scannedComics: number | null;
    database: "not-started" | "partial-or-unknown" | "completed";
    cache: "not-started" | "unknown" | "cleared" | "skipped";
    missingGuard?: MissingGuard;
  } = {
    event: "comic_sync_result",
    runId: randomUUID(),
    status: "failed",
    stage: "validate",
    scannedComics: null,
    database: "not-started",
    cache: "not-started",
  };
  try {
    if (process.argv.length > 2) throw new Error(failureHints.validate);
    await syncComics(
      () => {
        const comics = scan();
        result.scannedComics = comics.length;
        return comics;
      },
      config.comicRoot,
      async (comics) => {
        result.stage = "save";
        saveScan(comics);
        result.stage = "cache";
        result.cache = "unknown";
        result.cache = await clearCache(true);
      },
      (step) => {
        if (step === "database-complete") {
          result.database = "completed";
        } else {
          result.stage = step;
          if (step === "import") result.database = "partial-or-unknown";
        }
      },
    );
    result.status = "success";
  } catch (error) {
    if (error instanceof MissingGuardError) result.missingGuard = error.guard;
    process.exitCode = 1;
  }
  const record: SyncResult = {
    schemaVersion: 1,
    ...result,
    completedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
    ...(result.status === "failed"
      ? {
          message: result.missingGuard?.blocked
            ? "缺失数量超过10本或导入前可见漫画的20%，已停止标记；请先预览并检查挂载与目录"
            : failureHints[result.stage],
        }
      : {}),
  };
  // 终端与历史使用同一份最终结果；两种输出各自失败不相互阻断。
  try {
    const serialized = JSON.stringify(record);
    if (result.status === "failed") console.error(`\n${serialized}`);
    else console.log(`\n${serialized}`);
  } catch {
    // 输出故障不改变业务结果或退出状态。
  }
  await saveSyncHistory(record);
}

void main().catch(() => {
  process.exitCode = 1;
});
