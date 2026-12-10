import { apiOk } from "../utils/contract-response";
import { favoriteAuthorResponse } from "../utils/catalog-response";
import { favoriteAuthorBodySchema } from "../contracts/inputs";
import { logFailure } from "../utils/failure-log";
import {
  getFavoriteAuthors,
  favoriteAuthor,
  unfavoriteAuthor,
} from "../services/favorite-authors";
import type { Request, Response } from "express";
import { fail } from "../utils/response";

export async function getFavoriteAuthorsController(
  _req: Request,
  res: Response,
) {
  try {
    const result = await getFavoriteAuthors();
    apiOk("GET /api/favorite-authors", res, result.map(favoriteAuthorResponse));
  } catch (err) {
    logFailure("author.list", err, res.locals?.requestId);
    fail(res, "Failed to fetch favorite authors", 1, 500);
  }
}

export async function favoriteAuthorController(req: Request, res: Response) {
  try {
    const parsed = favoriteAuthorBodySchema.safeParse(req.body);
    if (!parsed.success)
      return fail(res, "author 必须为 1～100 个字符的字符串");
    const { author } = parsed.data;

    const result = await favoriteAuthor(author);
    apiOk("POST /api/favorite-authors", res, result);
  } catch (err) {
    logFailure("author.favorite", err, res.locals?.requestId);
    fail(res, "Failed to favorite author", 1, 500);
  }
}

export async function unfavoriteAuthorController(req: Request, res: Response) {
  try {
    const parsed = favoriteAuthorBodySchema.safeParse(req.body);
    if (!parsed.success)
      return fail(res, "author 必须为 1～100 个字符的字符串");
    const { author } = parsed.data;

    const result = await unfavoriteAuthor(author);
    apiOk("DELETE /api/favorite-authors", res, result);
  } catch (err) {
    logFailure("author.unfavorite", err, res.locals?.requestId);
    fail(res, "Failed to unfavorite author", 1, 500);
  }
}
