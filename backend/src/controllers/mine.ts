import { logFailure } from "../utils/failure-log";
import { getRecentComics, getFavoriteComics } from "../services/mine";
import type { Request, Response } from "express";
import { ok, fail } from "../utils/response";

export async function getRecentComicsController(_req: Request, res: Response) {
  try {
    const result = await getRecentComics();
    ok(res, result.rows, { deletedComicIds: result.deletedComicIds });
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
    ok(res, result);
  } catch (err) {
    logFailure("mine.favorites", err, res.locals?.requestId);
    fail(res, "Failed to fetch favorites", 1, 500);
  }
}
