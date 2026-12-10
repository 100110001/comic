import { z } from "zod";
import { positiveIdSchema } from "../utils/route-input";
import {
  dimensionsSchema,
  imageReferenceSchema,
  jobKeySchema,
  SUPER_RESOLUTION_WINDOW_SIZE,
} from "../utils/image-input";
export const progressBodySchema = z.object({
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
  sort: z.enum(["title", "recent"]).default("title"),
});

export const favoriteAuthorBodySchema = z.object({
  author: z
    .string()
    .trim()
    .min(1)
    .refine((value) => Array.from(value).length <= 100),
});

export const resolveBodySchema = z.object({
  upscale: z.boolean(),
  images: z
    .array(
      imageReferenceSchema.extend({
        priority: z
          .int()
          .min(0)
          .max(SUPER_RESOLUTION_WINDOW_SIZE - 1)
          .optional(),
      }),
    )
    .min(1)
    .max(SUPER_RESOLUTION_WINDOW_SIZE)
    .refine(
      (images) => new Set(images.map((item) => item.id)).size === images.length,
    )
    .refine((images) =>
      images.every(
        (item, index) =>
          index === 0 ||
          (item.priority ?? index) > (images[index - 1]!.priority ?? index - 1),
      ),
    ),
});

export const jobKeysSchema = z
  .string()
  .transform((value) => value.split(","))
  .pipe(z.array(jobKeySchema).min(1).max(SUPER_RESOLUTION_WINDOW_SIZE));

export const jobsBodySchema = z.object({
  images: z
    .array(imageReferenceSchema)
    .min(1)
    .max(SUPER_RESOLUTION_WINDOW_SIZE),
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
export type ResolveImagesBody = z.input<typeof resolveBodySchema>;
export type UpscaleJobsBody = z.input<typeof jobsBodySchema>;
export type UpscaleJobsQuery = { keys: z.input<typeof jobKeysSchema> };
export type IdParams = { id: z.input<typeof positiveIdSchema> };
export type JobKeyParams = { key: z.input<typeof jobKeySchema> };
export type ChapterImagesQuery = {
  dimensions?: z.input<typeof dimensionsSchema>;
};
