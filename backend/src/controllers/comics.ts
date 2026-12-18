import { apiOk } from "../utils/contract-response";
import { comicResponse, comicDetailResponse } from "../utils/catalog-response";
import {
  listFiltersSchema,
  randomSeedSchema,
  progressBodySchema,
} from "../contracts/inputs";
import { logFailure } from "../utils/failure-log";
import type { NextFunction, Request, Response } from "express";
import {
  updateComicProgress,
  getComicProgressVersion,
  favoriteComic,
  unfavoriteComic,
  getComicDetail,
  getComics,
  getRandomComics,
  openComicSourceDirectory,
} from "../services/comics";
import { ServiceError, ComicDirectoryError } from "../services/service-error";
import { fail } from "../utils/response";
import { positiveIdSchema } from "../utils/route-input";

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
    apiOk("POST /api/comics/:id/open-directory", res, result);
  } catch (error) {
    logFailure("comic.open-directory", error, res.locals?.requestId);
    fail(
      res,
      error instanceof ComicDirectoryError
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
    apiOk("GET /api/comics/:id", res, comicDetailResponse(comic));
  } catch (error) {
    logFailure("comic.detail", error, res.locals?.requestId);
    fail(res, "Failed to fetch comic", 1, 500);
  }
}

// 种子允许 0 和负数，但不接受指数、空白或部分数字解析。
export interface ComicListLocals {
  requestId?: string;
  comicList: {
    pageOffset: number;
    pageSize: number;
    seed?: number;
    keyword: string;
    random: boolean;
    recent: boolean;
    updated: boolean;
    author?: string;
  };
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
  const filters = listFiltersSchema.safeParse(req.query);
  if (!filters.success)
    return fail(
      res,
      "keyword 必须为单个字符串，random 仅允许 0/1，author 需为非空作者名，sort 仅允许 title/recent/updated",
    );
  const { keyword } = filters.data;
  const random = filters.data.random === "1";
  const recent = !random && filters.data.sort === "recent";
  const pageSize = Math.min(random ? 500 : 100, size.data);
  if (!Number.isSafeInteger((page.data - 1) * pageSize)) {
    return fail(res, "分页偏移量超出安全整数范围");
  }
  let seed: number | undefined;
  if (random && req.query.seed !== undefined) {
    const parsedSeed = randomSeedSchema.safeParse(req.query.seed);
    if (!parsedSeed.success) return fail(res, "seed 必须为十进制安全整数");
    seed = parsedSeed.data;
  }
  // 缓存身份和业务查询共用已经验证、规范化的分页与种子。
  res.locals.comicList = {
    pageOffset: page.data,
    pageSize,
    seed,
    keyword,
    random,
    recent,
    updated: !random && filters.data.sort === "updated",
    author: filters.data.author,
  };
  next();
}

export async function getComicsController(
  _req: Request,
  res: Response<unknown, ComicListLocals>,
) {
  try {
    const {
      pageOffset,
      pageSize,
      seed,
      keyword,
      random,
      recent,
      updated,
      author,
    } = res.locals.comicList;

    const { rows, total } = await getComics({
      pageOffset,
      pageSize,
      keyword,
      random,
      recent,
      updated,
      author,
      seed,
    });
    apiOk("GET /api/comics", res, rows.map(comicResponse), {
      pageOffset,
      pageSize,
      total,
    });
  } catch (error) {
    logFailure("comic.list", error, res.locals?.requestId);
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
    apiOk("GET /api/comics/random", res, rows.map(comicResponse), {
      pageSize: size,
      total: rows.length,
    });
  } catch (error) {
    logFailure("comic.random", error, res.locals?.requestId);
    fail(res, "Failed to fetch random comics", 1, 500);
  }
}

export async function getComicProgressVersionController(
  req: Request,
  res: Response,
) {
  res.setHeader("Cache-Control", "no-store");
  const parsedId = positiveIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
  try {
    apiOk(
      "GET /api/comics/:id/progress",
      res,
      await getComicProgressVersion(parsedId.data),
    );
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    logFailure("comic.progress-version", err, res.locals?.requestId);
    fail(res, "Failed to fetch progress version", 1, 500);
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
        "imageId 可省略或为正整数，chapterId 必须为正安全整数，pageNumber 必须为 0～65535 的整数；expectedRevision 须为 0～4294967295 的 JSON 整数",
      );
    const { chapterId, pageNumber, expectedRevision, imageId } =
      parsedBody.data;

    const result = await updateComicProgress(
      id,
      chapterId,
      pageNumber,
      expectedRevision,
      imageId,
    );
    apiOk("PUT /api/comics/:id/progress", res, result);
  } catch (err) {
    if (err instanceof ServiceError)
      return fail(res, err.message, 1, err.reason === "conflict" ? 409 : 404);
    logFailure("comic.progress", err, res.locals?.requestId);
    fail(res, "Failed to update progress", 1, 500);
  }
}

export async function favoriteComicController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await favoriteComic(id);
    apiOk("POST /api/comics/:id/favorite", res, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    logFailure("comic.favorite", err, res.locals?.requestId);
    fail(res, "Failed to favorite comic", 1, 500);
  }
}

export async function unfavoriteComicController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await unfavoriteComic(id);
    apiOk("DELETE /api/comics/:id/favorite", res, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(res, err.message, 1, 404);
    logFailure("comic.unfavorite", err, res.locals?.requestId);
    fail(res, "Failed to unfavorite comic", 1, 500);
  }
}
