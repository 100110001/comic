import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import path from "node:path";
import { config } from "../config.ts";
import { scanComics } from "./scan.ts";
import { withImportLock, databaseIdentity } from "../utils/import-lock.ts";
import {
  matchScannedComicIds,
  planComicPresence,
  readComicPresence,
} from "../utils/import-presence.ts";
import { evaluateMissingGuard } from "../utils/missing-guard.ts";

import { createMissingConfirmation } from "../utils/missing-confirmation.ts";

export async function previewMissing() {
  return withImportLock("read", (conn) => {
    // scanComics 只扫描；不能调用会写 scan.json 的 scan()。
    const comics = scanComics(config.comicRoot);
    config.library.validateScan(comics);
    if (comics.length === 0) throw new Error("扫描为空");
    const rows = readComicPresence(conn);
    const scannedIds = matchScannedComicIds(conn, comics);
    const plan = planComicPresence(rows, scannedIds, config.library);
    const missingIds = new Set(
      plan.changes
        .filter((change) => !change.present)
        .map((change) => change.id),
    );
    return {
      event: "comic_missing_preview" as const,
      sourceRoot: path.resolve(config.comicRoot),
      scannedComics: comics.length,
      candidates: plan.missing
        .filter((row) => missingIds.has(row.id))
        .map((row) => ({ id: row.id, title: row.title, author: row.author })),
      alreadyDeletedMissing: plan.missing.filter(
        (row) => row.deleted_at != null,
      ).length,
      unknownRootSkipped: plan.unknownRoot.length,
      missingGuard: evaluateMissingGuard(plan),
      confirmation: createMissingConfirmation(
        plan,
        config.comicRoot,
        databaseIdentity(conn),
      ),
    };
  });
}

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
