import { databaseInput } from "./database.ts";
import { reviewInput, applyReview, applyWorker } from "./review.ts";
import {
  previewImportInput,
  selectImportInput,
  workerImportInput,
  importProgressSchema,
} from "./comic-import.ts";
import { z } from "zod";
export const maintenanceIdSchema = z.uuid();
export type MaintenanceIdParams = { id: z.input<typeof maintenanceIdSchema> };

const clearInput = z
  .object({ operation: z.literal("clear-cache"), confirmed: z.literal(true) })
  .strict();
const preview = z
  .object({
    operation: z.enum([
      "preview-missing",
      "preview-organize",
      "library-health",
    ]),
  })
  .strict();
export const maintenanceInput = z.discriminatedUnion("operation", [
  databaseInput,
  clearInput,
  previewImportInput,
  selectImportInput,
  reviewInput,
  applyReview,
  preview,
  z
    .object({
      operation: z.literal("sync"),
      previewId: maintenanceIdSchema,
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      operation: z.literal("fix-chapter-order"),
      confirmed: z.literal(true),
    })
    .strict(),
]);
export type MaintenanceInput = z.infer<typeof maintenanceInput>;
export const workerMaintenanceInput = z.discriminatedUnion("operation", [
  databaseInput,
  clearInput,
  previewImportInput,
  workerImportInput,
  reviewInput,
  applyWorker,
  preview,
  z
    .object({
      operation: z.literal("sync"),
      fingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      confirmation: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
  z.object({ operation: z.literal("fix-chapter-order") }).strict(),
]);
export type WorkerMaintenanceInput = z.infer<typeof workerMaintenanceInput>;
export const maintenanceStage = z.enum([
  "validate",
  "connect",
  "lock",
  "scan",
  "missing-check",
  "import",
  "mark-missing",
  "save",
  "cache",
  "close",
  "repair",
  "copy",
  "verify",
]);

export const maintenanceMessage = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("progress"),
      stage: maintenanceStage,
      progress: importProgressSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("result"),
      ok: z.boolean(),
      data: z.record(z.string(), z.unknown()),
    })
    .strict(),
  z
    .object({
      type: z.literal("failed"),
      message: z.enum([
        "数据库操作未完成，请核对空间、权限和完整性，刷新备份列表确认结果",
        "预览失败，请检查维护锁、数据库连接及漫画库目录",
        "导入未完成，请核对目录和任务状态，重新扫描后再确认",
        "目录读取或扫描失败，请检查来源配置、书库位置、权限和维护锁",
        "维护任务失败，可能已有部分更新，请检查任务阶段、数据库及日志",
      ]),
    })
    .strict(),
]);
