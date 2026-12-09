import { logFailure } from "../utils/failure-log";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "../db/knex";
import { config } from "../config";
import { imagePathUrl } from "../utils/image-metadata";
import {
  superResolution,
  SuperResolutionError,
} from "../services/super-resolution";

import { ServiceError } from "./service-error";

export interface ImageRequest {
  id: number;
  version: string;
  priority?: number;
}

export async function resolveImages(
  images: ImageRequest[],
  upscale: boolean,
  requestId?: string,
) {
  const rows = await db("images")
    .whereIn(
      "id",
      images.map((item) => item.id),
    )
    .select("id", "path");
  const root = await fs.realpath(config.comicRoot);
  const sources = [];
  for (const [index, item] of images.entries()) {
    const row = rows.find((row) => row.id === item.id);
    if (!row) throw new ServiceError("not_found", "图片不存在");
    const real = await fs.realpath(row.path);
    const relativeReal = path.relative(root, real);
    if (
      !relativeReal ||
      relativeReal === ".." ||
      relativeReal.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativeReal)
    )
      throw new ServiceError("invalid_input", "图片来源无效");
    const stat = await fs.stat(real);
    if (
      ![
        `${stat.size}-${Math.trunc(stat.mtimeMs)}`,
        `${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}`,
      ].includes(item.version)
    )
      throw new ServiceError("conflict", "原图已更新，请重新打开章节");
    const relative = path.relative(
      path.resolve(config.comicRoot),
      path.resolve(row.path),
    );
    if (
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    )
      throw new ServiceError("invalid_input", "图片来源无效");
    sources.push({
      id: item.id,
      priority: item.priority ?? index,
      path: row.path,
      version: item.version,
      url: `${imagePathUrl(relative)}?v=${item.version}`,
    });
  }
  const result = [];
  for (const source of sources) {
    let job = null;
    let error: string | undefined;
    if (upscale) {
      try {
        job = await superResolution.request(source, source.priority);
      } catch (cause) {
        logFailure("image.upscale-submit", cause, requestId);
        error =
          cause instanceof SuperResolutionError
            ? cause.message
            : "超分暂不可用，继续显示原图";
      }
    }
    result.push({
      id: source.id,
      url: source.url,
      superResolution: job,
      ...(error ? { error } : {}),
    });
  }
  return result;
}
