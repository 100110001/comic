import { responseInteger } from "../utils/response-value";
import { invalidateApiCache } from "../db/redis";
import type { ProgressVersion, ProgressResult } from "../contracts/catalog";
import { ServiceError } from "./service-error";
import { db } from "../db/knex";
import { config } from "../config";
import { openComicDirectory, resolveComicDirectory } from "./comic-directory";

export async function openComicSourceDirectory(id: number) {
  const comic = await db("comics")
    .whereNull("deleted_at")
    .select("cover_path")
    .where({ id })
    .first();
  if (!comic) return null;
  const directory = await resolveComicDirectory(
    config.comicRoot,
    config.library.resolve(comic.cover_path)?.file ?? null,
  );
  await openComicDirectory(directory);
  return { comicId: id };
}

export function comicQuery() {
  return db("comics")
    .whereNull("comics.deleted_at")
    .select(
      "comics.id",
      "comics.title",
      "comics.author",
      "comics.cover_path",
      "comics.created_at",
      db.raw("MAX(chapters.created_at) as latest_chapter_at"),
      db.raw("COUNT(DISTINCT chapters.id) as chapter_count"),
      db.raw("COUNT(DISTINCT images.id) as image_count"),
      db.raw("COUNT(DISTINCT favorites.comic_id) > 0 as favorited"),
    )
    .leftJoin("chapters", "comics.id", "chapters.comic_id")
    .leftJoin("images", "chapters.id", "images.chapter_id")
    .leftJoin("favorites", "favorites.comic_id", "comics.id")
    .groupBy("comics.id");
}

// 只返回业务数据，不依赖 Express 请求或响应对象。
export async function getComicDetail(id: number) {
  const comic = await comicQuery().where("comics.id", id).first();
  if (!comic) return null;

  const chapters = await db("chapters")
    .select("id", "title", "sort_order")
    .where({ comic_id: id })
    .orderBy("sort_order");

  const favorite = await db("favorites").where({ comic_id: id }).first();
  const progress = await db("reading_progress").where({ comic_id: id }).first();
  const authorFav =
    comic.author != null
      ? await db("favorite_authors")
          .whereRaw("BINARY author = BINARY ?", [comic.author])
          .first()
      : null;
  return {
    ...comic,
    favorited: !!favorite,
    authorFavorited: !!authorFav,
    progress: progress
      ? {
          chapterId: progress.chapter_id,
          pageNumber: progress.page_number,
          imageId: progress.image_id,
          revision: progress.revision,
        }
      : null,
    chapters,
  };
}

export interface ComicListOptions {
  pageOffset: number;
  pageSize: number;
  keyword: string;
  random: boolean;
  recent: boolean;
  updated?: boolean;
  author?: string;
  seed?: number;
}

export async function getRandomComics(size: number) {
  return comicQuery().orderByRaw("RAND()").limit(size);
}

export async function getComics({
  pageOffset,
  pageSize,
  keyword,
  random,
  recent,
  updated,
  author,
  seed,
}: ComicListOptions) {
  let query = comicQuery();
  if (keyword) {
    query = query.where(function () {
      this.where("comics.title", "like", `%${keyword}%`).orWhere(
        "comics.author",
        "like",
        `%${keyword}%`,
      );
    });
  }

  let totalQuery = db("comics").whereNull("comics.deleted_at");
  if (keyword) {
    totalQuery = totalQuery.where(function () {
      this.where("comics.title", "like", `%${keyword}%`).orWhere(
        "comics.author",
        "like",
        `%${keyword}%`,
      );
    });
  }
  if (author) {
    query = query.whereRaw("BINARY comics.author = BINARY ?", [author]);
    totalQuery = totalQuery.whereRaw("BINARY comics.author = BINARY ?", [
      author,
    ]);
  }
  const total = await totalQuery
    .countDistinct({ total: "comics.id" })
    .first()
    .then((r) => responseInteger(r!.total));
  const ordered = random
    ? seed !== undefined
      ? query.orderByRaw("RAND(?)", [seed])
      : query.orderByRaw("RAND()")
    : updated
      ? query.orderBy("latest_chapter_at", "desc").orderBy("comics.id", "desc")
      : recent
        ? query
            .orderBy("comics.created_at", "desc")
            .orderBy("comics.id", "desc")
        : query.orderBy("comics.title").orderBy("comics.id");
  const rows = await ordered
    .limit(pageSize)
    .offset((pageOffset - 1) * pageSize);
  return { rows, total };
}

export async function getComicProgressVersion(
  id: number,
): Promise<ProgressVersion> {
  const comic = await db("comics")
    .where({ id })
    .whereNull("deleted_at")
    .first();
  if (!comic) throw new ServiceError("not_found", "Comic not found");
  const progress = await db("reading_progress").where({ comic_id: id }).first();
  return {
    comicId: id,
    position: progress
      ? {
          chapterId: responseInteger(progress.chapter_id, 1),
          pageNumber: responseInteger(progress.page_number, 0, 65535),
          imageId:
            progress.image_id == null
              ? null
              : responseInteger(progress.image_id, 1),
        }
      : null,
    revision: progress ? responseInteger(progress.revision, 0, 4294967295) : 0,
  };
}

export async function updateComicProgress(
  id: number,
  chapterId: number,
  pageNumber: number,
  expectedRevision?: number,
  imageId?: number,
): Promise<ProgressResult> {
  const requestedPageNumber = pageNumber;
  const revision = await db.transaction(async (trx) => {
    // 锁已存在的漫画行，首次还没有进度时也能串行化同一本漫画的写入。
    const comic = await trx("comics")
      .where({ id })
      .whereNull("deleted_at")
      .forUpdate()
      .first();
    if (!comic) throw new ServiceError("not_found", "Comic not found");
    const chapter = await trx("chapters")
      .where({ id: chapterId, comic_id: id })
      .first();
    if (!chapter) throw new ServiceError("not_found", "Chapter not found");
    if (imageId !== undefined) {
      const image = await trx("images")
        .select("page_number")
        .where({ id: imageId, chapter_id: chapterId })
        .forUpdate()
        .first();
      if (!image) throw new ServiceError("not_found", "图片不属于目标章节");
      pageNumber = responseInteger(image.page_number, 0, 65535);
    }
    const progress = await trx("reading_progress")
      .where({ comic_id: id })
      .forUpdate()
      .first();
    const current = progress
      ? responseInteger(progress.revision, 0, 4294967295)
      : 0;
    if (expectedRevision !== undefined && expectedRevision !== current) {
      throw new ServiceError(
        "conflict",
        "阅读进度版本已变化，请重新核对当前位置",
      );
    }
    if (current >= 4294967295) {
      throw new ServiceError("conflict", "阅读进度版本已达上限，停止写入");
    }
    const next = current + 1;
    await trx("reading_progress")
      .insert({
        comic_id: id,
        chapter_id: chapterId,
        page_number: pageNumber,
        image_id: imageId ?? null,
        revision: next,
      })
      .onConflict("comic_id")
      .merge({
        chapter_id: chapterId,
        page_number: pageNumber,
        image_id: imageId ?? null,
        revision: next,
      });
    return next;
  });
  // 版本核对和写入已提交；拒绝或事务回滚不会进入缓存失效。
  await invalidateApiCache(["recent", `detail:${id}`]);
  return {
    comicId: id,
    chapterId,
    pageNumber,
    imageId: imageId ?? null,
    requestedPageNumber,
    revision: responseInteger(revision, 0, 4294967295),
  };
}

export async function favoriteComic(id: number) {
  const comic = await db("comics")
    .where({ id })
    .whereNull("deleted_at")
    .first();
  if (!comic) throw new ServiceError("not_found", "Comic not found");

  await db("favorites")
    .insert({ comic_id: id })
    .onConflict("comic_id")
    .ignore();
  await invalidateApiCache(["catalog", "favorites", `detail:${id}`]);
  return { comicId: id, favorited: true };
}

export async function unfavoriteComic(id: number) {
  const comic = await db("comics")
    .where({ id })
    .whereNull("deleted_at")
    .first();
  if (!comic) throw new ServiceError("not_found", "Comic not found");

  await db("favorites").where({ comic_id: id }).del();
  await invalidateApiCache(["catalog", "favorites", `detail:${id}`]);
  return { comicId: id, favorited: false };
}
