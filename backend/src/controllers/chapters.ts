import { apiOk } from "../utils/contract-response";
import { logFailure } from "../utils/failure-log";
import type { Request, Response } from "express";
import { dimensionsSchema } from "../utils/image-input";
import { positiveIdSchema } from "../utils/route-input";
import { fail } from "../utils/response";
import { getChapterImages, resolveChapterImages } from "../services/chapters";
import { ServiceError } from "../services/service-error";

export async function getChapterImagesController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "章节 ID 必须为正安全整数");
    const id = parsedId.data;
    const images = await getChapterImages(id);
    let requested: string | undefined;
    const rawDimensions = req.query.dimensions;
    if (rawDimensions !== undefined) {
      res.setHeader("Cache-Control", "no-store");
      const parsed = dimensionsSchema.safeParse(rawDimensions);
      if (!parsed.success)
        return fail(
          res,
          "尺寸请求最多包含十一张不重复的正安全整数图片 ID",
          1,
          400,
        );
      requested = parsed.data;
    }
    const result = await resolveChapterImages(
      id,
      images,
      requested,
      (outcome) => {
        res.locals.cacheOutcome = outcome;
      },
    );
    apiOk("GET /api/chapters/:id/images", res, result.data);
    result.complete();
  } catch (error) {
    if (error instanceof ServiceError)
      return fail(
        res,
        error.message,
        1,
        error.reason === "not_found" ? 404 : 400,
      );
    logFailure("chapter.images", error, res.locals?.requestId);
    fail(res, "Failed to fetch images", 1, 500);
  }
}
