import type { ChapterImage as ChapterImageResponse } from "../contracts/catalog";
import { logFailure } from "../utils/failure-log";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { db } from "../db/knex";
import { ServiceError } from "./service-error";
import { config } from "../config";
import { cacheGet, cacheSet } from "../db/redis";
import {
  imagePathUrl,
  mapImages,
  readImageDimensions,
} from "../utils/image-metadata";

function fileVersion(stat: { size: number; mtimeMs: number; ctimeMs: number }) {
  return `${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}`;
}

async function inspectImage(stored: string) {
  const location = config.library.resolve(stored);
  if (!location) return { url: "/static/", version: null, file: null };
  const url = imagePathUrl(location.relative);

  try {
    const stat = await fs.stat(location.file);
    if (!stat.isFile()) return { url, version: null, file: null };
    const version = fileVersion(stat);
    return { url: `${url}?v=${version}`, version, file: location.file };
  } catch {
    return { url, version: null, file: null };
  }
}

interface PendingImage extends ChapterImage {
  file: string | null;
  version: string;
  previousWidth: number | null;
  previousHeight: number | null;
}

// 只记住使用过的文件版本；重启或淘汰后按需重新校验，不扫描整库。
const verifiedDimensions = new Map<
  number,
  { path: string; version: string; width: number; height: number }
>();
const VERIFIED_LIMIT = 10000;

interface ChapterImage {
  id: number;
  filename: string;
  path: string;
  page_number: number;
  width: number | null;
  height: number | null;
}

async function fillDimensions(images: PendingImage[]) {
  await mapImages(images, async (img) => {
    try {
      if (!img.file) return;
      const dim = await readImageDimensions(img.file);
      const current = await fs.stat(img.file);
      if (
        current.size !== dim.size ||
        current.mtimeMs !== dim.mtimeMs ||
        fileVersion(current) !== img.version
      )
        return;
      if (
        img.previousWidth !== dim.width ||
        img.previousHeight !== dim.height
      ) {
        const updated = await db("images")
          .where({
            id: img.id,
            path: img.path,
            width: img.previousWidth,
            height: img.previousHeight,
          })
          .update({ width: dim.width, height: dim.height });
        if (!updated) return;
      }
      img.width = dim.width;
      img.height = dim.height;
      verifiedDimensions.delete(img.id);
      verifiedDimensions.set(img.id, {
        path: img.path,
        version: img.version,
        width: dim.width,
        height: dim.height,
      });
      if (verifiedDimensions.size > VERIFIED_LIMIT)
        verifiedDimensions.delete(verifiedDimensions.keys().next().value!);
    } catch {
      // 图片无法读取时保留缺失尺寸，允许客户端继续尝试显示。
    }
  });
}

// 同章只探测一次，最多两个章节在后台补齐；额外章节下次请求再尝试。
const dimensionJobs = new Map<number, Promise<void>>();
function completeDimensions(id: number, images: PendingImage[]) {
  if (dimensionJobs.has(id) || dimensionJobs.size >= 2 || images.length === 0)
    return;
  const job = fillDimensions(images.map((image) => ({ ...image })))
    .catch((error: unknown) => logFailure("image.dimensions", error))
    .finally(() => dimensionJobs.delete(id));
  dimensionJobs.set(id, job);
}

export async function getChapterImages(id: number) {
  const chapter = await db("chapters").where({ id }).first();
  if (!chapter)
    throw new ServiceError("not_found", "章节不存在，请刷新漫画详情");
  const comic = await db("comics")
    .where({ id: chapter.comic_id })
    .whereNull("deleted_at")
    .first();
  if (!comic)
    throw new ServiceError("not_found", "漫画不存在或已删除，请刷新书库");

  return await db<ChapterImage & { chapter_id: number }>("images")
    .where({ chapter_id: id })
    .select("id", "filename", "path", "page_number", "width", "height")
    .orderBy("page_number");
}

export type ChapterCacheOutcome = "unavailable" | "hit" | "miss";

export async function resolveChapterImages(
  id: number,
  images: ChapterImage[],
  requested: string | undefined,
  onCacheOutcome: (outcome: ChapterCacheOutcome) => void,
) {
  if (requested !== undefined) {
    const ids = requested.split(",").map(Number);
    const selected = images.filter((image) => ids.includes(image.id));
    if (selected.length !== ids.length)
      throw new ServiceError("invalid_input", "图片不属于当前章节");
    images.splice(0, images.length, ...selected);
  }
  const files = await mapImages(images, (img) => inspectImage(img.path));
  if (images.length && files.every((file) => file.version === null)) {
    throw new ServiceError(
      "not_found",
      "章节原图不存在或不可访问，请检查文件并重新导入",
    );
  }
  // 缓存命中前也检查文件版本，同名替换不能继续返回旧尺寸和 URL。
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify(
        images.map((img, index) => [
          img,
          files[index]!.url,
          files[index]!.version,
        ]),
      ),
    )
    .digest("hex");
  const cacheKey = `chapter:${id}:images:${fingerprint}:${requested ?? "all"}`;
  const cached = await cacheGet<ChapterImageResponse[]>(cacheKey);
  onCacheOutcome(
    cached.generation === null ? "unavailable" : cached.value ? "hit" : "miss",
  );
  if (cached.value && requested === undefined)
    return { data: cached.value, complete: () => {} };

  const pending = images.map((img, index) => {
    const version = files[index]!.version;
    const verified = verifiedDimensions.get(img.id);
    const valid =
      verified &&
      verified.path === img.path &&
      verified.version === version &&
      verified.width === img.width &&
      verified.height === img.height;
    return {
      ...img,
      file: files[index]!.file,
      previousWidth: img.width,
      previousHeight: img.height,
      version: version ?? "",
      width: valid ? img.width : null,
      height: valid ? img.height : null,
    };
  });
  const missing = pending.filter(
    (img) => img.width == null && img.version !== "",
  );
  if (requested !== undefined || !dimensionJobs.has(id))
    await fillDimensions(missing.slice(0, requested !== undefined ? 11 : 16));

  const data = pending.map((img, index) => ({
    id: img.id,
    filename: img.filename,
    pageNumber: img.page_number,
    url: files[index]!.url,
    width: img.width,
    height: img.height,
  }));

  const remaining = missing.filter((img) => img.width == null);
  await cacheSet(
    cacheKey,
    data,
    cached.generation,
    remaining.length ? 5 : undefined,
  );
  return { data, complete: () => completeDimensions(id, remaining) };
}
