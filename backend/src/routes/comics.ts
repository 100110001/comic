import { captureRequestRoute } from "../middleware/request-route";
import { cacheResponse } from "../middleware/api-cache";
import { Router } from "express";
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
} from "../controllers/comics";
import { fail } from "../utils/response";
import { positiveIdSchema } from "../utils/route-input";

export const comicsRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/comics");

// 列表（分页 + 搜索）
comicsRouter.get(
  "/",
  captureRoute,
  validateComicListQuery,
  cacheResponse(
    (_req, res) => {
      const { seed, random, recent, keyword } = res.locals.comicList;
      if (random && seed === undefined) return null;
      return [
        "comics",
        res.locals.comicList.pageOffset,
        res.locals.comicList.pageSize,
        keyword,
        res.locals.comicList.author ?? null,
        res.locals.comicList.updated,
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
  (req, res, next) => {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    req.params.id = String(parsedId.data);
    next();
  },
  cacheResponse(
    (req) => ["comic", Number(req.params.id)],
    (req) => [`detail:${Number(req.params.id)}`, "author-details"],
  ),
  getComicDetailController,
);

// 打开后端电脑上的漫画原文件目录，只接收漫画 ID。
comicsRouter.post(
  "/:id/open-directory",
  captureRoute,
  openComicDirectoryController,
);

// 当前写入版本不走响应缓存；缺失进度返回版本 0。
comicsRouter.get(
  "/:id/progress",
  captureRoute,
  getComicProgressVersionController,
);

// 更新阅读进度（每本漫画只保留一条最新记录）
comicsRouter.put("/:id/progress", captureRoute, updateComicProgressController);

// 收藏（漫画级别开关）
comicsRouter.post("/:id/favorite", captureRoute, favoriteComicController);

comicsRouter.delete("/:id/favorite", captureRoute, unfavoriteComicController);
