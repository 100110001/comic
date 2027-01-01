import { scan, saveScan } from "./scan.ts";
import { ImageIdExhaustedError, syncComics, type ImportStep } from "./seed.ts";
import { clearCache } from "./clear-cache.ts";
import { config } from "../config.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { randomUUID } from "node:crypto";
import { saveSyncHistory, type SyncResult } from "../utils/sync-history.ts";
import {
  MissingGuardError,
  type MissingGuard,
} from "../utils/missing-guard.ts";

import {
  parseMissingConfirmation,
  MissingConfirmationError,
} from "../utils/missing-confirmation.ts";

type Stage =
  | Exclude<ImportStep, "database-complete">
  | "validate"
  | "save"
  | "cache";
const failureHints: Record<Stage, string> = {
  validate: "用法: comics:sync [--confirm-missing <64位小写十六进制校验码>]",
  connect: "打开数据库失败，请检查文件路径、结构版本与读写权限",
  lock: "取得维护锁失败，请确认其他维护任务已结束后重试",
  scan: "扫描失败或未发现漫画，请核对挂载、漫画/original/章节/图片 结构和扫描文件写入权限",
  "missing-check":
    "缺失预检失败，请运行 comics:preview-missing 并检查数据库、挂载与目录",
  import: "内容导入失败，已成功批次可能保留，请检查数据库后重试",
  "mark-missing": "缺失标记失败，内容批次可能已提交；标记提交结果需核实",
  save: "保存导入后扫描结果失败，请检查文件写入权限和磁盘空间",
  cache: "缓存收尾失败，数据库已完成，请核对缓存代际与数据库状态",
  close: "数据库连接收尾失败，请稍后重试并检查数据库连接",
};

export async function runSync(
  args: string[] = [],
  onStage?: (stage: Stage) => void,
): Promise<SyncResult> {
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
  let failureMessage: string | undefined;
  const stage = (value: Stage) => {
    result.stage = value;
    try {
      onStage?.(value);
    } catch {
      /* 观察故障不能改变业务结果。 */
    }
  };
  try {
    const confirmation = parseMissingConfirmation(args);
    await syncComics(
      () => {
        const comics = scan();
        result.scannedComics = comics.length;
        return comics;
      },
      config.comicRoot,
      async (comics) => {
        stage("save");
        saveScan(comics);
        stage("cache");
        result.cache = "unknown";
        result.cache = await clearCache(true);
      },
      (step) => {
        if (step === "database-complete") {
          result.database = "completed";
        } else {
          stage(step);
          if (step === "import") result.database = "partial-or-unknown";
        }
      },
      confirmation,
    );
    result.status = "success";
  } catch (error) {
    logFailure("maintenance.sync", error);
    if (error instanceof MissingConfirmationError)
      failureMessage =
        "缺失候选或库信息已变化，未执行缺失标记；请重新预览并核对校验码";
    if (error instanceof ImageIdExhaustedError) failureMessage = error.message;
    if (error instanceof MissingGuardError) {
      result.missingGuard = error.guard;
      if (error.guard.blocked)
        failureMessage =
          "缺失数量超过10本或导入前可见漫画的20%，已停止标记；请先预览并检查挂载与目录";
    }
  }
  const record: SyncResult = {
    schemaVersion: 1,
    ...result,
    completedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
    missingGuard: result.missingGuard ?? null,
    message:
      result.status === "failed"
        ? (failureMessage ?? failureHints[result.stage])
        : null,
  };
  await saveSyncHistory(record);
  return record;
}

async function main() {
  const record = await runSync(process.argv.slice(2));
  if (record.status === "failed") process.exitCode = 1;
  // CLI与worker共用同一份结果，历史仅由runSync保存一次。
  try {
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
