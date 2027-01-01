import { z } from "zod";

// 路径 ID 先验证原始字符串，避免数字转换接受空白、指数等写法。
export const positiveIdSchema = z
  .string()
  .min(1)
  .refine((value) => !/[^0-9]/.test(value))
  .transform(Number)
  .pipe(z.int().positive());
