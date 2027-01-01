import { responseInteger } from "../utils/response-value.ts";
import { apiOk } from "../utils/contract-response.ts";
import {
  comicResponse,
  recentComicResponse,
} from "../utils/catalog-response.ts";
import { logFailure } from "../utils/failure-log.ts";
import { getRecentComics, getFavoriteComics } from "../services/mine.ts";
import { type HttpContext } from "../utils/http.ts";
import { fail } from "../utils/response.ts";

export async function getRecentComicsController(c: HttpContext) {
  try {
    const result = await getRecentComics();
    return apiOk(
      "GET /api/mine/recent",
      c,
      result.rows.map(recentComicResponse),
      {
        deletedComicIds: result.deletedComicIds.map((id: unknown) =>
          responseInteger(id, 1),
        ),
      },
    );
  } catch (err) {
    logFailure("mine.recent", err, c.get("requestId"));
    return fail(c, "Failed to fetch recent reading", 1, 500);
  }
}

export async function getFavoriteComicsController(c: HttpContext) {
  try {
    const result = await getFavoriteComics();
    return apiOk("GET /api/mine/favorites", c, result.map(comicResponse));
  } catch (err) {
    logFailure("mine.favorites", err, c.get("requestId"));
    return fail(c, "Failed to fetch favorites", 1, 500);
  }
}
