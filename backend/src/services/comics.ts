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
    comic.cover_path,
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
      ? await db("favorite_authors").where({ author: comic.author }).first()
      : null;
  return {
    ...comic,
    favorited: !!favorite,
    authorFavorited: !!authorFav,
    progress: progress
      ? {
          chapterId: progress.chapter_id,
          pageNumber: progress.page_number,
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
  const total = await totalQuery
    .countDistinct({ total: "comics.id" })
    .first()
    .then((r) => Number(r!.total));
  const ordered = random
    ? seed !== undefined
      ? query.orderByRaw("RAND(?)", [seed])
      : query.orderByRaw("RAND()")
    : recent
      ? query.orderBy("comics.created_at", "desc").orderBy("comics.id", "desc")
      : query.orderBy("comics.title");
  const rows = await ordered
    .limit(pageSize)
    .offset((pageOffset - 1) * pageSize);
  return { rows, total };
}
