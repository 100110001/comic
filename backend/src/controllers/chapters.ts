import { apiOk } from "../utils/contract-response.ts";
import { logFailure } from "../utils/failure-log.ts";
import { type HttpContext, queryValues } from "../utils/http.ts";
import { dimensionsSchema } from "../utils/image-input.ts";
import { positiveIdSchema } from "../utils/route-input.ts";
import { fail } from "../utils/response.ts";
import {
  getChapterImages,
  resolveChapterImages,
} from "../services/chapters.ts";
import { ServiceError } from "../services/service-error.ts";

export async function getChapterImagesController(c: HttpContext) {
  try {
    const parsedId = positiveIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) return fail(c, "章节 ID 必须为正安全整数");
    const id = parsedId.data;
    let requested: string | undefined;
    const rawDimensions = queryValues(c).dimensions;
    if (rawDimensions !== undefined) {
      c.header("Cache-Control", "no-store");
      const parsed = dimensionsSchema.safeParse(rawDimensions);
      if (!parsed.success)
        return fail(
          c,
          "尺寸请求最多包含十一张不重复的正安全整数图片 ID",
          1,
          400,
        );
      requested = parsed.data;
    }
    const images = await getChapterImages(id);
    const result = await resolveChapterImages(
      id,
      images,
      requested,
      (outcome) => {
        c.set("cacheOutcome", outcome);
      },
    );
    const response = apiOk("GET /api/chapters/:id/images", c, result.data);
    if (c.env?.outgoing) c.env.outgoing.once("finish", result.complete);
    else result.complete();
    return response;
  } catch (error) {
    if (error instanceof ServiceError)
      return fail(
        c,
        error.message,
        1,
        error.reason === "not_found" ? 404 : 400,
      );
    logFailure("chapter.images", error, c.get("requestId"));
    return fail(c, "Failed to fetch images", 1, 500);
  }
}
