import { responseInteger } from "../utils/response-value";
import { apiOk } from "../utils/contract-response";
import { comicResponse, recentComicResponse } from "../utils/catalog-response";
import { logFailure } from "../utils/failure-log";
import { getRecentComics, getFavoriteComics } from "../services/mine";
import type { Request, Response } from "express";
import { fail } from "../utils/response";

export async function getRecentComicsController(_req: Request, res: Response) {
  try {
    const result = await getRecentComics();
    apiOk("GET /api/mine/recent", res, result.rows.map(recentComicResponse), {
      deletedComicIds: result.deletedComicIds.map((id: unknown) =>
        responseInteger(id, 1),
      ),
    });
  } catch (err) {
    logFailure("mine.recent", err, res.locals?.requestId);
    fail(res, "Failed to fetch recent reading", 1, 500);
  }
}

export async function getFavoriteComicsController(
  _req: Request,
  res: Response,
) {
  try {
    const result = await getFavoriteComics();
    apiOk("GET /api/mine/favorites", res, result.map(comicResponse));
  } catch (err) {
    logFailure("mine.favorites", err, res.locals?.requestId);
    fail(res, "Failed to fetch favorites", 1, 500);
  }
}
