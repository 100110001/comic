import { requireWritable } from "../middleware/read-only.ts";
import { captureRoute } from "../middleware/request-route.ts";
import { cacheResponse } from "../middleware/api-cache.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import {
  updateComicProgressController,
  getComicProgressVersionController,
  favoriteComicController,
  unfavoriteComicController,
  getComicDetailController,
  getComicsController,
  getRandomComicsController,
  openComicDirectoryController,
  validateComicListQuery,
} from "../controllers/comics.ts";
import { fail } from "../utils/response.ts";
import { positiveIdSchema } from "../utils/route-input.ts";

export const comicsRouter = new Hono<HttpEnv>();

// 列表（分页 + 搜索）
comicsRouter.get(
  "/",
  captureRoute,
  validateComicListQuery,
  cacheResponse(
    (c) => {
      const {
        seed,
        random,
        recent,
        keyword,
        pageOffset,
        pageSize,
        author,
        updated,
      } = c.get("comicList");
      if (random && seed === undefined) return null;
      return [
        "comics",
        pageOffset,
        pageSize,
        keyword,
        author ?? null,
        updated,
        recent,
        random,
        random ? seed : null,
      ];
    },
    () => ["catalog"],
  ),
  getComicsController,
);

// 随机（必须在 /:id 前注册）
comicsRouter.get("/random", captureRoute, getRandomComicsController);

// 详情
comicsRouter.get(
  "/:id",
  captureRoute,
  async (c, next) => {
    const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) return fail(c, "漫画 ID 必须为正安全整数");
    return next();
  },
  cacheResponse(
    (c) => ["comic", Number(c.req.param("id"))],
    (c) => [`detail:${Number(c.req.param("id"))}`, "author-details"],
  ),
  getComicDetailController,
);

// 打开后端电脑上的漫画原文件目录，只接收漫画 ID。
comicsRouter.post(
  "/:id/open-directory",
  captureRoute,
  requireWritable,
  openComicDirectoryController,
);

// 当前写入版本不走响应缓存；缺失进度返回版本 0。
comicsRouter.get(
  "/:id/progress",
  captureRoute,
  getComicProgressVersionController,
);

// 更新阅读进度（每本漫画只保留一条最新记录）
comicsRouter.put(
  "/:id/progress",
  captureRoute,
  requireWritable,
  updateComicProgressController,
);

// 收藏（漫画级别开关）
comicsRouter.post(
  "/:id/favorite",
  captureRoute,
  requireWritable,
  favoriteComicController,
);

comicsRouter.delete(
  "/:id/favorite",
  captureRoute,
  requireWritable,
  unfavoriteComicController,
);
