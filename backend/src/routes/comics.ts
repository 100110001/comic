import { cacheResponse } from "../middleware/api-cache";
import { Router } from "express";
import {
  updateComicProgressController,
  favoriteComicController,
  unfavoriteComicController,
  getComicDetailController,
  getComicsController,
  getRandomComicsController,
  openComicDirectoryController,
} from "../controllers/comics";
import { fail } from "../utils/response";
import { positiveIdSchema } from "../utils/route-input";

export const comicsRouter: Router = Router();

// 列表（分页 + 搜索）
comicsRouter.get(
  "/",
  cacheResponse(
    (req) => {
      const random = req.query.random === "1";
      const recent = !random && req.query.sort === "recent";
      const seed = parseInt(String(req.query.seed ?? ""));
      if (random && !Number.isInteger(seed)) return null;
      return [
        "comics",
        Math.max(1, parseInt(String(req.query.pageOffset ?? 1))),
        Math.min(
          random ? 500 : 100,
          Math.max(1, parseInt(String(req.query.pageSize ?? 20))),
        ),
        String(req.query.keyword ?? "").trim(),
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
comicsRouter.get("/random", getRandomComicsController);

// 详情
comicsRouter.get(
  "/:id",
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
comicsRouter.post("/:id/open-directory", openComicDirectoryController);

// 更新阅读进度（每本漫画只保留一条最新记录）
comicsRouter.put("/:id/progress", updateComicProgressController);

// 收藏（漫画级别开关）
comicsRouter.post("/:id/favorite", favoriteComicController);

comicsRouter.delete("/:id/favorite", unfavoriteComicController);
