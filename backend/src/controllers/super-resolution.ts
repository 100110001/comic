import { logFailure } from "../utils/failure-log";
import type { Request, Response } from "express";
import { z } from "zod";
import { imageReferenceSchema, jobKeySchema } from "../utils/image-input";
import { submitSuperResolutionJobs } from "../services/super-resolution-jobs";
import { ServiceError } from "../services/service-error";
import { ok, fail } from "../utils/response";
import {
  superResolution,
  SUPER_RESOLUTION_WINDOW_SIZE,
  SuperResolutionError,
} from "../services/super-resolution";

import { superResolutionPolicy } from "../services/super-resolution-policy";

const jobKeysSchema = z
  .string()
  .transform((value) => value.split(","))
  .pipe(z.array(jobKeySchema).min(1).max(SUPER_RESOLUTION_WINDOW_SIZE));

const jobsBodySchema = z.object({
  images: z
    .array(imageReferenceSchema)
    .min(1)
    .max(SUPER_RESOLUTION_WINDOW_SIZE),
});

export async function getSuperResolutionPolicyController(
  _req: Request,
  res: Response,
) {
  res.setHeader("Cache-Control", "no-store");
  ok(res, await superResolutionPolicy.read());
}

export async function submitSuperResolutionJobsController(
  req: Request,
  res: Response,
) {
  const parsed = jobsBodySchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "请提交最多十一张图片及原图版本");
  const { images } = parsed.data;
  try {
    const jobs = await submitSuperResolutionJobs(images);
    ok(res, jobs);
  } catch (error) {
    if (error instanceof ServiceError) return fail(res, error.message, 1, 404);
    logFailure("upscale.submit", error, res.locals?.requestId);
    fail(
      res,
      error instanceof SuperResolutionError
        ? error.message
        : "超分提交失败，请检查后端配置",
      1,
      503,
    );
  }
}

export function getSuperResolutionMonitorController(
  _req: Request,
  res: Response,
) {
  res.setHeader("Cache-Control", "no-store");
  ok(res, superResolution.monitor());
}

export function getSuperResolutionJobsController(req: Request, res: Response) {
  const parsed = jobKeysSchema.safeParse(req.query.keys);
  if (!parsed.success) {
    return fail(res, "无效任务标识");
  }
  res.setHeader("Cache-Control", "no-store");
  ok(res, superResolution.status(parsed.data));
}

export async function getSuperResolutionFileController(
  req: Request,
  res: Response,
) {
  try {
    const parsed = jobKeySchema.safeParse(req.params.key);
    if (!parsed.success) return fail(res, "超分缓存不可用，请使用原图", 1, 404);
    const file = await superResolution.file(parsed.data);
    res.sendFile(file, { maxAge: "1d", immutable: true }, (error) => {
      if (error && !res.headersSent) fail(res, "超分缓存已失效", 1, 404);
    });
  } catch {
    fail(res, "超分缓存不可用，请使用原图", 1, 404);
  }
}

export async function clearSuperResolutionCacheController(
  _req: Request,
  res: Response,
) {
  try {
    await superResolution.clear();
    ok(res, { cleared: true });
  } catch (error) {
    logFailure("upscale.clear", error, res.locals?.requestId);
    fail(res, "超分缓存清理失败，请检查后端配置", 1, 503);
  }
}
