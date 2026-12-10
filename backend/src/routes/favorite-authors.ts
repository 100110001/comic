import { captureRequestRoute } from "../middleware/request-route";
import { Router } from "express";
import { cacheResponse } from "../middleware/api-cache";
import {
  getFavoriteAuthorsController,
  favoriteAuthorController,
  unfavoriteAuthorController,
} from "../controllers/favorite-authors";

export const favoriteAuthorsRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/favorite-authors");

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
favoriteAuthorsRouter.post("/", captureRoute, favoriteAuthorController);

// 取消收藏作者
favoriteAuthorsRouter.delete("/", captureRoute, unfavoriteAuthorController);
