import { apiOk } from "../utils/contract-response.ts";
import { favoriteAuthorResponse } from "../utils/catalog-response.ts";
import { favoriteAuthorBodySchema } from "../contracts/inputs.ts";
import { logFailure } from "../utils/failure-log.ts";
import {
  getFavoriteAuthors,
  favoriteAuthor,
  unfavoriteAuthor,
} from "../services/favorite-authors.ts";
import { type HttpContext } from "../utils/http.ts";
import { fail } from "../utils/response.ts";

export async function getFavoriteAuthorsController(c: HttpContext) {
  try {
    const result = await getFavoriteAuthors();
    return apiOk(
      "GET /api/favorite-authors",
      c,
      result.map(favoriteAuthorResponse),
    );
  } catch (err) {
    logFailure("author.list", err, c.get("requestId"));
    return fail(c, "Failed to fetch favorite authors", 1, 500);
  }
}

export async function favoriteAuthorController(c: HttpContext) {
  try {
    const parsed = favoriteAuthorBodySchema.safeParse(c.get("body"));
    if (!parsed.success) return fail(c, "author 必须为 1～100 个字符的字符串");
    const { author } = parsed.data;

    const result = await favoriteAuthor(author);
    return apiOk("POST /api/favorite-authors", c, result);
  } catch (err) {
    logFailure("author.favorite", err, c.get("requestId"));
    return fail(c, "Failed to favorite author", 1, 500);
  }
}

export async function unfavoriteAuthorController(c: HttpContext) {
  try {
    const parsed = favoriteAuthorBodySchema.safeParse(c.get("body"));
    if (!parsed.success) return fail(c, "author 必须为 1～100 个字符的字符串");
    const { author } = parsed.data;

    const result = await unfavoriteAuthor(author);
    return apiOk("DELETE /api/favorite-authors", c, result);
  } catch (err) {
    logFailure("author.unfavorite", err, c.get("requestId"));
    return fail(c, "Failed to unfavorite author", 1, 500);
  }
}
