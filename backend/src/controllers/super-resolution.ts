import type { Request, Response } from "express";
import { submitSuperResolutionJobs } from "../services/super-resolution-jobs";
import { ServiceError } from "../services/service-error";
import { ok, fail } from "../utils/response";
import {
  superResolution,
  SUPER_RESOLUTION_WINDOW_SIZE,
  SuperResolutionError,
} from "../services/super-resolution";

import { superResolutionPolicy } from "../services/super-resolution-policy";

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
  const images = req.body?.images;
  if (
    !Array.isArray(images) ||
    images.length < 1 ||
    images.length > SUPER_RESOLUTION_WINDOW_SIZE ||
    images.some(
      (item) =>
        !item ||
        !Number.isSafeInteger(item.id) ||
        item.id <= 0 ||
        typeof item.version !== "string" ||
        !/^\d+-\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/.test(item.version),
    )
  ) {
    return fail(res, "请提交最多十一张图片及原图版本");
  }
  try {
    const jobs = await submitSuperResolutionJobs(images);
    ok(res, jobs);
  } catch (error) {
    if (error instanceof ServiceError) return fail(res, error.message, 1, 404);
    console.error("[超分] 提交失败", error);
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
  const keys =
    typeof req.query.keys === "string" ? req.query.keys.split(",") : [];
  if (
    keys.length < 1 ||
    keys.length > SUPER_RESOLUTION_WINDOW_SIZE ||
    keys.some((key) => !/^[a-f0-9]{64}$/.test(key))
  ) {
    return fail(res, "无效任务标识");
  }
  res.setHeader("Cache-Control", "no-store");
  ok(res, superResolution.status(keys));
}

export async function getSuperResolutionFileController(
  req: Request,
  res: Response,
) {
  try {
    const file = await superResolution.file(String(req.params.key));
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
  } catch {
    fail(res, "超分缓存清理失败，请检查后端配置", 1, 503);
  }
}
