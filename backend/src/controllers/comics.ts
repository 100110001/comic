import { apiOk } from "../utils/contract-response.ts";
import {
  comicResponse,
  comicDetailResponse,
} from "../utils/catalog-response.ts";
import {
  listFiltersSchema,
  randomSeedSchema,
  progressBodySchema,
} from "../contracts/inputs.ts";
import { logFailure } from "../utils/failure-log.ts";
import { type HttpContext, queryValues } from "../utils/http.ts";
import type { Next } from "hono";
import {
  updateComicProgress,
  getComicProgressVersion,
  favoriteComic,
  unfavoriteComic,
  getComicDetail,
  getComics,
  getRandomComics,
  openComicSourceDirectory,
} from "../services/comics.ts";
import {
  ServiceError,
  ComicDirectoryError,
} from "../services/service-error.ts";
import { fail } from "../utils/response.ts";
import { positiveIdSchema } from "../utils/route-input.ts";

export async function openComicDirectoryController(c: HttpContext) {
  const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
  const id = parsedId.data;
  try {
    const result = await openComicSourceDirectory(id);
    if (!result) return fail(c, "漫画不存在", 1, 404);
    return apiOk("POST /api/comics/:id/open-directory", c, result);
  } catch (error) {
    logFailure("comic.open-directory", error, c.get("requestId"));
    return fail(
      c,
      error instanceof ComicDirectoryError
        ? error.message
        : "打开漫画原文件目录失败",
      1,
      500,
    );
  }
}

// ID 已由路由在缓存之前验证并规范化。
export async function getComicDetailController(c: HttpContext) {
  try {
    const comic = await getComicDetail(Number(c.req.param("id")));
    if (!comic) return fail(c, "Comic not found", 1, 404);
    return apiOk("GET /api/comics/:id", c, comicDetailResponse(comic));
  } catch (error) {
    logFailure("comic.detail", error, c.get("requestId"));
    return fail(c, "Failed to fetch comic", 1, 500);
  }
}

// 种子允许 0 和负数，但不接受指数、空白或部分数字解析。
export async function validateComicListQuery(c: HttpContext, next: Next) {
  const query = queryValues(c);
  const page = positiveIdSchema.safeParse(query.pageOffset ?? "1");
  const size = positiveIdSchema.safeParse(query.pageSize ?? "20");
  if (!page.success || !size.success) {
    return fail(c, "pageOffset 和 pageSize 必须为正安全整数");
  }
  const filters = listFiltersSchema.safeParse(query);
  if (!filters.success)
    return fail(
      c,
      "keyword 必须为单个字符串，random 仅允许 0/1，author 需为非空作者名，sort 仅允许 title/recent/updated",
    );
  const { keyword } = filters.data;
  const random = filters.data.random === "1";
  const recent = !random && filters.data.sort === "recent";
  const pageSize = Math.min(random ? 500 : 100, size.data);
  if (!Number.isSafeInteger((page.data - 1) * pageSize)) {
    return fail(c, "分页偏移量超出安全整数范围");
  }
  let seed: number | undefined;
  if (random && query.seed !== undefined) {
    const parsedSeed = randomSeedSchema.safeParse(query.seed);
    if (!parsedSeed.success) return fail(c, "seed 必须为十进制安全整数");
    seed = parsedSeed.data;
  }
  // 缓存身份和业务查询共用已经验证、规范化的分页与种子。
  c.set("comicList", {
    pageOffset: page.data,
    pageSize,
    seed,
    keyword,
    random,
    recent,
    updated: !random && filters.data.sort === "updated",
    author: filters.data.author,
  });
  return next();
}

export async function getComicsController(c: HttpContext) {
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
    } = c.get("comicList");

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
    return apiOk("GET /api/comics", c, rows.map(comicResponse), {
      pageOffset,
      pageSize,
      total,
    });
  } catch (error) {
    logFailure("comic.list", error, c.get("requestId"));
    return fail(c, "Failed to fetch comics", 1, 500);
  }
}

export async function getRandomComicsController(c: HttpContext) {
  try {
    c.header("Cache-Control", "no-store");
    const query = queryValues(c);
    const parsedSize = positiveIdSchema.safeParse(
      query.pageSize === undefined ? "30" : query.pageSize,
    );
    if (!parsedSize.success) return fail(c, "pageSize 必须为正安全整数");
    const size = Math.min(100, parsedSize.data);
    const rows = await getRandomComics(size);
    return apiOk("GET /api/comics/random", c, rows.map(comicResponse), {
      pageSize: size,
      total: rows.length,
    });
  } catch (error) {
    logFailure("comic.random", error, c.get("requestId"));
    return fail(c, "Failed to fetch random comics", 1, 500);
  }
}

export async function getComicProgressVersionController(c: HttpContext) {
  c.header("Cache-Control", "no-store");
  const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
  try {
    return apiOk(
      "GET /api/comics/:id/progress",
      c,
      await getComicProgressVersion(parsedId.data),
    );
  } catch (err) {
    if (err instanceof ServiceError) return fail(c, err.message, 1, 404);
    logFailure("comic.progress-version", err, c.get("requestId"));
    return fail(c, "Failed to fetch progress version", 1, 500);
  }
}

export async function updateComicProgressController(c: HttpContext) {
  try {
    const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const parsedBody = progressBodySchema.safeParse(c.get("body"));
    if (!parsedBody.success)
      return fail(
        c,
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
    return apiOk("PUT /api/comics/:id/progress", c, result);
  } catch (err) {
    if (err instanceof ServiceError)
      return fail(c, err.message, 1, err.reason === "conflict" ? 409 : 404);
    logFailure("comic.progress", err, c.get("requestId"));
    return fail(c, "Failed to update progress", 1, 500);
  }
}

export async function favoriteComicController(c: HttpContext) {
  try {
    const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await favoriteComic(id);
    return apiOk("POST /api/comics/:id/favorite", c, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(c, err.message, 1, 404);
    logFailure("comic.favorite", err, c.get("requestId"));
    return fail(c, "Failed to favorite comic", 1, 500);
  }
}

export async function unfavoriteComicController(c: HttpContext) {
  try {
    const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
    const id = parsedId.data;

    const result = await unfavoriteComic(id);
    return apiOk("DELETE /api/comics/:id/favorite", c, result);
  } catch (err) {
    if (err instanceof ServiceError) return fail(c, err.message, 1, 404);
    logFailure("comic.unfavorite", err, c.get("requestId"));
    return fail(c, "Failed to unfavorite comic", 1, 500);
  }
}
