import { z } from "zod";

const portSchema = z
  .string()
  .min(1)
  .refine((value) => !/[^0-9]/.test(value))
  .transform(Number)
  .pipe(z.int().min(1).max(65535));

// 调用方提供原始值，避免维护脚本被无关的全局配置约束。
export function parsePort(
  value: string | undefined,
  key: string,
  fallback: number,
): number {
  const parsed = portSchema.safeParse(value ?? String(fallback));
  if (!parsed.success) throw new Error(`${key} 必须为 1～65535 的十进制整数`);
  return parsed.data;
}

export function parsePositiveInteger(
  value: string | undefined,
  key: string,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const parsed = z
    .string()
    .min(1)
    .refine((text) => !/[^0-9]/.test(text))
    .transform(Number)
    .pipe(z.int().min(1).max(max))
    .safeParse(value ?? String(fallback));
  if (!parsed.success) throw new Error(`${key} 必须为 1～${max} 的十进制整数`);
  return parsed.data;
}

export function parseEnabled(value: string | undefined): boolean {
  const parsed = z.enum(["0", "1"]).safeParse(value ?? "1");
  if (!parsed.success) throw new Error("WAIFU2X_ENABLED 仅允许 0 或 1");
  return parsed.data === "1";
}
