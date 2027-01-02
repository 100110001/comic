import { clearCache } from "../services/maintenance/clear-cache.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";
import { databaseTask } from "../services/database/snapshots.ts";
import { review } from "../services/maintenance/review.ts";
import { writeReport } from "../services/maintenance/report.ts";
import {
  workerMaintenanceInput,
  type maintenanceStage,
} from "../contracts/maintenance-input.ts";
import type { z } from "zod";
import { maintenanceResultSchemas } from "../contracts/maintenance-result.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";

import { importSelected, previewImport } from "../services/selected-import.ts";
import type { ImportProgress } from "../contracts/comic-import.ts";
import { libraryHealth } from "../services/maintenance/library-health.ts";
import { previewMissing } from "../services/maintenance/preview-missing.ts";
import { previewOrganize } from "../services/organize-preview.ts";
import { runSync } from "../services/maintenance/sync.ts";
import { fixChapterOrder } from "../services/maintenance/fix-chapter-order.ts";

// 内部IPC入口，不接受命令行选择操作，只执行固定、已校验的维护操作。
process.on("disconnect", () => process.exit(1));
process.once("message", (input: unknown) => {
  void run(input);
});
if (!process.send) process.exitCode = 1;

async function run(input: unknown) {
  let writeOperation = false;
  let importing = false;
  let database = false;
  try {
    const parsed = workerMaintenanceInput.parse(input);
    const { operation } = parsed;
    importing =
      operation === "preview-import" || operation === "import-selected";
    writeOperation =
      operation === "clear-cache" ||
      operation === "sync" ||
      operation === "apply-review" ||
      operation === "fix-chapter-order" ||
      operation === "import-selected";
    const report = (
      stage: z.infer<typeof maintenanceStage>,
      progress?: ImportProgress,
    ) => {
      process.send?.({ type: "progress", stage, progress }, () => {});
    };
    let data: z.input<
      (typeof maintenanceResultSchemas)[keyof typeof maintenanceResultSchemas]
    >;
    let ok = true;
    if (parsed.operation === "clear-cache") {
      report("lock");
      const release = acquireLocalMaintenanceLock();
      try {
        report("cache");
        await clearCache();
        data = { cache: "cleared" };
      } finally {
        release();
      }
    } else if (parsed.operation === "database") {
      database = true;
      report(parsed.command.action === "backup" ? "save" : "verify");
      const r = await databaseTask(parsed.command);
      data = r;
      ok = r.ok;
    } else if (parsed.operation === "review") {
      report("verify");
      data = await writeReport(process.env.COMIC_JOB_REPORT, (add) =>
        review(parsed.scope, undefined, add),
      );
    } else if (parsed.operation === "apply-review") {
      report("repair");
      const r = await review(parsed.scope, parsed.stamp);
      data = r;
      ok = r.items.every((i) => i.ok);
    } else if (parsed.operation === "preview-import") {
      report("scan");
      data = await previewImport(parsed);
    } else if (parsed.operation === "import-selected") {
      const result = await importSelected(parsed, report);
      data = result;
      ok = result.items.every((i) => i.ok);
    } else if (operation === "library-health") {
      report("scan");
      data = await writeReport(process.env.COMIC_JOB_REPORT, libraryHealth);
    } else if (operation === "preview-missing") {
      report("scan");
      const result = await writeReport(
        process.env.COMIC_JOB_REPORT,
        previewMissing,
      );
      data = {
        scannedComics: result.scannedComics,
        fingerprint: result.fingerprint,
        unchanged: result.unchanged,
        candidates: result.candidates.slice(0, 200).map((row) => ({
          ...row,
          title: row.title.slice(0, 300),
          author: row.author?.slice(0, 100) ?? null,
        })),
        candidateCount: result.candidates.length,
        truncated: result.candidates.length > 200,
        alreadyDeletedMissing: result.alreadyDeletedMissing,
        unknownRootSkipped: result.unknownRootSkipped,
        missingGuard: result.missingGuard,
        confirmation: result.confirmation,
        readOnly: true,
      };
    } else if (operation === "preview-organize") {
      report("scan");
      data = await writeReport(process.env.COMIC_JOB_REPORT, previewOrganize);
    } else if (parsed.operation === "sync") {
      let lastReport = -Infinity;
      const result = await runSync(
        { confirmation: parsed.confirmation, fingerprint: parsed.fingerprint },
        report,
        (event) => {
          if (event.type !== "import") return;
          const now = performance.now();
          if (event.current !== event.total && now - lastReport < 250) return;
          lastReport = now;
          report("import", {
            current: event.current,
            total: event.total,
            bytes: 0,
            totalBytes: 0,
          });
        },
      );
      data = result;
      ok = result.status === "success";
    } else {
      const { chaptersFixed, comicsFixed, cache } =
        await fixChapterOrder(report);
      data = { chaptersFixed, comicsFixed, cache, database: "completed" };
    }
    if (Buffer.byteLength(JSON.stringify(data)) > 256 * 1024)
      throw new Error("预览结果超过上限");
    process.send?.({ type: "result", ok, data }, (error) =>
      process.exit(error || !ok ? 1 : 0),
    );
  } catch (error) {
    logFailure(
      writeOperation ? "maintenance.write" : "maintenance.preview",
      error,
    );
    await localLog.flush();
    process.send?.(
      {
        type: "failed",
        message: database
          ? "数据库操作未完成，请核对空间、权限和完整性，刷新备份列表确认结果"
          : importing
            ? writeOperation
              ? "导入未完成，请核对目录和任务状态，重新扫描后再确认"
              : "目录读取或扫描失败，请检查来源配置、书库位置、权限和维护锁"
            : writeOperation
              ? "维护任务失败，可能已有部分更新，请检查任务阶段、数据库及日志"
              : "预览失败，请检查维护锁、数据库连接及漫画库目录",
      },
      () => process.exit(1),
    );
  }
}
