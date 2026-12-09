import { logFailure } from "../utils/failure-log";
import type { Request, Response } from "express";
import { z } from "zod";
import { imageReferenceSchema } from "../utils/image-input";
import { ok, fail } from "../utils/response";
import { resolveImages } from "../services/images";
import { ServiceError } from "../services/service-error";
import { SUPER_RESOLUTION_WINDOW_SIZE } from "../services/super-resolution";

const resolveBodySchema = z.object({
  upscale: z.boolean(),
  images: z
    .array(
      imageReferenceSchema.extend({
        priority: z
          .int()
          .min(0)
          .max(SUPER_RESOLUTION_WINDOW_SIZE - 1)
          .optional(),
      }),
    )
    .min(1)
    .max(SUPER_RESOLUTION_WINDOW_SIZE)
    .refine(
      (images) => new Set(images.map((item) => item.id)).size === images.length,
    )
    .refine((images) =>
      images.every(
        (item, index) =>
          index === 0 ||
          (item.priority ?? index) > (images[index - 1]!.priority ?? index - 1),
      ),
    ),
});

export async function resolveImagesController(req: Request, res: Response) {
  const parsed = resolveBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, "请提交超分开关及最多十一张图片和原图版本");
  }
  const { images, upscale } = parsed.data;
  res.setHeader("Cache-Control", "no-store");
  try {
    const result = await resolveImages(images, upscale, res.locals?.requestId);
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
    logFailure("image.resolve", error, res.locals?.requestId);
    fail(res, "图片读取失败，请重新打开章节", 1, 500);
  }
}
