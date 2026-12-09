import type { Request, Response } from "express";
import { positiveIdSchema } from "../utils/route-input";
import { ok, fail } from "../utils/response";
import { getChapterImages, resolveChapterImages } from "../services/chapters";
import { ServiceError } from "../services/service-error";

export async function getChapterImagesController(req: Request, res: Response) {
  try {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "章节 ID 必须为正安全整数");
    const id = parsedId.data;
    const images = await getChapterImages(id);
    const requested = req.query.dimensions;
    if (requested !== undefined) {
      res.setHeader("Cache-Control", "no-store");
      if (typeof requested !== "string" || !/^\d+(,\d+){0,10}$/.test(requested))
        return fail(res, "尺寸请求最多包含十一张图片", 1, 400);
    }
    const result = await resolveChapterImages(
      id,
      images,
      requested,
      (outcome) => {
        res.locals.cacheOutcome = outcome;
      },
    );
    ok(res, result.data);
    result.complete();
  } catch (error) {
    if (error instanceof ServiceError)
      return fail(
        res,
        error.message,
        1,
        error.reason === "not_found" ? 404 : 400,
      );
    fail(res, "Failed to fetch images", 1, 500);
  }
}
