import { requireWritable } from "../middleware/read-only.ts";
import { captureRoute } from "../middleware/request-route.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { cacheResponse } from "../middleware/api-cache.ts";
import {
  getFavoriteAuthorsController,
  favoriteAuthorController,
  unfavoriteAuthorController,
} from "../controllers/favorite-authors.ts";

export const favoriteAuthorsRouter = new Hono<HttpEnv>();

// 收藏作者列表（含作品数）
favoriteAuthorsRouter.get(
  "/",
  captureRoute,
  cacheResponse(
    () => "authors",
    () => ["authors"],
  ),
  getFavoriteAuthorsController,
);

// 收藏作者（幂等）
favoriteAuthorsRouter.post(
  "/",
  captureRoute,
  requireWritable,
  favoriteAuthorController,
);

// 取消收藏作者
favoriteAuthorsRouter.delete(
  "/",
  captureRoute,
  requireWritable,
  unfavoriteAuthorController,
);
