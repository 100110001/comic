import { z } from "zod";
import { positiveIdSchema } from "../utils/route-input.ts";
import { dimensionsSchema, MAX_IMAGE_ID } from "../utils/image-input.ts";
export const progressBodySchema = z.object({
  imageId: z.int().positive().max(MAX_IMAGE_ID).optional(),
  expectedRevision: z.int().min(0).max(4294967295).optional(),
  chapterId: z.union([z.int().positive(), positiveIdSchema]),
  // JSON 整数与完整十进制数字字符串均兼容，页码允许从 0 开始。
  pageNumber: z
    .union([
      z.int().nonnegative(),
      z
        .string()
        .min(1)
        .refine((value) => !/[^0-9]/.test(value))
        .transform(Number)
        .pipe(z.int().nonnegative()),
    ])
    .pipe(z.int().min(0).max(65535)),
});

export const randomSeedSchema = z
  .string()
  .refine((value) => {
    const digits = value.startsWith("-") ? value.slice(1) : value;
    return digits.length > 0 && !/[^0-9]/.test(digits);
  })
  .transform(Number)
  .pipe(z.int());

export const listFiltersSchema = z.object({
  keyword: z.string().trim().default(""),
  random: z.enum(["0", "1"]).default("0"),
  author: z.string().trim().min(1).max(200).optional(),
  sort: z.enum(["title", "recent", "updated"]).default("title"),
});

export const favoriteAuthorBodySchema = z.object({
  author: z
    .string()
    .trim()
    .min(1)
    .refine((value) => Array.from(value).length <= 100),
});

// 原始 HTTP 输入类型保留字符串；范围和条件约束由控制器调用同一schema验证。
export const comicListQuerySchema = listFiltersSchema.extend({
  pageOffset: positiveIdSchema.optional(),
  pageSize: positiveIdSchema.optional(),
  seed: randomSeedSchema.optional(),
});
export type ComicListQuery = z.input<typeof comicListQuerySchema>;
export type RandomComicsQuery = { pageSize?: z.input<typeof positiveIdSchema> };
export type ProgressBody = z.input<typeof progressBodySchema>;
export type FavoriteAuthorBody = z.input<typeof favoriteAuthorBodySchema>;
export type IdParams = { id: z.input<typeof positiveIdSchema> };
export type ChapterImagesQuery = {
  dimensions?: z.input<typeof dimensionsSchema>;
};
