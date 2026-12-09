import { logFailure } from "../utils/failure-log";
import {
  getFavoriteAuthors,
  favoriteAuthor,
  unfavoriteAuthor,
} from "../services/favorite-authors";
import type { Request, Response } from "express";
import { z } from "zod";
import { ok, fail } from "../utils/response";

const favoriteAuthorBodySchema = z.object({
  author: z
    .string()
    .trim()
    .min(1)
    .refine((value) => Array.from(value).length <= 100),
});

export async function getFavoriteAuthorsController(
  _req: Request,
  res: Response,
) {
  try {
    const result = await getFavoriteAuthors();
    ok(res, result);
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
    ok(res, result);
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
    ok(res, result);
  } catch (err) {
    logFailure("author.unfavorite", err, res.locals?.requestId);
    fail(res, "Failed to unfavorite author", 1, 500);
  }
}
