import { apiOk } from "../utils/contract-response";
import { resolveBodySchema } from "../contracts/inputs";
import { logFailure } from "../utils/failure-log";
import type { Request, Response } from "express";
import { fail } from "../utils/response";
import { resolveImages } from "../services/images";
import { ServiceError } from "../services/service-error";

export async function resolveImagesController(req: Request, res: Response) {
  const parsed = resolveBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, "请提交超分开关及最多十一张图片和原图版本");
  }
  const { images, upscale } = parsed.data;
  res.setHeader("Cache-Control", "no-store");
  try {
    const result = await resolveImages(images, upscale, res.locals?.requestId);
    apiOk("POST /api/images/resolve", res, result);
  } catch (error) {
    if (error instanceof ServiceError)
      return fail(
        res,
        error.message,
        1,
        error.reason === "not_found"
          ? 404
          : error.reason === "conflict"
            ? 409
            : 400,
      );
    logFailure("image.resolve", error, res.locals?.requestId);
    fail(res, "图片读取失败，请重新打开章节", 1, 500);
  }
}
