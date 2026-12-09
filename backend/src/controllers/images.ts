import type { Request, Response } from "express";
import { ok, fail } from "../utils/response";
import { resolveImages } from "../services/images";
import { ServiceError } from "../services/service-error";
import { SUPER_RESOLUTION_WINDOW_SIZE } from "../services/super-resolution";

export async function resolveImagesController(req: Request, res: Response) {
  const { images, upscale } = req.body ?? {};
  if (
    typeof upscale !== "boolean" ||
    !Array.isArray(images) ||
    images.length < 1 ||
    images.length > SUPER_RESOLUTION_WINDOW_SIZE ||
    images.some(
      (item) =>
        !item ||
        !Number.isSafeInteger(item.id) ||
        item.id <= 0 ||
        typeof item.version !== "string" ||
        !/^\d+-\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/.test(item.version) ||
        (item.priority !== undefined &&
          (!Number.isSafeInteger(item.priority) ||
            item.priority < 0 ||
            item.priority >= SUPER_RESOLUTION_WINDOW_SIZE)),
    ) ||
    new Set(images.map((item) => item.id)).size !== images.length ||
    images.some(
      (item, index) =>
        index > 0 &&
        (item.priority ?? index) <= (images[index - 1].priority ?? index - 1),
    )
  ) {
    return fail(res, "请提交超分开关及最多十一张图片和原图版本");
  }
  res.setHeader("Cache-Control", "no-store");
  try {
    const result = await resolveImages(images, upscale);
    ok(res, result);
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
    console.error("[图片] 解析失败", error);
    fail(res, "图片读取失败，请重新打开章节", 1, 500);
  }
}
