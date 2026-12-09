import { Router } from "express";
import { cacheResponse } from "../middleware/api-cache";
import {
  getRecentComicsController,
  getFavoriteComicsController,
} from "../controllers/mine";

export const mineRouter: Router = Router();

// 最近阅读：每本漫画一条最新记录，按更新时间倒序
mineRouter.get(
  "/recent",
  cacheResponse(
    () => "recent",
    () => ["recent"],
  ),
  getRecentComicsController,
);

// 收藏列表：按收藏时间倒序
mineRouter.get(
  "/favorites",
  cacheResponse(
    () => "favorites",
    () => ["favorites"],
  ),
  getFavoriteComicsController,
);
