import { db } from "../db/knex";
import { comicQuery } from "./comics";

export async function getRecentComics() {
  const rows = await db("reading_progress as rp")
    .join("comics as c", "c.id", "rp.comic_id")
    .whereNull("c.deleted_at")
    .join("chapters as ch", "ch.id", "rp.chapter_id")
    .select(
      "c.id",
      "c.title",
      "c.author",
      "c.cover_path",
      "rp.chapter_id",
      "ch.title as chapter_title",
      "rp.page_number",
      "rp.image_id",
      "rp.revision",
      "rp.updated_at",
    )
    .orderBy("rp.updated_at", "desc");

  const deleted = await db("comics").whereNotNull("deleted_at").select("id");
  return { rows, deletedComicIds: deleted.map((comic) => comic.id) };
}

export async function getFavoriteComics() {
  const rows = await comicQuery()
    .whereNotNull("favorites.comic_id")
    .orderBy("favorites.created_at", "desc");
  return rows;
}
