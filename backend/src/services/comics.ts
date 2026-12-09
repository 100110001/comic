import { db } from "../db/knex";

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
