import { z } from "zod";
import { positiveIdSchema } from "./route-input.ts";

// 与阅读进度表及现有客户端的原图 ID 范围一致。
export const MAX_IMAGE_ID = 4294967295;

export const dimensionsSchema = z
  .string()
  .transform((value) => value.split(","))
  .pipe(z.array(positiveIdSchema).min(1).max(11))
  .refine((ids) => new Set(ids).size === ids.length)
  .transform((ids) => ids.join(","));
