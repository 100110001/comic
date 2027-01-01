import { captureRoute } from "../middleware/request-route.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { cacheResponse } from "../middleware/api-cache.ts";
import {
  getRecentComicsController,
  getFavoriteComicsController,
} from "../controllers/mine.ts";

export const mineRouter = new Hono<HttpEnv>();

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
