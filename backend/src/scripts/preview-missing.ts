import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";
import mysql from "mysql2/promise";
import path from "node:path";
import { config } from "../config";
import { scanComics } from "./scan";
import { withImportLock } from "../utils/import-lock";
import { parsePort } from "../utils/config-input";
import {
  matchScannedComicIds,
  planComicPresence,
  readComicPresence,
} from "../utils/import-presence";
import {
  evaluateMissingGuard,
  type MissingGuard,
} from "../utils/missing-guard";

import { createMissingConfirmation } from "../utils/missing-confirmation";

export async function previewMissing() {
  const databaseTarget = {
    host: process.env.DB_HOST ?? "localhost",
    port: parsePort(process.env.DB_PORT, "DB_PORT", 3306),
    database: process.env.DB_NAME ?? "comic",
  };
  const conn = await mysql.createConnection({
    ...databaseTarget,
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD,
  });
  let result:
    | {
        event: "comic_missing_preview";
        sourceRoot: string;
        scannedComics: number;
        candidates: Array<{ id: number; title: string; author: string | null }>;
        alreadyDeletedMissing: number;
        unknownRootSkipped: number;
        missingGuard: MissingGuard;
        confirmation: string;
      }
    | undefined;
  await withImportLock(conn, async (checkConnection) => {
    // scanComics 只扫描；不能调用会写 scan.json 的 scan()。
    const comics = scanComics(config.comicRoot);
    config.library.validateScan(comics);
    if (comics.length === 0) throw new Error("扫描为空");
    checkConnection();
    const rows = await readComicPresence(conn);
    const scannedIds = await matchScannedComicIds(conn, comics);
    const plan = planComicPresence(rows, scannedIds, config.library);
    const missingIds = new Set(
      plan.changes
        .filter((change) => !change.present)
        .map((change) => change.id),
    );
    result = {
      event: "comic_missing_preview",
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
        databaseTarget,
      ),
    };
    checkConnection();
  });
  // 连接成功收尾后才发布完整预览，不保存文件或进入实际导入。
  return result!;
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

if (require.main === module)
  void main()
    .catch((error) => {
      process.exitCode = 1;
      logFailure("maintenance.preview-missing", error);
      try {
        console.error(
          "缺失预览失败；请确认无其他维护任务，检查数据库连接、漫画库挂载及目录是否非空。未执行导入或缺失标记。",
        );
      } catch {
        // 终端输出故障不改变退出状态。
      }
    })
    .finally(async () => {
      await localLog.flush();
      if (process.exitCode === 1) process.exit(1);
    });
