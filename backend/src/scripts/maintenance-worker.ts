import {
  workerMaintenanceInput,
  type maintenanceStage,
} from "../utils/maintenance-input";
import type { z } from "zod";
import { maintenanceResultSchemas } from "../contracts/maintenance-result";
import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";

// 内部IPC入口，不接受命令行选择操作；只加载固定、已校验的维护操作。
process.on("disconnect", () => process.exit(1));
process.once("message", (input: unknown) => {
  void run(input);
});
if (!process.send) process.exitCode = 1;

async function run(input: unknown) {
  let writeOperation = false;
  try {
    const parsed = workerMaintenanceInput.parse(input);
    const { operation } = parsed;
    writeOperation = operation === "sync" || operation === "fix-chapter-order";
    const report = (stage: z.infer<typeof maintenanceStage>) => {
      process.send?.({ type: "progress", stage }, () => {});
    };
    let data: z.input<
      (typeof maintenanceResultSchemas)[keyof typeof maintenanceResultSchemas]
    >;
    let ok = true;
    if (operation === "library-health") {
      report("scan");
      data = await (await import("./library-health")).libraryHealth();
    } else if (operation === "preview-missing") {
      const { previewMissing } = await import("./preview-missing");
      const result = await previewMissing();
      data = {
        scannedComics: result.scannedComics,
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
      const { previewOrganize } = await import("../services/organize-preview");
      data = previewOrganize();
    } else if (parsed.operation === "sync") {
      const { runSync } = await import("./sync");
      const result = await runSync(
        ["--confirm-missing", parsed.confirmation],
        report,
      );
      data = result;
      ok = result.status === "success";
    } else {
      const { fixChapterOrder } = await import("./fix-chapter-order");
      data = { ...(await fixChapterOrder(report)), database: "completed" };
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
        message: writeOperation
          ? "维护任务失败，可能已有部分更新，请检查任务阶段、数据库及日志"
          : "预览失败，请检查维护锁、数据库连接及漫画库目录",
      },
      () => process.exit(1),
    );
  }
}
