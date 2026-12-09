import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  updateComicProgress,
  favoriteComic,
  unfavoriteComic,
  getComicDetail,
  getComics,
  getRandomComics,
  openComicSourceDirectory,
} from "../services/comics";
import { ServiceError } from "../services/service-error";
import { ok, fail } from "../utils/response";
import { positiveIdSchema } from "../utils/route-input";

const progressBodySchema = z.object({
  chapterId: z.union([z.int().positive(), positiveIdSchema]),
  // JSON 整数与完整十进制数字字符串均兼容，页码允许从 0 开始。
  pageNumber: z.union([
    z.int().nonnegative(),
    z
      .string()
      .min(1)
      .refine((value) => !/[^0-9]/.test(value))
      .transform(Number)
      .pipe(z.int().nonnegative()),
  ]),
});

export async function openComicDirectoryController(
  req: Request,
  res: Response,
) {
  const parsedId = positiveIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
  const id = parsedId.data;
  try {
    const result = await openComicSourceDirectory(id);
    if (!result) return fail(res, "漫画不存在", 1, 404);
    ok(res, result);
  } catch (error) {
    fail(
      res,
      error instanceof Error && !("code" in error)
        ? error.message
        : "打开漫画原文件目录失败",
      1,
      500,
    );
  }
}

// ID 已由路由在缓存之前验证并规范化。
export async function getComicDetailController(req: Request, res: Response) {
  try {
    const comic = await getComicDetail(Number(req.params.id));
    if (!comic) return fail(res, "Comic not found", 1, 404);
    ok(res, comic);
  } catch {
    fail(res, "Failed to fetch comic", 1, 500);
  }
}

// 种子允许 0 和负数，但不接受指数、空白或部分数字解析。
const randomSeedSchema = z
  .string()
  .refine((value) => {
    const digits = value.startsWith("-") ? value.slice(1) : value;
    return digits.length > 0 && !/[^0-9]/.test(digits);
  })
  .transform(Number)
  .pipe(z.int());

export interface ComicListLocals {
  comicList: { pageOffset: number; pageSize: number; seed?: number };
}

export function validateComicListQuery(
  req: Request,
  res: Response<unknown, ComicListLocals>,
  next: NextFunction,
) {
  const page = positiveIdSchema.safeParse(req.query.pageOffset ?? "1");
  const size = positiveIdSchema.safeParse(req.query.pageSize ?? "20");
  if (!page.success || !size.success) {
    return fail(res, "pageOffset 和 pageSize 必须为正安全整数");
  }
  const pageSize = Math.min(req.query.random === "1" ? 500 : 100, size.data);
  if (!Number.isSafeInteger((page.data - 1) * pageSize)) {
    return fail(res, "分页偏移量超出安全整数范围");
  }
  let seed: number | undefined;
  if (req.query.random === "1" && req.query.seed !== undefined) {
    const parsedSeed = randomSeedSchema.safeParse(req.query.seed);
    if (!parsedSeed.success) return fail(res, "seed 必须为十进制安全整数");
    seed = parsedSeed.data;
  }
  // 缓存身份和业务查询共用已经验证、规范化的分页与种子。
  res.locals.comicList = { pageOffset: page.data, pageSize, seed };
  next();
}

export async function getComicsController(
  req: Request,
  res: Response<unknown, ComicListLocals>,
) {
  try {
    const { pageOffset, pageSize, seed } = res.locals.comicList;
    const random = req.query.random === "1";
    const recent = !random && req.query.sort === "recent";
    const keyword = String(req.query.keyword ?? "").trim();

    const { rows, total } = await getComics({
      pageOffset,
      pageSize,
      keyword,
      random,
      recent,
      seed,
    });
    ok(res, rows, { pageOffset, pageSize, total });
  } catch {
    fail(res, "Failed to fetch comics", 1, 500);
  }
}

export async function getRandomComicsController(req: Request, res: Response) {
  try {
    res.setHeader("Cache-Control", "no-store");
    const parsedSize = positiveIdSchema.safeParse(
      req.query.pageSize === undefined ? "30" : req.query.pageSize,
    );
    if (!parsedSize.success) return fail(res, "pageSize 必须为正安全整数");
    const size = Math.min(100, parsedSize.data);
    const rows = await getRandomComics(size);
    ok(res, rows, { pageSize: size, total: rows.length });
  } catch {
    fail(res, "Failed to fetch random comics", 1, 500);
  }
}

export async function updateComicProgressController(
  req: Request,
  res: Response,
) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const parsedBody = progressBodySchema.safeParse(req.body);
    if (!parsedBody.success)
      return fail(
        res,
        "chapterId 必须为正安全整数，pageNumber 必须为非负安全整数",
      );
    const { chapterId, pageNumber } = parsedBody.data;

    const result = await updateComicProgress(id, chapterId, pageNumber);
    ok(res, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    console.error("[update progress]", err);
    fail(res, "Failed to update progress", 1, 500);
  }
}

export async function favoriteComicController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await favoriteComic(id);
    ok(res, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    console.error("[favorite comic]", err);
    fail(res, "Failed to favorite comic", 1, 500);
  }
}

export async function unfavoriteComicController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await unfavoriteComic(id);
    ok(res, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    console.error("[unfavorite comic]", err);
    fail(res, "Failed to unfavorite comic", 1, 500);
  }
}
