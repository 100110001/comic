import { z } from "zod";

export const maintenanceInput = z
  .object({
    operation: z.enum(["preview-missing", "preview-organize"]),
  })
  .strict();
export type MaintenanceInput = z.infer<typeof maintenanceInput>;

export const maintenanceMessage = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("result"),
      data: z.record(z.string(), z.unknown()),
    })
    .strict(),
  z
    .object({
      type: z.literal("failed"),
      message: z.literal("预览失败，请检查维护锁、数据库连接及漫画库目录"),
    })
    .strict(),
]);
