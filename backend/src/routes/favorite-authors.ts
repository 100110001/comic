import { Router } from "express";
import { cacheResponse } from "../middleware/api-cache";
import {
  getFavoriteAuthorsController,
  favoriteAuthorController,
  unfavoriteAuthorController,
} from "../controllers/favorite-authors";

export const favoriteAuthorsRouter: Router = Router();

// 收藏作者列表（含作品数）
favoriteAuthorsRouter.get(
  "/",
  cacheResponse(
    () => "authors",
    () => ["authors"],
  ),
  getFavoriteAuthorsController,
);

// 收藏作者（幂等）
favoriteAuthorsRouter.post("/", favoriteAuthorController);

// 取消收藏作者
favoriteAuthorsRouter.delete("/", unfavoriteAuthorController);
