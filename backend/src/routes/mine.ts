import { captureRequestRoute } from "../middleware/request-route";
import { Router } from "express";
import { cacheResponse } from "../middleware/api-cache";
import {
  getRecentComicsController,
  getFavoriteComicsController,
} from "../controllers/mine";

export const mineRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/mine");

// 最近阅读：每本漫画一条最新记录，按更新时间倒序
mineRouter.get(
  "/recent",
  captureRoute,
  cacheResponse(
    () => "recent",
    () => ["recent"],
  ),
  getRecentComicsController,
);

// 收藏列表：按收藏时间倒序
mineRouter.get(
  "/favorites",
  captureRoute,
  cacheResponse(
    () => "favorites",
    () => ["favorites"],
  ),
  getFavoriteComicsController,
);
